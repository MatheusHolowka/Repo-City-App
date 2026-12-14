import { DOCUMENT, Service, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { Subject } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { CityApiService } from './city-api.service';
import type { Census, CityChange, CityEvent, CityTheme, Plot, Ruin } from './city.models';

export type ConnectionState = 'idle' | 'connecting' | 'live' | 'reconnecting' | 'offline';
export type OwnershipFilter = 'all' | 'mine';

/** What the 3D scene must apply: a full picture (initial load, reconnect) or one live change. */
export type SceneUpdate =
  | { kind: 'snapshot'; plots: Plot[]; ruins: Ruin[] }
  | CityChange
  /** Only a crater to mark: its building is already gone (the user demolished it here). */
  | { kind: 'ruin'; ruin: Ruin };

const FEED_SIZE = 300;
const THEME_KEY = 'repocity.theme';
const CHRISTMAS_KEY = 'repocity.christmas';

/** The decorations come out on their own from 1 December to Twelfth Night (6 January). */
export function isChristmasSeason(date: Date): boolean {
  return date.getMonth() === 11 || (date.getMonth() === 0 && date.getDate() <= 6);
}
const CENSUS_REFRESH_MS = 1_200;

/**
 * The shared city as signals, kept current by the API's Server-Sent Events
 * (`/api/city/stream`). The scene listens to `updates` to animate each change.
 */
@Service()
export class CityStore {
  private readonly api = inject(CityApiService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);

  private readonly plotMap = signal<ReadonlyMap<number, Plot>>(new Map());
  private source: EventSource | null = null;
  private censusTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly sceneUpdates = new Subject<SceneUpdate>();

  readonly updates = this.sceneUpdates.asObservable();
  readonly plots = computed(() => [...this.plotMap().values()]);
  readonly census = signal<Census | null>(null);
  readonly feed = signal<readonly CityEvent[]>([]);
  /** Older entries of the log exist when this is set. */
  readonly feedCursor = signal<number | null>(null);
  readonly feedLoading = signal(false);
  readonly connection = signal<ConnectionState>('idle');
  readonly loaded = signal(false);
  readonly loadError = signal<string | null>(null);
  /** Craters of demolished plots, one per cell at most. */
  readonly ruins = signal<Ruin[]>([]);
  readonly theme = signal<CityTheme>(this.readTheme());
  /** Snow, string lights and snowmen, on top of any theme. */
  readonly christmas = signal<boolean>(this.readChristmas());
  readonly filter = signal<OwnershipFilter>('all');
  readonly selectedPlotId = signal<number | null>(null);

  readonly isEmpty = computed(() => this.loaded() && this.plotMap().size === 0);
  readonly myPlots = computed(() => this.plots().filter((p) => p.isMine));
  readonly selectedPlot = computed(() => {
    const id = this.selectedPlotId();
    return id === null ? null : (this.plotMap().get(id) ?? null);
  });

  plot(id: number): Plot | undefined {
    return this.plotMap().get(id);
  }

  /** Loads the city and opens the live stream. Call from the browser only. */
  async connect(): Promise<void> {
    if (this.source) return;
    this.connection.set('connecting');
    await Promise.all([this.reload(), this.loadFeed()]);
    this.openStream();
  }

  /** Older pages of the Diário de Obras. */
  async loadMoreFeed(): Promise<void> {
    const cursor = this.feedCursor();
    if (cursor === null || this.feedLoading()) return;
    this.feedLoading.set(true);
    try {
      const page = await this.api.events(30, cursor);
      const known = new Set(this.feed().map((e) => e.id));
      this.feed.update((feed) => [...feed, ...page.events.filter((e) => !known.has(e.id))]);
      this.feedCursor.set(page.nextCursor);
    } catch {
      // Keep the cursor: the button stays and can be tried again.
    } finally {
      this.feedLoading.set(false);
    }
  }

  disconnect(): void {
    this.source?.close();
    this.source = null;
    if (this.censusTimer) clearTimeout(this.censusTimer);
    this.connection.set('idle');
  }

  setTheme(theme: CityTheme): void {
    this.theme.set(theme);
    try {
      this.document.defaultView?.localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Storage may be unavailable (private mode): the choice just isn't remembered.
    }
  }

  select(id: number | null): void {
    this.selectedPlotId.set(id);
  }

  /** Applies an answer the user's own action already returned, before the stream echoes it. */
  applyLocal(change: CityChange): void {
    this.apply(change);
  }

  private async reload(): Promise<void> {
    try {
      const snapshot = await this.api.snapshot();
      this.plotMap.set(new Map(snapshot.plots.map((p) => [p.id, p])));
      this.census.set(snapshot.census);
      this.ruins.set(snapshot.ruins ?? []);
      this.loadError.set(null);
      this.loaded.set(true);
      this.sceneUpdates.next({
        kind: 'snapshot',
        plots: snapshot.plots,
        ruins: snapshot.ruins ?? [],
      });
    } catch (error) {
      await this.handleFailure(error);
    }
  }

  private async loadFeed(): Promise<void> {
    try {
      const page = await this.api.events(30);
      this.feed.set(page.events);
      this.feedCursor.set(page.nextCursor);
    } catch {
      // The feed is a nicety: the city still works without its history.
    }
  }

  private openStream(): void {
    const source = new EventSource('/api/city/stream', { withCredentials: true });
    this.source = source;

    source.addEventListener('ready', () => {
      // (Re)connected: anything missed while away is in a fresh snapshot.
      const wasReconnecting = this.connection() === 'reconnecting';
      this.connection.set('live');
      if (wasReconnecting) void this.reload();
    });
    source.addEventListener('plot', (e) => {
      const data = parse<{ reason: 'created' | 'synced'; plot: Plot }>(e);
      if (data) this.apply({ kind: 'plot', reason: data.reason, plot: data.plot });
    });
    source.addEventListener('plot_removed', (e) => {
      const data = parse<{ plotId: number; ruin?: Ruin }>(e);
      if (data) this.apply({ kind: 'removed', plotId: data.plotId, ruin: data.ruin ?? null });
    });
    source.addEventListener('activity', (e) => {
      const event = parse<CityEvent>(e);
      if (event) this.apply({ kind: 'activity', event });
    });
    source.onerror = () => {
      if (source.readyState === EventSource.CLOSED) {
        // The server refused the stream (signed out) or is gone: check which.
        this.source = null;
        this.connection.set('offline');
        void this.verifySession();
      } else {
        this.connection.set('reconnecting');
      }
    };
  }

  private apply(change: CityChange): void {
    switch (change.kind) {
      case 'plot': {
        const known = this.plotMap().get(change.plot.id);
        // The stream may echo a change the user's own request already applied.
        if (known && known.lastSyncedAt === change.plot.lastSyncedAt && change.reason === 'synced')
          return;
        if (known && change.reason === 'created') return;
        this.plotMap.update((map) => new Map(map).set(change.plot.id, change.plot));
        // Built over a crater: the ruin is gone.
        this.ruins.update((ruins) => ruins.filter((r) => !sameCell(r.grid, change.plot.grid)));
        break;
      }
      case 'removed': {
        if (change.ruin) this.addRuin(change.ruin);
        // Already gone (the user's own demolition): the echo still brings its crater.
        if (!this.plotMap().has(change.plotId)) {
          if (change.ruin) this.sceneUpdates.next({ kind: 'ruin', ruin: change.ruin });
          return;
        }
        this.plotMap.update((map) => {
          const next = new Map(map);
          next.delete(change.plotId);
          return next;
        });
        if (this.selectedPlotId() === change.plotId) this.selectedPlotId.set(null);
        break;
      }
      case 'activity': {
        if (this.feed().some((e) => e.id === change.event.id)) return;
        this.feed.update((feed) => [change.event, ...feed].slice(0, FEED_SIZE));
        break;
      }
    }
    this.sceneUpdates.next(change);
    this.scheduleCensusRefresh();
  }

  private addRuin(ruin: Ruin): void {
    this.ruins.update((ruins) => [...ruins.filter((r) => !sameCell(r.grid, ruin.grid)), ruin]);
  }

  private scheduleCensusRefresh(): void {
    if (this.censusTimer) clearTimeout(this.censusTimer);
    this.censusTimer = setTimeout(() => {
      this.censusTimer = null;
      this.api.census().then(
        (census) => this.census.set(census),
        () => undefined,
      );
    }, CENSUS_REFRESH_MS);
  }

  private async verifySession(): Promise<void> {
    try {
      await this.api.census();
      // Still signed in: the API restarted. Try the stream again shortly.
      setTimeout(() => {
        if (!this.source && this.connection() === 'offline') {
          this.connection.set('reconnecting');
          this.openStream();
        }
      }, 3_000);
    } catch (error) {
      await this.handleFailure(error);
    }
  }

  private async handleFailure(error: unknown): Promise<void> {
    if (error instanceof HttpErrorResponse && error.status === 401) {
      this.disconnect();
      this.auth.markSignedOut();
      await this.router.navigateByUrl('/login');
      return;
    }
    this.loadError.set('Não foi possível carregar a cidade agora.');
    this.connection.set('offline');
  }

  setChristmas(on: boolean): void {
    this.christmas.set(on);
    try {
      this.document.defaultView?.localStorage.setItem(CHRISTMAS_KEY, on ? 'on' : 'off');
    } catch {
      // Storage may be unavailable: the choice just isn't remembered.
    }
  }

  private readChristmas(): boolean {
    try {
      const saved = this.document.defaultView?.localStorage.getItem(CHRISTMAS_KEY);
      if (saved === 'on' || saved === 'off') return saved === 'on';
    } catch {
      // No storage: follow the calendar.
    }
    return isChristmasSeason(new Date());
  }

  private readTheme(): CityTheme {
    try {
      const saved = this.document.defaultView?.localStorage.getItem(THEME_KEY);
      if (saved === 'day' || saved === 'sunset' || saved === 'night') return saved;
    } catch {
      // No storage: fall through to the default.
    }
    return 'day';
  }
}

const sameCell = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  a.x === b.x && a.y === b.y;

function parse<T>(event: Event): T | null {
  try {
    return JSON.parse((event as MessageEvent<string>).data) as T;
  } catch {
    return null;
  }
}

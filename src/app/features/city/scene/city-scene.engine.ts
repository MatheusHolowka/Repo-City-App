import {
  ACESFilmicToneMapping,
  Mesh,
  type Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  PMREMGenerator,
  Raycaster,
  RingGeometry,
  Scene,
  SRGBColorSpace,
  Timer,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { CSS2DRenderer, type CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import {
  TIER_LABELS,
  TIER_ORDER,
  type CityChange,
  type CityEvent,
  type CityTheme,
  type Plot,
  type Ruin,
} from '../data/city.models';
import { islandRadius, plotCell } from './city-layout';
import { RuinsLayer } from './ruins';
import { playMeteor } from './meteor';
import { playDroneDelivery, prHeadline, type DroneMessage } from './drone-delivery';
import {
  Particles,
  balloon,
  hoverLabel,
  playConstruction,
  playPlotting,
  playUpgrade,
  type BalloonContent,
  type SequenceHost,
} from './effects';
import { CityEnvironment } from './environment';
import { PAD_TOP, accentFrom, disposeModel } from './geometry-kit';
import { Lot } from './lot';
import { SharedMaterials } from './materials';
import { collaborationLinks, type CollaborationLink } from './collaboration';
import { Terrain } from './terrain';
import { XrayLayer } from './xray';
import { facingToward, type InteriorModel } from './interiors';
import { THEMES, blendThemes, type ThemeParams } from './themes';
import { ChristmasLayer } from './christmas';
import { ease, Tweens } from './tween';

export interface SceneCallbacks {
  hover(plotId: number | null): void;
  select(plotId: number | null): void;
  /** A click on the building that is already selected. */
  activate(plotId: number): void;
}

export interface SceneOptions {
  reducedMotion: boolean;
  theme: CityTheme;
  callbacks: SceneCallbacks;
}

const BALLOON_SECONDS = 7;
const VITALITY_REFRESH_MS = 60_000;

/**
 * The 3D city. Plain TypeScript over Three.js, created only in the browser
 * (see CityViewport): it owns the canvas, the render loop and every model.
 */
export class CitySceneEngine {
  private readonly renderer: WebGLRenderer;
  private readonly labels = new CSS2DRenderer();
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(34, 1, 1, 8000);
  private readonly controls: OrbitControls;
  private readonly composer: EffectComposer;
  private readonly bloom: UnrealBloomPass;
  private readonly timer = new Timer();
  private readonly materials = new SharedMaterials();
  private readonly tweens: Tweens;
  private readonly environment: CityEnvironment;
  private readonly terrain: Terrain;
  private readonly sparks = new Particles(1600, 'spark');
  private readonly dust = new Particles(900, 'dust');
  private readonly lots = new Map<number, Lot>();
  /** Animations per lot run one after another. */
  private readonly queues = new Map<number, Promise<void>>();
  private readonly busy = new Set<number>();
  private readonly balloons = new Map<number, CSS2DObject[]>();
  private readonly raycaster = new Raycaster();
  private readonly pointer = new Vector2();
  private readonly hoverRing: Mesh<RingGeometry, SharedMaterials['ring']>;
  private readonly label = hoverLabel();
  private readonly xray = new XrayLayer();
  private readonly christmas: ChristmasLayer;
  private readonly ruins: RuinsLayer;
  /** Meteors still falling, by cell: a crater waits for its impact. */
  private readonly impacts = new Map<string, Promise<void>>();
  private xrayOn = false;
  private interiorLot: Lot | null = null;
  /** Pixels covered by a side panel on the right: the view centers on what is left. */
  private rightInset = 0;
  private insetTween: { cancel(): void } | null = null;
  private interiorReveal: { cancel(): void } | null = null;
  private readonly resizeObserver: ResizeObserver;
  private readonly host: SequenceHost;

  private theme: ThemeParams;
  private themeTween: { cancel(): void } | null = null;
  private hovered: number | null = null;
  private selected: number | null = null;
  private pointerDown: { x: number; y: number } | null = null;
  private loadedOnce = false;
  private lastVitality = 0;
  private flight: { cancel(): void } | null = null;
  private disposed = false;

  constructor(
    private readonly container: HTMLElement,
    private readonly options: SceneOptions,
  ) {
    this.renderer = new WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.outputColorSpace = SRGBColorSpace;
    const canvas = this.renderer.domElement;
    canvas.className = 'block size-full touch-none outline-none';
    canvas.tabIndex = 0;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute(
      'aria-label',
      'Cidade 3D. Arraste para girar, role para aproximar. Com o foco aqui, as setas movem a câmera.',
    );
    container.append(canvas);

    const overlay = this.labels.domElement;
    overlay.className = 'rc-overlay';
    container.append(overlay);

    const pmrem = new PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.scene.environment = pmrem.fromScene(room, 0.04).texture;
    room.dispose();
    pmrem.dispose();

    this.tweens = new Tweens(() => (options.reducedMotion ? 0 : 1));
    this.environment = new CityEnvironment(this.scene);
    this.terrain = new Terrain(this.materials, this.tweens);
    this.scene.add(this.terrain.root, this.sparks.points, this.dust.points, this.label.object);
    this.label.object.visible = false;

    this.hoverRing = new Mesh(new RingGeometry(8.6, 9.2, 4, 1), this.materials.ring);
    this.hoverRing.rotation.set(-Math.PI / 2, 0, Math.PI / 4);
    this.hoverRing.visible = false;
    this.christmas = new ChristmasLayer(this.materials);
    this.ruins = new RuinsLayer(this.materials, this.tweens);
    this.scene.add(this.hoverRing, this.xray.root, this.christmas.root, this.ruins.root);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.maxPolarAngle = 1.36;
    this.controls.minDistance = 14;
    this.controls.screenSpacePanning = false;
    this.controls.listenToKeyEvents(canvas);
    this.controls.keyPanSpeed = 18;

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new Vector2(256, 256), 0.3, 0.4, 0.9);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    this.host = {
      tweens: this.tweens,
      materials: this.materials,
      sparks: this.sparks,
      dust: this.dust,
      attach: (o) => this.scene.add(o),
      detach: (o) => this.scene.remove(o),
      reducedMotion: options.reducedMotion,
    };

    this.theme = THEMES[options.theme];
    this.applyTheme(this.theme);
    this.layoutTerrain([], false);
    this.frameCamera(this.terrain.currentRadius, false);

    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('pointerleave', this.onPointerLeave);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();

    this.timer.connect(document);
    this.renderer.setAnimationLoop((t) => this.frame(t));
  }

  // ---------------------------------------------------------------- public API

  /** A full picture of the city (first load or after a reconnect). */
  setPlots(plots: readonly Plot[], ruins: readonly Ruin[] = []): void {
    this.ruins.set(ruins);
    const first = !this.loadedOnce;
    this.loadedOnce = true;
    const now = Date.now();
    const incoming = new Map(plots.map((p) => [p.id, p]));

    for (const [id, lot] of this.lots) {
      if (!incoming.has(id)) this.removeLot(id, lot, false);
    }
    for (const plot of plots) {
      const lot = this.lots.get(plot.id);
      if (!lot) this.addLot(plot, now);
      else if (lot.needsRebuild(plot)) lot.build(plot, now);
      else lot.plot = plot;
    }
    this.layoutTerrain(plots, !first);
    if (this.xrayOn) this.refreshXray();

    if (first) {
      this.frameCamera(this.terrain.currentRadius, false);
      void this.playCityBirth();
      // The island rises, then the buildings pop up: light them once they stand.
      this.christmas.markDirty(this.timer.getElapsed(), 6.5);
    }
  }

  /** One live change from the stream. */
  apply(change: CityChange): void {
    this.applyChange(change);
    if (this.xrayOn && change.kind !== 'activity') this.refreshXray();
  }

  /** Raio-X de Colaboração on or off; returns the links it draws. */
  setXray(on: boolean): CollaborationLink[] {
    this.xrayOn = on;
    return this.refreshXray();
  }

  /** A panel now covers `px` on the right: slide the view's center left of it. */
  setRightInset(px: number): void {
    const from = this.rightInset;
    this.insetTween?.cancel();
    if (this.options.reducedMotion) {
      this.rightInset = px;
      this.applyInset();
      return;
    }
    this.insetTween = this.tweens.run({ duration: 0.6, easing: ease.inOutCubic }, (k) => {
      this.rightInset = from + (px - from) * k;
      this.applyInset();
    });
  }

  private applyInset(): void {
    const { clientWidth: w, clientHeight: h } = this.container;
    if (!w || !h) return;
    if (this.rightInset < 1) this.camera.clearViewOffset();
    else this.camera.setViewOffset(w, h, this.rightInset / 2, 0, w, h);
  }

  /** Cartão-postal framing: a slow orbit around the island. */
  setAutoRotate(on: boolean): void {
    this.controls.autoRotate = on && !this.options.reducedMotion;
    this.controls.autoRotateSpeed = 0.5;
  }

  /** Renders one frame at `scale`× resolution and returns a copy of it. */
  capture(scale = 2): HTMLCanvasElement {
    const canvas = this.renderer.domElement;
    const ratio = this.renderer.getPixelRatio();
    const ring = this.hoverRing.visible;
    this.hoverRing.visible = false;
    this.renderer.setPixelRatio(scale);
    this.composer.setPixelRatio(scale);
    this.resize();
    this.composer.render(0);
    const copy = document.createElement('canvas');
    copy.width = canvas.width;
    copy.height = canvas.height;
    // Copied right after rendering, before the browser clears the drawing buffer.
    copy.getContext('2d')?.drawImage(canvas, 0, 0);
    this.renderer.setPixelRatio(ratio);
    this.composer.setPixelRatio(ratio);
    this.resize();
    this.hoverRing.visible = ring;
    return copy;
  }

  /** Translucent buildings: all of them under the Raio-X, the neighbors while inside one. */
  private refreshGhosts(): void {
    for (const lot of this.lots.values()) {
      const ghost = this.xrayOn || (this.interiorLot !== null && lot !== this.interiorLot);
      lot.setGhost(ghost ? this.xray.ghost : null);
    }
  }

  private refreshXray(): CollaborationLink[] {
    const links = this.xrayOn ? collaborationLinks([...this.lots.values()].map((l) => l.plot)) : [];
    this.refreshGhosts();
    this.xray.build(links, this.lots);
    this.xray.setVisible(this.xrayOn);
    return links;
  }

  private applyChange(change: CityChange): void {
    switch (change.kind) {
      case 'plot':
        return this.upsertPlot(change.plot, change.reason);
      case 'removed': {
        const lot = this.lots.get(change.plotId);
        if (lot) this.removeLot(change.plotId, lot, true);
        if (change.ruin) {
          this.addRuin(change.ruin);
          return;
        }
        // The user's own demolition: its crater comes with the stream's echo.
        // Wait for the impact and a moment more, so the block's roads don't
        // vanish and come back in between.
        const relayout = () => {
          if (lot && this.ruins.has(lot.plot.grid)) return;
          this.layoutTerrain(
            [...this.lots.values()].map((l) => l.plot),
            true,
          );
        };
        const pending = lot ? this.impacts.get(`${lot.plot.grid.x},${lot.plot.grid.y}`) : undefined;
        if (!pending) return relayout();
        void pending
          .then(() => this.tweens.run({ duration: 1.5, easing: ease.linear }, () => undefined).done)
          .then(relayout);
        return;
      }
      case 'activity':
        return this.playActivity(change.event);
    }
  }

  /** Christmas decorations on or off, on top of any lighting mood. */
  setChristmas(on: boolean): void {
    if (on === this.christmas.isEnabled) return;
    this.christmas.setEnabled(on);
    this.terrain.setSnow(on);
  }

  setTheme(theme: CityTheme): void {
    const from = this.theme;
    const to = THEMES[theme];
    this.themeTween?.cancel();
    this.themeTween = this.tweens.run({ duration: 1.4, easing: ease.inOutCubic }, (k) => {
      this.theme = blendThemes(from, to, k);
      this.applyTheme(this.theme);
    });
  }

  /**
   * Shows one building from the inside (an exploded dollhouse whose open
   * corner faces the camera), or puts every building back (null).
   */
  setInterior(plotId: number | null): void {
    const next = plotId === null ? null : (this.lots.get(plotId) ?? null);
    if (next === this.interiorLot) return;
    this.interiorReveal?.cancel();
    this.interiorLot?.closeInterior();
    this.interiorLot = next;
    this.refreshGhosts();
    this.christmas.markDirty(this.timer.getElapsed(), 0.2);
    if (!next) {
      const selected = this.selected === null ? null : this.lots.get(this.selected);
      if (selected) this.flyTo(selected);
      return;
    }
    const toCamera = this.camera.position.clone().sub(next.root.position);
    const model = next.openInterior(facingToward(toCamera.x, toCamera.z));
    this.revealInterior(model);
    const target = next.root.position.clone().add(new Vector3(0, model.height * 0.42, 0));
    const distance = Math.max(46, model.height * 1.45 + 34);
    const direction = toCamera.setY(0).normalize();
    if (direction.lengthSq() < 0.01) direction.set(0.7, 0, 0.7);
    const position = target
      .clone()
      .add(direction.multiplyScalar(distance * 0.78))
      .add(new Vector3(0, distance * 0.52, 0));
    this.moveCamera(target, position, 1.2);
  }

  /** Floors drop into place one after another. */
  private revealInterior(model: InteriorModel): void {
    if (this.options.reducedMotion) return;
    const stagger = 0.16;
    const each = 0.55;
    const total = each + stagger * (model.trays.length - 1);
    const step = (k: number) => {
      model.trays.forEach((tray, i) => {
        const local = Math.min(1, Math.max(0, (k * total - i * stagger) / each));
        tray.scale.setScalar(Math.max(0.001, ease.outBack(local)));
        tray.position.y = (1 - local) * 5;
      });
    };
    step(0);
    this.interiorReveal = this.tweens.run({ duration: total, easing: ease.linear }, step);
  }

  /** Selection from outside (HUD, list): highlight and fly to it. */
  select(plotId: number | null): void {
    if (plotId === this.selected) return;
    this.selected = plotId;
    const lot = plotId === null ? null : this.lots.get(plotId);
    if (lot) this.flyTo(lot);
  }

  /** Back to the whole-island view. */
  home(): void {
    this.selected = null;
    this.frameCamera(this.terrain.currentRadius, true);
  }

  dispose(): void {
    this.disposed = true;
    this.renderer.setAnimationLoop(null);
    this.resizeObserver.disconnect();
    const canvas = this.renderer.domElement;
    canvas.removeEventListener('pointermove', this.onPointerMove);
    canvas.removeEventListener('pointerdown', this.onPointerDown);
    canvas.removeEventListener('pointerup', this.onPointerUp);
    canvas.removeEventListener('pointerleave', this.onPointerLeave);
    this.tweens.clear();
    this.controls.dispose();
    this.timer.dispose();
    for (const lot of this.lots.values()) lot.dispose();
    this.lots.clear();
    this.terrain.dispose();
    this.environment.dispose();
    this.sparks.dispose();
    this.dust.dispose();
    this.xray.dispose();
    this.christmas.dispose();
    this.ruins.dispose();
    this.hoverRing.geometry.dispose();
    this.scene.environment?.dispose();
    disposeModel(this.scene);
    this.materials.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    canvas.remove();
    this.labels.domElement.remove();
  }

  // ------------------------------------------------------------------- changes

  private upsertPlot(plot: Plot, reason: 'created' | 'synced'): void {
    const now = Date.now();
    // A new building on a crater: the ruin sinks away as it goes up.
    if (this.ruins.has(plot.grid)) this.ruins.remove(plot.grid);
    // New buildings take a few seconds to rise; the lights wait for them.
    this.christmas.markDirty(this.timer.getElapsed(), reason === 'created' ? 11 : 6);
    const existing = this.lots.get(plot.id);
    if (!existing) {
      const lot = this.addLot(plot, now);
      this.layoutTerrain(
        [...this.lots.values()].map((l) => l.plot),
        true,
      );
      const accent = accentFrom(plot.primaryLanguageColor);
      if (reason === 'created') {
        this.busy.add(plot.id);
        lot.building.scale.y = 0.001;
        this.enqueue(plot.id, async () => {
          await playPlotting(this.host, lot, accent);
          await playConstruction(this.host, lot, { grow: true, accent, seconds: 4.6 });
          this.busy.delete(plot.id);
        });
      }
      return;
    }

    if (existing.interiorOpen) {
      // Seen from inside: redraw in place, without the outside animations.
      existing.build(plot, now);
      return;
    }
    const before = existing.plot;
    const upgraded = TIER_ORDER.indexOf(plot.tier) > TIER_ORDER.indexOf(before.tier);
    if (upgraded) {
      this.busy.add(plot.id);
      this.enqueue(plot.id, async () => {
        const old = existing.detachBuilding();
        existing.build(plot, Date.now());
        await playUpgrade(this.host, existing, old, accentFrom(plot.primaryLanguageColor));
        this.busy.delete(plot.id);
      });
    } else if (existing.needsRebuild(plot)) {
      this.enqueue(plot.id, async () => {
        existing.build(plot, Date.now());
        const origin = existing.root.position;
        if (!this.options.reducedMotion) {
          this.dust.emit(new Vector3(origin.x, 0.6, origin.z), 24, {
            color: '#e8dcc6',
            speed: 1.8,
            up: 0.6,
            life: 1.2,
            spread: 6,
          });
        }
      });
    } else {
      existing.plot = plot;
      existing.refreshVitality(now);
    }
  }

  private playActivity(event: CityEvent): void {
    const lot = this.lots.get(event.plotId);
    if (!lot) return;
    const actor = event.actorLogin ?? lot.plot.owner.username;
    const avatar = event.actorAvatar ?? (event.actorLogin ? null : lot.plot.owner.avatarUrl);
    switch (event.type) {
      case 'commit_burst': {
        const count = Number(event.metadata['count'] ?? 1);
        const message = String(event.metadata['message'] ?? '').split('\n')[0];
        this.showBalloon(lot, {
          avatarUrl: avatar,
          title: actor,
          line: `+${count} commit${count === 1 ? '' : 's'} · "${truncate(message, 48)}"`,
          tone: 'commit',
        });
        // A courier drone brings the news; the crew gets to work once it is
        // over the roof (an upgrade already plays its own construction).
        const accent = accentFrom(lot.plot.primaryLanguageColor);
        const news: DroneMessage = {
          tone: 'commit',
          title: `+${count} commit${count === 1 ? '' : 's'}`,
          subtitle: actor,
        };
        const build = !this.busy.has(lot.id);
        this.enqueue(lot.id, async () => {
          let arrived!: () => void;
          const arrival = new Promise<void>((resolve) => (arrived = resolve));
          await Promise.all([
            playDroneDelivery(this.host, lot, {
              accent,
              message: news,
              onArrive: arrived,
              viewer: () => this.camera.position,
            }),
            build
              ? arrival.then(() =>
                  playConstruction(this.host, lot, {
                    grow: false,
                    accent,
                    seconds: 3.2,
                    drone: false,
                  }),
                )
              : arrival,
          ]);
        });
        return;
      }
      case 'release_published': {
        this.showBalloon(lot, {
          avatarUrl: null,
          title: lot.plot.repoName,
          line: `Nova versão ${String(event.metadata['tag'] ?? '')}`,
          tone: 'release',
        });
        if (!this.options.reducedMotion) {
          const at = lot.root.position.clone().add(new Vector3(-6.1, 7.5, 6.0));
          const accent = accentFrom(lot.plot.primaryLanguageColor);
          this.sparks.emit(at, 120, {
            color: ['#ffffff', '#ffe08a', `#${accent.getHexString()}`],
            speed: 6,
            up: 7,
            life: 1.4,
          });
        }
        return;
      }
      case 'tier_upgraded':
        this.showBalloon(lot, {
          avatarUrl: avatar,
          title: `Subiu para ${TIER_LABELS[lot.plot.tier]}!`,
          line: lot.plot.fullName,
          tone: 'upgrade',
        });
        return;
      case 'plot_created':
        this.showBalloon(lot, {
          avatarUrl: lot.plot.owner.avatarUrl,
          title: lot.plot.owner.username,
          line: `ergueu ${lot.plot.fullName}`,
          tone: 'plot',
        });
        return;
      case 'pr_activity': {
        this.showBalloon(lot, {
          avatarUrl: null,
          title: lot.plot.repoName,
          line: event.summary,
          tone: 'pr',
        });
        const from = Number(event.metadata['from'] ?? 0);
        const to = Number(event.metadata['to'] ?? 0);
        const news: DroneMessage = {
          tone: 'pr',
          title: prHeadline(from, to),
          subtitle: `${lot.plot.repoName} · ${to} em aberto`,
        };
        const accent = accentFrom(lot.plot.primaryLanguageColor);
        this.enqueue(lot.id, () =>
          playDroneDelivery(this.host, lot, {
            accent,
            message: news,
            viewer: () => this.camera.position,
          }),
        );
        return;
      }
    }
  }

  private showBalloon(lot: Lot, content: BalloonContent): void {
    const stack = this.balloons.get(lot.id) ?? [];
    const object = balloon(content, stack.length);
    const top = Math.max(lot.shape.height, lot.shape.topY) + 2;
    object.position.set(
      lot.root.position.x + lot.shape.cx,
      top,
      lot.root.position.z + lot.shape.cz,
    );
    stack.push(object);
    this.balloons.set(lot.id, stack);
    this.scene.add(object);
    window.setTimeout(() => {
      object.element.firstElementChild?.classList.add('rc-balloon--leaving');
      window.setTimeout(() => {
        this.scene.remove(object);
        const list = this.balloons.get(lot.id) ?? [];
        this.balloons.set(
          lot.id,
          list.filter((b) => b !== object),
        );
      }, 600);
    }, BALLOON_SECONDS * 1000);
  }

  private addLot(plot: Plot, now: number): Lot {
    const lot = new Lot(plot, this.materials);
    lot.build(plot, now);
    this.lots.set(plot.id, lot);
    this.scene.add(lot.root);
    return lot;
  }

  private removeLot(id: number, lot: Lot, animate: boolean): void {
    this.lots.delete(id);
    if (this.interiorLot === lot) {
      this.interiorReveal?.cancel();
      this.interiorLot = null;
    }
    if (this.hovered === id) this.setHovered(null);
    if (this.selected === id) this.selected = null;
    const finish = () => {
      this.scene.remove(lot.root);
      lot.dispose();
    };
    if (!animate || this.options.reducedMotion) return finish();
    // Demolition: a meteor hits the lot, the building collapses into the
    // dust and the block sinks away; a crater takes its place.
    const origin = lot.root.position;
    const cell = `${lot.plot.grid.x},${lot.plot.grid.y}`;
    const collapse = () => {
      this.shake(0.55, 0.7);
      this.dust.emit(new Vector3(origin.x, 1, origin.z), 80, {
        color: ['#efe6d6', '#c7b89f', '#9c9286'],
        speed: 3.2,
        up: 1.4,
        life: 2.2,
        spread: 9,
      });
      void this.tweens
        .run({ duration: 0.6, easing: ease.inCubic }, (k) => {
          lot.building.scale.y = Math.max(0.001, 1 - k);
          lot.props.scale.setScalar(Math.max(0.001, 1 - k));
          lot.base.position.y = -0.8 * k;
        })
        .done.then(finish);
    };
    let landed!: () => void;
    const impact = new Promise<void>((resolve) => (landed = resolve));
    this.impacts.set(cell, impact);
    void playMeteor(this.host, new Vector3(origin.x, PAD_TOP + 0.4, origin.z), () => {
      collapse();
      landed();
    }).then(() => {
      if (this.impacts.get(cell) === impact) this.impacts.delete(cell);
    });
  }

  /** The whole city trembles for a moment (a meteor hit). */
  private shake(seconds: number, strength: number): void {
    if (this.options.reducedMotion) return;
    void this.tweens
      .run({ duration: seconds, easing: ease.linear }, (k) => {
        const amount = strength * (1 - k);
        this.scene.position.set(
          (Math.random() - 0.5) * amount,
          (Math.random() - 0.5) * amount * 0.5,
          (Math.random() - 0.5) * amount,
        );
      })
      .done.then(() => this.scene.position.set(0, 0, 0));
  }

  private enqueue(plotId: number, job: () => Promise<void>): void {
    const previous = this.queues.get(plotId) ?? Promise.resolve();
    const next = previous.then(() => (this.disposed ? undefined : job())).catch(() => undefined);
    this.queues.set(plotId, next);
    void next.then(() => {
      if (this.queues.get(plotId) === next) this.queues.delete(plotId);
    });
  }

  /**
   * Marks where a demolished plot stood, once its meteor (if still falling)
   * has hit. Its block stays on the road grid.
   */
  addRuin(ruin: Ruin): void {
    const pending = this.impacts.get(`${ruin.grid.x},${ruin.grid.y}`);
    const place = () => {
      // Built over in the meantime: nothing to mark.
      if (
        [...this.lots.values()].some(
          (l) => l.plot.grid.x === ruin.grid.x && l.plot.grid.y === ruin.grid.y,
        )
      )
        return;
      this.ruins.add(ruin, !this.options.reducedMotion);
      this.layoutTerrain(
        [...this.lots.values()].map((l) => l.plot),
        true,
      );
    };
    if (pending) void pending.then(place);
    else place();
  }

  private layoutTerrain(plots: readonly Plot[], animate: boolean): void {
    const built = plots.map(plotCell);
    const taken = new Set(built.map((c) => `${c.x},${c.y}`));
    const cells = [...built, ...this.ruins.cells().filter((c) => !taken.has(`${c.x},${c.y}`))];
    const radius = islandRadius(cells);
    this.terrain.layout(cells, radius, { animate });
    this.environment.setRadius(radius);
    this.environment.layoutClouds(radius);
    this.environment.apply(this.theme);
    this.christmas.layout(cells, radius);
    this.christmas.markDirty(this.timer.getElapsed());
    this.controls.maxDistance = radius * 4.2;
  }

  /** First load: the island rises from the clouds, then the buildings pop up. */
  private async playCityBirth(): Promise<void> {
    const lots = [...this.lots.values()].sort(
      (a, b) => a.root.position.length() - b.root.position.length(),
    );
    for (const lot of lots) lot.root.scale.set(1, 0.001, 1);
    await this.terrain.playBirth();
    lots.forEach((lot, i) => {
      void this.tweens.run(
        { duration: 0.8, delay: Math.min(i * 0.06, 2.4), easing: ease.outBack },
        (k) => lot.root.scale.set(1, Math.max(0.001, k), 1),
      ).done;
    });
  }

  // ---------------------------------------------------------------- appearance

  private applyTheme(theme: ThemeParams): void {
    this.environment.apply(theme);
    this.materials.applyTheme(theme);
    this.renderer.toneMappingExposure = theme.exposure;
    this.scene.environmentIntensity = theme.envIntensity;
    this.bloom.strength = theme.bloomStrength;
    this.bloom.enabled = theme.bloomStrength > 0.05;
    this.christmas.applyTheme(theme);
    this.container.dataset['hud'] = theme.hud;
  }

  private frameCamera(radius: number, animate: boolean): void {
    const target = new Vector3(0, 0, 0);
    // Portrait screens need more distance to fit the island's width.
    const fit = Math.max(1, 0.95 / this.camera.aspect);
    const distance = Math.max(90, radius * 3.1) * Math.min(fit, 1.9);
    const position = new Vector3(distance * 0.62, distance * 0.58, distance * 0.62);
    this.moveCamera(target, position, animate ? 1.4 : 0);
  }

  private flyTo(lot: Lot): void {
    const target = lot.root.position
      .clone()
      .add(new Vector3(lot.shape.cx, Math.min(lot.shape.height * 0.4, 18), lot.shape.cz));
    // Room for the side panels: the building should sit well inside the view.
    const distance = Math.max(62, lot.shape.height * 1.7 + 46);
    const direction = this.camera.position.clone().sub(this.controls.target).setY(0).normalize();
    if (direction.lengthSq() < 0.01) direction.set(0.7, 0, 0.7);
    const position = target
      .clone()
      .add(direction.multiplyScalar(distance * 0.75))
      .add(new Vector3(0, distance * 0.55, 0));
    this.moveCamera(target, position, 1.3);
  }

  private moveCamera(target: Vector3, position: Vector3, seconds: number): void {
    this.flight?.cancel();
    const fromTarget = this.controls.target.clone();
    const fromPosition = this.camera.position.clone();
    if (seconds === 0 || this.options.reducedMotion) {
      this.controls.target.copy(target);
      this.camera.position.copy(position);
      this.controls.update();
      return;
    }
    this.flight = this.tweens.run({ duration: seconds, easing: ease.inOutCubic }, (k) => {
      this.controls.target.lerpVectors(fromTarget, target, k);
      this.camera.position.lerpVectors(fromPosition, position, k);
    });
  }

  // ----------------------------------------------------------------- the loop

  private frame(time: number): void {
    this.timer.update(time);
    const dt = Math.min(this.timer.getDelta(), 0.1);
    const elapsed = this.timer.getElapsed();
    this.tweens.update(elapsed);
    this.controls.update(dt);
    if (!this.options.reducedMotion) {
      for (const lot of this.lots.values()) lot.update(elapsed);
      this.environment.update(elapsed);
    }
    this.terrain.update(elapsed);
    this.xray.update(elapsed);
    this.christmas.update(elapsed, dt, !this.options.reducedMotion, this.lots.values());
    this.ruins.update(elapsed, this.camera, !this.options.reducedMotion);
    this.sparks.update(dt);
    this.dust.update(dt);
    this.updateHoverRing(elapsed);

    const now = Date.now();
    if (now - this.lastVitality > VITALITY_REFRESH_MS) {
      this.lastVitality = now;
      for (const lot of this.lots.values()) lot.refreshVitality(now);
    }

    this.composer.render(dt);
    this.labels.render(this.scene, this.camera);
  }

  private resize(): void {
    const { clientWidth: w, clientHeight: h } = this.container;
    if (!w || !h) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.applyInset();
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.bloom.resolution.set(w / 2, h / 2);
    this.labels.setSize(w, h);
  }

  // -------------------------------------------------------------- interaction

  private readonly onPointerMove = (e: PointerEvent): void => {
    if (e.pointerType === 'touch') return;
    this.setHovered(this.pick(e));
  };

  private readonly onPointerDown = (e: PointerEvent): void => {
    this.pointerDown = { x: e.clientX, y: e.clientY };
  };

  private readonly onPointerUp = (e: PointerEvent): void => {
    const down = this.pointerDown;
    this.pointerDown = null;
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return; // it was a drag
    const id = this.pick(e);
    if (id !== null && id === this.selected) {
      this.options.callbacks.activate(id);
      return;
    }
    this.selected = id;
    if (id !== null) {
      const lot = this.lots.get(id);
      if (lot) this.flyTo(lot);
    }
    this.options.callbacks.select(id);
  };

  private readonly onPointerLeave = (): void => this.setHovered(null);

  private pick(e: PointerEvent): number | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const targets: Object3D[] = [];
    for (const lot of this.lots.values()) targets.push(lot.hit);
    const [hit] = this.raycaster.intersectObjects(targets, false);
    return hit ? (hit.object.userData['plotId'] as number) : null;
  }

  private setHovered(id: number | null): void {
    if (id === this.hovered) return;
    this.hovered = id;
    this.renderer.domElement.style.cursor = id === null ? '' : 'pointer';
    const lot = id === null ? null : this.lots.get(id);
    this.label.object.visible = Boolean(lot);
    if (lot) {
      this.label.set(
        lot.plot.fullName,
        `${TIER_LABELS[lot.plot.tier]} · ${Math.round(lot.plot.cityScore)} pts`,
      );
      this.label.object.position.set(
        lot.root.position.x + lot.shape.cx,
        lot.shape.height + 1.5,
        lot.root.position.z + lot.shape.cz,
      );
    }
    this.options.callbacks.hover(id);
  }

  private updateHoverRing(elapsed: number): void {
    const id = this.hovered ?? this.selected;
    const lot = id === null ? null : this.lots.get(id);
    this.hoverRing.visible = Boolean(lot);
    if (!lot) return;
    this.hoverRing.position.set(lot.root.position.x, PAD_TOP + 0.04, lot.root.position.z);
    this.materials.ring.opacity = id === this.selected ? 0.95 : 0.55 + Math.sin(elapsed * 4) * 0.2;
  }
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

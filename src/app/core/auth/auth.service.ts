import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { DOCUMENT, Service, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { AppUser } from './auth.models';

type SessionState = 'unknown' | 'signed-in' | 'signed-out';

/** The session, as signals. The cookie itself is HttpOnly: the API is the only source of truth. */
@Service()
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly document = inject(DOCUMENT);

  private readonly state = signal<SessionState>('unknown');
  private readonly currentUser = signal<AppUser | null>(null);
  private pending: Promise<AppUser | null> | null = null;

  readonly user = this.currentUser.asReadonly();
  readonly isSignedIn = computed(() => this.state() === 'signed-in');

  /** Asks the API once who is signed in; later calls reuse the answer. */
  ensureSession(): Promise<AppUser | null> {
    if (this.state() !== 'unknown') return Promise.resolve(this.currentUser());
    this.pending ??= this.fetchMe().finally(() => (this.pending = null));
    return this.pending;
  }

  /** Full-page navigation: the OAuth flow is a chain of redirects through GitHub. */
  signIn(): void {
    this.document.location.assign('/api/auth/github');
  }

  async signOut(): Promise<void> {
    try {
      await firstValueFrom(this.http.post('/api/auth/logout', null));
    } finally {
      this.currentUser.set(null);
      this.state.set('signed-out');
    }
  }

  /** A 401 from any API call: the session ended elsewhere. */
  markSignedOut(): void {
    this.currentUser.set(null);
    this.state.set('signed-out');
  }

  private async fetchMe(): Promise<AppUser | null> {
    try {
      const user = await firstValueFrom(this.http.get<AppUser>('/api/auth/me'));
      this.currentUser.set(user);
      this.state.set('signed-in');
      return user;
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 401) {
        this.markSignedOut();
        return null;
      }
      // API unreachable: stay "unknown" so the next navigation tries again.
      throw error;
    }
  }
}

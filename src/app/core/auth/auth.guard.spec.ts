import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import {
  Router,
  UrlTree,
  provideRouter,
  type PartialMatchRouteSnapshot,
  type Route,
  type UrlSegment,
} from '@angular/router';
import { authGuard, guestGuard, peekGuard } from './auth.guard';
import { AuthService } from './auth.service';

describe('auth guards', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
  });

  const run = (guard: typeof authGuard) =>
    TestBed.runInInjectionContext(() =>
      guard({} as Route, [] as UrlSegment[], {} as PartialMatchRouteSnapshot),
    ) as Promise<boolean | UrlTree>;

  it('lets a signed-in user into the city', async () => {
    const result = run(authGuard);
    http
      .expectOne('/api/auth/me')
      .flush({ id: 1, githubId: 2, username: 'ana', displayName: null, avatarUrl: null });
    expect(await result).toBe(true);
    expect(TestBed.inject(AuthService).user()?.username).toBe('ana');
  });

  it('sends a visitor without a session to /login', async () => {
    const result = run(authGuard);
    http
      .expectOne('/api/auth/me')
      .flush({ message: 'missing_credentials' }, { status: 401, statusText: 'Unauthorized' });
    const tree = (await result) as UrlTree;
    expect(TestBed.inject(Router).serializeUrl(tree)).toBe('/login');
  });

  it('reports an unreachable API on the login page', async () => {
    const result = run(authGuard);
    http.expectOne('/api/auth/me').error(new ProgressEvent('error'));
    const tree = (await result) as UrlTree;
    expect(TestBed.inject(Router).serializeUrl(tree)).toBe('/login?error=api_unreachable');
  });

  it('sends a signed-in user from /login to the city, asking the API once', async () => {
    const first = run(authGuard);
    http
      .expectOne('/api/auth/me')
      .flush({ id: 1, githubId: 2, username: 'ana', displayName: null, avatarUrl: null });
    await first;
    const tree = (await run(guestGuard)) as UrlTree;
    http.expectNone('/api/auth/me');
    expect(TestBed.inject(Router).serializeUrl(tree)).toBe('/city');
  });

  it('lets a visitor without a session peek at the city', async () => {
    const result = run(peekGuard);
    http
      .expectOne('/api/auth/me')
      .flush({ message: 'missing_credentials' }, { status: 401, statusText: 'Unauthorized' });
    expect(await result).toBe(true);
  });

  it('gives a signed-in user the full city instead of the peek', async () => {
    const result = run(peekGuard);
    http
      .expectOne('/api/auth/me')
      .flush({ id: 1, githubId: 2, username: 'ana', displayName: null, avatarUrl: null });
    const tree = (await result) as UrlTree;
    expect(TestBed.inject(Router).serializeUrl(tree)).toBe('/city');
  });
});

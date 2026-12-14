import { PLATFORM_ID, inject } from '@angular/core';
import { isPlatformServer } from '@angular/common';
import { Router, type CanMatchFn } from '@angular/router';
import { AuthService } from './auth.service';

/** `/city` needs a session; anyone else goes to `/login`. */
export const authGuard: CanMatchFn = async () => {
  const router = inject(Router);
  // The city renders in the browser only: never check a session during SSR.
  if (isPlatformServer(inject(PLATFORM_ID))) return true;
  try {
    return (await inject(AuthService).ensureSession()) ? true : router.createUrlTree(['/login']);
  } catch {
    return router.createUrlTree(['/login'], { queryParams: { error: 'api_unreachable' } });
  }
};

/**
 * `/espiar`: the city without signing in, to look around. Someone already
 * signed in gets the full city instead.
 */
export const peekGuard: CanMatchFn = async () => {
  if (isPlatformServer(inject(PLATFORM_ID))) return true;
  const router = inject(Router);
  try {
    return (await inject(AuthService).ensureSession()) ? router.createUrlTree(['/city']) : true;
  } catch {
    return true; // the city page itself says the API is unreachable
  }
};

/** `/login` sends someone already signed in straight to the city. */
export const guestGuard: CanMatchFn = async () => {
  if (isPlatformServer(inject(PLATFORM_ID))) return true; // prerendered at build time
  const router = inject(Router);
  try {
    return (await inject(AuthService).ensureSession()) ? router.createUrlTree(['/city']) : true;
  } catch {
    return true;
  }
};

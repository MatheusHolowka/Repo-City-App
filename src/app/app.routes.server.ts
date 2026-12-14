import { RenderMode, ServerRoute } from '@angular/ssr';

export const serverRoutes: ServerRoute[] = [
  // Static and the same for everyone: rendered once at build time.
  { path: 'login', renderMode: RenderMode.Prerender },
  // Depends on the session cookie and on WebGL: rendered in the browser only.
  { path: 'city', renderMode: RenderMode.Client },
  { path: '**', renderMode: RenderMode.Client },
];

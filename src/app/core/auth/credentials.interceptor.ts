import type { HttpInterceptorFn } from '@angular/common/http';

/** Sends the session cookie with every API call (same origin in dev through the proxy). */
export const credentialsInterceptor: HttpInterceptorFn = (req, next) =>
  next(req.url.startsWith('/api/') ? req.clone({ withCredentials: true }) : req);

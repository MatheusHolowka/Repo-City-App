import {
  AngularNodeAppEngine,
  createNodeRequestHandler,
  isMainModule,
  writeResponseToNodeResponse,
} from '@angular/ssr/node';
import express from 'express';
import { join } from 'node:path';
import { createApiProxy } from './api-proxy';

const browserDistFolder = join(import.meta.dirname, '../browser');

const app = express();

/**
 * Hosts this server answers for, against Host-header SSRF: NG_ALLOWED_HOSTS
 * (comma-separated) plus the public hostname Render gives the service.
 */
const allowedHosts = [
  ...(process.env['NG_ALLOWED_HOSTS'] ?? '').split(','),
  process.env['RENDER_EXTERNAL_HOSTNAME'] ?? '',
]
  .map((host) => host.trim())
  .filter(Boolean);
const angularApp = new AngularNodeAppEngine(allowedHosts.length ? { allowedHosts } : undefined);

/**
 * In production the API sits behind this server, at API_ORIGIN (for example
 * https://repocity-api.onrender.com). In development `ng serve` proxies /api.
 */
const apiOrigin = process.env['API_ORIGIN'];
if (apiOrigin) {
  app.use('/api', createApiProxy(apiOrigin));
}

/**
 * Serve static files from /browser
 */
app.use(
  express.static(browserDistFolder, {
    maxAge: '1y',
    index: false,
    redirect: false,
  }),
);

/**
 * Handle all other requests by rendering the Angular application.
 */
app.use((req, res, next) => {
  angularApp
    .handle(req)
    .then((response) => (response ? writeResponseToNodeResponse(response, res) : next()))
    .catch(next);
});

/**
 * Start the server if this module is the main entry point, or it is ran via PM2.
 * The server listens on the port defined by the `PORT` environment variable, or defaults to 4000.
 */
if (isMainModule(import.meta.url) || process.env['pm_id']) {
  const port = process.env['PORT'] || 4000;
  app.listen(port, (error) => {
    if (error) {
      throw error;
    }

    console.log(`Node Express server listening on http://localhost:${port}`);
  });
}

/**
 * Request handler used by the Angular CLI (for dev-server and during build) or Firebase Cloud Functions.
 */
export const reqHandler = createNodeRequestHandler(app);

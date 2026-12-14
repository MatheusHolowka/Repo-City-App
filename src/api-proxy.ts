import { request as httpRequest, type IncomingMessage, type ServerResponse } from 'node:http';
import { request as httpsRequest } from 'node:https';

/** Headers about one connection, not the message (RFC 9110 §7.6.1): never forwarded. */
const HOP_BY_HOP = [
  'connection',
  'keep-alive',
  'proxy-connection',
  'transfer-encoding',
  'upgrade',
  'te',
  'trailer',
];

function withoutHopByHop<T extends Record<string, unknown>>(headers: T): T {
  const copy = { ...headers };
  for (const name of HOP_BY_HOP) delete copy[name];
  return copy;
}

/**
 * Forwards `/api` to the API in production, as the dev server's proxy does in
 * development: the browser sees one origin, so the `__Host-` session cookie,
 * the OAuth callback and the event stream work unchanged. Bodies are piped,
 * not buffered: the webhook signature is checked on the exact bytes and the
 * event stream reaches the browser as it is written.
 */
export function createApiProxy(apiOrigin: string) {
  const target = new URL(apiOrigin);
  const send = target.protocol === 'https:' ? httpsRequest : httpRequest;

  return (req: IncomingMessage & { originalUrl?: string }, res: ServerResponse): void => {
    const headers = withoutHopByHop(req.headers);
    if (req.headers.host) headers['x-forwarded-host'] = req.headers.host;
    headers.host = target.host;

    const upstream = send(
      {
        protocol: target.protocol,
        hostname: target.hostname,
        port: target.port,
        method: req.method,
        path: req.originalUrl ?? req.url,
        headers,
      },
      (response) => {
        res.writeHead(response.statusCode ?? 502, withoutHopByHop(response.headers));
        response.pipe(res);
      },
    );

    upstream.on('error', () => {
      if (res.headersSent) {
        res.destroy();
        return;
      }
      res.writeHead(502, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ statusCode: 502, message: 'API indisponível' }));
    });
    // The browser left (a closed tab ends the event stream): stop the upstream request too.
    res.on('close', () => upstream.destroy());
    req.pipe(upstream);
  };
}

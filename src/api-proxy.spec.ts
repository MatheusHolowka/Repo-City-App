import { createServer, request, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApiProxy } from './api-proxy';

interface Seen {
  method?: string;
  url?: string;
  headers?: IncomingHttpHeaders;
  body?: string;
}

function listen(server: Server): Promise<string> {
  return new Promise((resolve) =>
    server.listen(0, '127.0.0.1', () =>
      resolve(`http://127.0.0.1:${(server.address() as AddressInfo).port}`),
    ),
  );
}

function close(server: Server): Promise<void> {
  server.closeAllConnections();
  return new Promise((resolve) => server.close(() => resolve()));
}

function call(
  origin: string,
  path: string,
  options: { method?: string; headers?: Record<string, string>; body?: string } = {},
): Promise<{ status: number; headers: IncomingHttpHeaders; body: string }> {
  return new Promise((resolve, reject) => {
    const req = request(
      `${origin}${path}`,
      { method: options.method ?? 'GET', headers: options.headers },
      (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk: string) => (body += chunk));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body }));
      },
    );
    req.on('error', reject);
    req.end(options.body);
  });
}

describe('createApiProxy', () => {
  let api: Server;
  let front: Server;
  let frontOrigin: string;
  let apiOrigin: string;
  const seen: Seen = {};

  beforeEach(async () => {
    api = createServer((req, res) => {
      let body = '';
      req.on('data', (chunk: Buffer) => (body += chunk.toString('utf8')));
      req.on('end', () => {
        Object.assign(seen, { method: req.method, url: req.url, headers: req.headers, body });
        if (req.url === '/api/events') {
          res.writeHead(200, { 'content-type': 'text/event-stream' });
          res.write('data: one\n\n');
          setTimeout(() => res.end('data: two\n\n'), 20);
          return;
        }
        res.writeHead(201, {
          'content-type': 'application/json',
          'set-cookie': ['__Host-sid=abc; Path=/; HttpOnly; Secure', 'other=1; Path=/'],
        });
        res.end('{"ok":true}');
      });
    });
    apiOrigin = await listen(api);
    const proxy = createApiProxy(apiOrigin);
    front = createServer((req, res) => proxy(req, res));
    frontOrigin = await listen(front);
  });

  afterEach(async () => {
    await close(front);
    await close(api);
  });

  it('forwards method, full path, cookies and the exact body', async () => {
    const payload = '{"fullName":"octocat/Hello-World"}';
    const response = await call(frontOrigin, '/api/city/plots?x=1', {
      method: 'POST',
      headers: { cookie: '__Host-sid=abc', 'content-type': 'application/json', host: 'repocity.example' },
      body: payload,
    });

    expect(response.status).toBe(201);
    expect(response.body).toBe('{"ok":true}');
    expect(response.headers['set-cookie']).toEqual([
      '__Host-sid=abc; Path=/; HttpOnly; Secure',
      'other=1; Path=/',
    ]);
    expect(seen.method).toBe('POST');
    expect(seen.url).toBe('/api/city/plots?x=1');
    expect(seen.body).toBe(payload);
    expect(seen.headers?.cookie).toBe('__Host-sid=abc');
    expect(seen.headers?.host).toBe(new URL(apiOrigin).host);
    expect(seen.headers?.['x-forwarded-host']).toBe('repocity.example');
  });

  it('streams server-sent events through', async () => {
    const response = await call(frontOrigin, '/api/events');
    expect(response.headers['content-type']).toBe('text/event-stream');
    expect(response.body).toBe('data: one\n\ndata: two\n\n');
  });

  it('answers 502 when the API is unreachable', async () => {
    await close(api);
    const response = await call(frontOrigin, '/api/auth/me');
    expect(response.status).toBe(502);
    api = createServer();
    await listen(api);
  });
});

import { createServer, request as httpRequest, type IncomingMessage, type ServerResponse } from 'node:http';
import { connect, type AddressInfo } from 'node:net';
import { pipeline, type Duplex } from 'node:stream';
import { ALLOWED_PORTS, resolvePublic } from './url-guard';

/**
 * Proxy local por el que sale TODO el tráfico de Chromium. Resuelve el DNS y se
 * conecta a la IP ya validada, así que ni redirecciones, ni subrecursos, ni DNS
 * rebinding pueden alcanzar la red interna.
 */
export async function startFilteringProxy(): Promise<{ url: string; close: () => Promise<void> }> {
  const server = createServer((req, res) => void forwardHttp(req, res));
  const sockets = new Set<Duplex>();
  server.on('connection', (socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
  });
  server.on('connect', (req, client, head) => void tunnel(req, client, head));
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise((done) => {
        for (const socket of sockets) socket.destroy();
        server.close(() => done());
      }),
  };
}

async function safeTarget(hostname: string, port: number): Promise<string> {
  if (!ALLOWED_PORTS.has(port)) throw new Error('Puerto no permitido');
  return resolvePublic(hostname);
}

async function tunnel(req: IncomingMessage, client: Duplex, head: Buffer): Promise<void> {
  client.on('error', () => client.destroy());
  try {
    const target = new URL(`http://${req.url}`);
    const port = Number(target.port || 80);
    const address = await safeTarget(target.hostname, port);
    const upstream = connect(port, address, () => {
      client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      upstream.write(head);
      upstream.pipe(client).pipe(upstream);
    });
    upstream.on('error', () => client.destroy());
    client.on('close', () => upstream.destroy());
  } catch {
    client.end('HTTP/1.1 403 Forbidden\r\n\r\n');
  }
}

/** Corre fuera del try de `forwardHttp`: `writeHead` lanza ante un status o cabeceras inválidas. */
export function relay(response: IncomingMessage, res: ServerResponse): void {
  try {
    res.writeHead(response.statusCode ?? 502, response.headers);
    pipeline(response, res, (error) => error && res.destroy());
  } catch {
    response.destroy();
    res.destroy();
  }
}

async function forwardHttp(req: IncomingMessage, res: ServerResponse): Promise<void> {
  try {
    const target = new URL(req.url ?? '');
    if (target.protocol !== 'http:') throw new Error('Protocolo no permitido');
    const port = Number(target.port || 80);
    const address = await safeTarget(target.hostname, port);
    const upstream = httpRequest(
      { host: address, port, method: req.method, path: target.pathname + target.search, headers: req.headers },
      (response) => relay(response, res),
    );
    upstream.on('error', () => res.destroy());
    req.pipe(upstream);
  } catch {
    res.writeHead(403).end();
  }
}

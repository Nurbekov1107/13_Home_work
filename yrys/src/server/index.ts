/* Yrys game server: static client + WebSocket rooms + JSON-file persistence. No external services. */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, type WebSocket } from 'ws';
import { MAX_MSG_BYTES } from '../shared/protocol';
import { randomId, RoomManager, type Conn, type Persistence } from './rooms';

const PORT = Number(process.env.PORT ?? 8787);
const HOST = process.env.HOST ?? '0.0.0.0';
const here = fileURLToPath(new URL('.', import.meta.url));
const STATIC_DIR = resolve(process.env.STATIC_DIR ?? join(here, 'client'));
const DATA_DIR = resolve(process.env.DATA_DIR ?? join(process.cwd(), 'data'));
const ROOMS_DIR = join(DATA_DIR, 'rooms');
mkdirSync(ROOMS_DIR, { recursive: true });

const fileStore: Persistence = {
  save(code, room) {
    const f = join(ROOMS_DIR, code + '.json');
    writeFileSync(f + '.tmp', JSON.stringify(room));
    renameSync(f + '.tmp', f);
  },
  loadAll() {
    const out = [];
    for (const f of readdirSync(ROOMS_DIR)) {
      if (!f.endsWith('.json')) continue;
      try { out.push(JSON.parse(readFileSync(join(ROOMS_DIR, f), 'utf8'))); } catch (e) { console.error('bad room file', f, e); }
    }
    return out;
  },
  remove(code) { try { unlinkSync(join(ROOMS_DIR, code + '.json')); } catch { /* already gone */ } },
};

const rooms = new RoomManager(fileStore);
console.log(`[yrys] loaded ${rooms.rooms.size} rooms from ${ROOMS_DIR}`);

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
};
const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'SAMEORIGIN',
  'Content-Security-Policy': "default-src 'self'; connect-src 'self' ws: wss:; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; font-src 'self' data:",
};

function serveStatic(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? '/', 'http://x');
  if (url.pathname === '/healthz') { res.writeHead(200, { 'Content-Type': 'text/plain' }); return res.end('ok'); }
  let decoded: string;
  try { decoded = decodeURIComponent(url.pathname); } catch { res.writeHead(400); return res.end(); }
  if (decoded.includes('\0')) { res.writeHead(400); return res.end(); }
  let p = normalize(decoded).replace(/^([/\\])+/, '');
  let file = resolve(STATIC_DIR, p);
  if (file !== STATIC_DIR && !file.startsWith(STATIC_DIR + sep)) { res.writeHead(403); return res.end(); }
  if (!existsSync(file) || statSync(file).isDirectory()) { file = join(STATIC_DIR, 'index.html'); p = 'index.html'; }
  if (!existsSync(file)) { res.writeHead(404); return res.end('Client not built. Run: npm run build'); }
  const ext = extname(file);
  const immutable = p.startsWith('assets/');
  res.writeHead(200, { 'Content-Type': MIME[ext] ?? 'application/octet-stream', 'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache', ...SECURITY_HEADERS });
  res.end(readFileSync(file));
}

const server = createServer((req, res) => {
  try { serveStatic(req, res); } catch (e) { console.error('http error', (e as Error).message); if (!res.headersSent) res.writeHead(500); res.end(); }
});
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: MAX_MSG_BYTES });

wss.on('connection', (ws: WebSocket, req) => {
  const conn: Conn = { id: randomId(6), send: msg => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg)); } };
  rooms.connect(conn);
  let tokens = 40; // simple token-bucket rate limit: 40 burst, 15/s refill
  const refill = setInterval(() => { tokens = Math.min(40, tokens + 15); }, 1000);
  let alive = true;
  ws.on('pong', () => { alive = true; });
  const hb = setInterval(() => { if (!alive) return ws.terminate(); alive = false; ws.ping(); }, 25000);
  ws.on('message', (data, isBinary) => {
    if (isBinary) return;
    if (--tokens < 0) return conn.send({ type: 'error', key: 'err.rate' });
    let msg: unknown;
    try { msg = JSON.parse(String(data)); } catch { return conn.send({ type: 'error', key: 'err.bad' }); }
    rooms.handle(conn, msg);
  });
  ws.on('close', () => { clearInterval(refill); clearInterval(hb); rooms.disconnect(conn); });
  ws.on('error', e => console.error('ws error', req.socket.remoteAddress, e.message));
});

setInterval(() => rooms.tickAll(), 1000);
setInterval(() => rooms.gc(), 3600_000);

server.listen(PORT, HOST, () => console.log(`[yrys] http://localhost:${PORT}  (static: ${STATIC_DIR}, data: ${DATA_DIR})`));

for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => { rooms.flush(); process.exit(0); });

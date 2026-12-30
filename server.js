import http from 'node:http';
import os from 'node:os';
import zlib from 'node:zlib';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { Game, IDLE_MS, randomHex } from './game.js';

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '127.0.0.1';
const MAX_ROOMS = 1000;

const file = (p) => fileURLToPath(new URL(p, import.meta.url));
const STATIC = {
  '/logo.svg': ['public/logo.svg', 'image/svg+xml'],
  '/icon.svg': ['public/icon.svg', 'image/svg+xml'],
  '/style.css': ['public/style.css', 'text/css'],
  '/fonts/fonts.css': ['public/fonts/fonts.css', 'text/css'],
  '/fonts/title.woff2': ['public/fonts/title.woff2', 'font/woff2'],
  '/fonts/text.woff2': ['public/fonts/text.woff2', 'font/woff2'],
  '/fonts/LICENSE.txt': ['public/fonts/LICENSE.txt', 'text/plain'],
  '/app.js': ['public/app.js', 'text/javascript'],
  '/rules.js': ['public/rules.js', 'text/javascript'],
  '/physics.js': ['public/physics.js', 'text/javascript'],
  '/ops.js': ['public/ops.js', 'text/javascript'],
  '/film.js': ['public/film.js', 'text/javascript'],
  '/view.js': ['public/view.js', 'text/javascript'],
  '/models.js': ['public/models.js', 'text/javascript'],
  '/voice.js': ['public/voice.js', 'text/javascript'],
  '/sound.js': ['public/sound.js', 'text/javascript'],
  '/pieces.js': ['public/pieces.js', 'text/javascript'],
  '/vendor/chess.js': ['node_modules/chess.js/dist/esm/chess.js', 'text/javascript'],
};
const rooms = new Map();

function lanBase() {
  if (!process.env.LAN) return null;
  for (const list of Object.values(os.networkInterfaces()))
    for (const a of list) if (a.family === 'IPv4' && !a.internal) return `http://${a.address}:${PORT}`;
  return null;
}

function createRoom(options) {
  let id;
  do id = randomHex(4); while (rooms.has(id));
  const { game, token } = Game.create(id, options);
  rooms.set(id, { game, sockets: new Set() });
  return { id, token };
}

const online = (room) => new Set([...room.sockets].map((ws) => ws.token));
const send = (ws, msg) => ws.readyState === 1 && ws.send(JSON.stringify(msg));

function broadcast(room) {
  const list = online(room);
  for (const ws of room.sockets) send(ws, room.game.view(ws.token, list));
}

function armTimer(room) {
  clearTimeout(room.timer);
  const at = room.game.flagAt();
  if (at !== null) room.timer = setTimeout(() => (room.game.flagIfOut() ? broadcast(room) : armTimer(room)), at - Date.now() + 20);
}

function handle(ws, msg) {
  if (!msg || typeof msg !== 'object') return;
  if (msg.t === 'join' && !ws.room) {
    const room = rooms.get(String(msg.room));
    if (!room) return send(ws, { t: 'missing' });
    ws.token = room.game.seatFor(msg, online(room));
    ws.room = room;
    room.sockets.add(ws);
    room.game.touched = Date.now();
    send(ws, { t: 'joined', token: ws.token });
    return broadcast(room);
  }
  const { room } = ws;
  if (!room || msg.t === 'ping') return;
  const to = room.game.act(ws.token, msg);
  if (to === 'all') { armTimer(room); broadcast(room); }
  else if (to === 'me') send(ws, room.game.view(ws.token, online(room)));
}

const brotli = promisify(zlib.brotliCompress), gzip = promisify(zlib.gzip), cache = new Map();
const squeeze = (body, quality) => brotli(body, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: quality, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: body.length } });
async function load(path) {
  const full = file(path), { mtimeMs } = await stat(full), old = cache.get(path);
  if (old?.mtimeMs === mtimeMs) return old;
  const raw = await readFile(full), item = { mtimeMs, raw, tag: `"${createHash('sha1').update(raw).digest('base64url').slice(0, 16)}"`, br: null, gz: null };
  cache.set(path, item);
  return item;
}
async function sendFile(req, res, path, type, forever = false, code = 200) {
  const item = await load(path), text = !/^(audio|font)\//.test(type), accept = String(req.headers['accept-encoding'] ?? '');
  const head = { 'content-type': text ? `${type}; charset=utf-8` : type, 'cache-control': forever ? 'public, max-age=31536000, immutable' : 'no-cache', etag: item.tag, 'x-content-type-options': 'nosniff' };
  if (text) head.vary = 'accept-encoding';
  if (code === 200 && req.headers['if-none-match']?.replace(/^W\//, '') === item.tag) { res.writeHead(304, head); return res.end(); }
  let body = item.raw;
  if (text && /\bbr\b/.test(accept)) { body = await (item.br ??= squeeze(item.raw, 5)); head['content-encoding'] = 'br'; }
  else if (text && /\bgzip\b/.test(accept)) { body = await (item.gz ??= gzip(item.raw)); head['content-encoding'] = 'gzip'; }
  head['content-length'] = body.length;
  res.writeHead(code, head);
  res.end(body);
}
async function warmCache() {
  const html = await readFile(file('public/index.html'), 'utf8');
  const vendor = [...html.matchAll(/\/vendor\/three-[^/]+\/([\w/.-]+\.js)/g)].map((m) => `node_modules/three/${m[1]}`);
  for (const path of new Set(['public/index.html', ...Object.values(STATIC).filter(([, type]) => !type.startsWith('font/')).map(([p]) => p), ...vendor, 'node_modules/three/build/three.core.js'])) {
    try { const item = await load(path); item.br = Promise.resolve(await squeeze(item.raw, 11)); } catch (err) { console.error(`압축 준비 실패: ${path}`, err.message); }
  }
}
const server = http.createServer(async (req, res) => {
  const reply = (code, type, body) => {
    res.writeHead(code, { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' });
    res.end(body);
  };
  try {
    const path = req.url.split('?')[0];
    if (req.method === 'POST' && path === '/api/rooms') {
      let body = '';
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 1000) return reply(413, 'text/plain', 'too large');
      }
      let opts;
      try { opts = JSON.parse(body); } catch { opts = null; }
      if (!opts || typeof opts !== 'object') return reply(400, 'text/plain', 'bad request');
      if (rooms.size >= MAX_ROOMS) return reply(503, 'text/plain', 'busy');
      return reply(200, 'application/json', JSON.stringify(createRoom(opts)));
    }
    if (req.method !== 'GET') return reply(405, 'text/plain', 'method not allowed');
    if (path === '/api/info') return reply(200, 'application/json', JSON.stringify({ lan: lanBase() }));
    if (path === '/' || /^\/r\/[0-9a-f]{8}$/.test(path)) return await sendFile(req, res, 'public/index.html', 'text/html');
    if (/^\/voice\/[a-z0-9_]+\.mp3$/.test(path)) return await sendFile(req, res, `public${path}`, 'audio/mpeg');
    if (Object.hasOwn(STATIC, path)) return await sendFile(req, res, ...STATIC[path]);
    const font = /^\/fonts\/pretendard-1\.3\.9\/(\d{1,2})\.woff2$/.exec(path);
    if (font) return await sendFile(req, res, `public/fonts/pretendard/${font[1]}.woff2`, 'font/woff2', true);
    const lib = /^\/vendor\/three-[\d.]+\/((?:build|examples\/jsm)\/[\w/.-]+\.js)$/.exec(path);
    if (lib && !path.includes('..')) return await sendFile(req, res, `node_modules/three/${lib[1]}`, 'text/javascript', true);
    if (String(req.headers.accept ?? '').includes('text/html')) return await sendFile(req, res, 'public/404.html', 'text/html', false, 404);
    reply(404, 'text/plain', 'not found');
  } catch (err) {
    if (err.code === 'ENOENT') return reply(404, 'text/plain', 'not found');
    console.error(err);
    if (!res.headersSent) reply(500, 'text/plain', 'server error');
  }
});

const wss = new WebSocketServer({
  server, path: '/ws', maxPayload: 4096,
  verifyClient: ({ origin, req }) => {
    try { return new URL(origin).host === req.headers.host; } catch { return false; }
  },
});
wss.on('connection', (ws) => {
  ws.alive = true;
  ws.on('pong', () => { ws.alive = true; });
  ws.on('error', () => {});
  ws.on('message', (data) => {
    let msg;
    try { msg = JSON.parse(data); } catch { return; }
    try { handle(ws, msg); } catch (err) { console.error(err); }
  });
  ws.on('close', () => {
    if (!ws.room) return;
    ws.room.sockets.delete(ws);
    ws.room.game.touched = Date.now();
    broadcast(ws.room);
  });
});
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.alive) { ws.terminate(); continue; }
    ws.alive = false;
    ws.ping();
  }
  for (const [id, room] of rooms)
    if (!room.sockets.size && Date.now() - room.game.touched > IDLE_MS) { clearTimeout(room.timer); rooms.delete(id); }
}, 20000);

server.listen(PORT, HOST, () => {
  console.log(`체스 서버: http://localhost:${PORT}`);
  warmCache();
  if (lanBase()) console.log(`같은 와이파이에서: ${lanBase()}`);
});

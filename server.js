import http from 'node:http';
import os from 'node:os';
import zlib from 'node:zlib';
import { promisify } from 'node:util';
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { Chess } from 'chess.js';
import { applyStrike, pickStrike } from './public/rules.js';

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '127.0.0.1';
const MAX_ROOMS = 1000;
const IDLE_MS = 6 * 60 * 60 * 1000;

const file = (p) => fileURLToPath(new URL(p, import.meta.url));
const STATIC = {
  '/logo.svg': ['public/logo.svg', 'image/svg+xml'],
  '/icon.svg': ['public/icon.svg', 'image/svg+xml'],
  '/style.css': ['public/style.css', 'text/css'],
  '/fonts/fonts.css': ['public/fonts/fonts.css', 'text/css'],
  '/fonts/title.woff2': ['public/fonts/title.woff2', 'font/woff2'],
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
const TIME_CONTROLS = { none: null, '5+0': [300, 0], '10+0': [600, 0], '15+10': [900, 10] };

const rooms = new Map();
const cutsceneMs = (room) => (room.moves.some((m) => m.strike) ? 11500 : 29500);
const elapsed = (room) => (room.turnStart === null ? 0 : Math.max(0, Date.now() - room.turnStart));
const other = (c) => (c === 'w' ? 'b' : 'w');

function lanBase() {
  if (!process.env.LAN) return null;
  for (const list of Object.values(os.networkInterfaces()))
    for (const a of list) if (a.family === 'IPv4' && !a.internal) return `http://${a.address}:${PORT}`;
  return null;
}

function resetGame(room) {
  clearTimeout(room.timer);
  room.chess = new Chess();
  room.moves = [];
  room.result = null;
  room.drawOffer = null;
  room.rematch = { w: false, b: false };
  const tc = TIME_CONTROLS[room.tc];
  room.clock = tc ? { w: tc[0] * 1000, b: tc[0] * 1000 } : null;
  room.turnStart = null;
}

function createRoom({ color, tc, local }) {
  let id;
  do id = randomBytes(4).toString('hex'); while (rooms.has(id));
  const token = randomBytes(16).toString('hex');
  const seat = color === 'w' || color === 'b' ? color : randomInt(2) ? 'w' : 'b';
  const room = {
    id, local: !!local, tc: Object.hasOwn(TIME_CONTROLS, tc) ? tc : 'none',
    seats: { w: null, b: null }, sockets: new Set(), touched: Date.now(),
  };
  room.seats[seat] = token;
  if (room.local) room.seats[other(seat)] = token;
  resetGame(room);
  rooms.set(id, room);
  return { id, token };
}

const online = (room, c) => [...room.sockets].some((s) => s.token === room.seats[c]);

function finish(room, winner, reason) {
  chargeClock(room);
  clearTimeout(room.timer);
  room.turnStart = null;
  room.drawOffer = null;
  room.result = { winner, reason };
}

function chargeClock(room) {
  if (!room.clock || room.turnStart === null) return;
  const turn = room.chess.turn();
  room.clock[turn] = Math.max(0, room.clock[turn] - elapsed(room));
  room.turnStart = Date.now();
}

function canMate(chess, color) {
  const rest = chess.board().flat().filter((p) => p && p.color === color && p.type !== 'k');
  return !(rest.length === 0 || (rest.length === 1 && 'nb'.includes(rest[0].type)));
}

function flagIfOut(room) {
  if (room.result || !room.clock || room.turnStart === null) return;
  const turn = room.chess.turn();
  if (room.clock[turn] - elapsed(room) > 0) return;
  const winner = canMate(room.chess, other(turn)) ? other(turn) : null;
  finish(room, winner, 'timeout');
  broadcast(room);
}

function armTimer(room) {
  clearTimeout(room.timer);
  if (!room.clock || room.turnStart === null) return;
  room.timer = setTimeout(() => flagIfOut(room), room.clock[room.chess.turn()] + Math.max(0, room.turnStart - Date.now()) + 20);
}

function playMove(room, { from, to, promotion }) {
  const mover = room.chess.turn();
  let move;
  try {
    move = room.chess.move({ from: String(from), to: String(to), promotion: 'qrbn'.includes(promotion) ? promotion : undefined });
  } catch {
    return false;
  }
  afterTurn(room, mover, { color: mover, san: move.san, from: move.from, to: move.to, captured: move.captured });
  return true;
}

function playStrike(room) {
  const mover = room.chess.turn();
  const hit = pickStrike(room.chess);
  if (!hit) return false;
  applyStrike(room.chess, hit.map((v) => v.sq));
  afterTurn(room, mover, { color: mover, strike: hit });
  return true;
}

function afterTurn(room, mover, entry) {
  if (room.clock) {
    if (room.turnStart !== null) {
      room.clock[mover] = Math.max(0, room.clock[mover] - elapsed(room));
      room.clock[mover] += TIME_CONTROLS[room.tc][1] * 1000;
    }
    room.turnStart = Date.now() + (entry.strike ? cutsceneMs(room) : 0);
  }
  room.moves.push(entry);
  if (room.drawOffer === other(mover)) room.drawOffer = null;

  const c = room.chess;
  if (c.isCheckmate()) finish(room, mover, 'checkmate');
  else if (c.isStalemate()) finish(room, null, 'stalemate');
  else if (c.isInsufficientMaterial()) finish(room, null, 'material');
  else if (c.isThreefoldRepetition()) finish(room, null, 'repetition');
  else if (c.isDrawByFiftyMoves()) finish(room, null, 'fifty');
  else armTimer(room);
}

function stateFor(room, token) {
  const role = room.local && token === room.seats.w ? 'both'
    : token && token === room.seats.w ? 'w'
    : token && token === room.seats.b ? 'b' : 'watch';
  const turn = room.chess.turn();
  const clock = room.clock && { ...room.clock };
  if (clock && room.turnStart !== null) clock[turn] = Math.max(0, clock[turn] - elapsed(room));
  return {
    t: 'state', id: room.id, role, local: room.local, tc: room.tc,
    moves: room.moves, clock, running: room.turnStart !== null, hold: Math.max(0, (room.turnStart ?? 0) - Date.now()),
    ready: !!(room.seats.w && room.seats.b),
    online: { w: online(room, 'w'), b: online(room, 'b') },
    result: room.result, drawOffer: room.drawOffer, rematch: room.rematch,
  };
}

const send = (ws, msg) => ws.readyState === 1 && ws.send(JSON.stringify(msg));
function broadcast(room) {
  for (const ws of room.sockets) send(ws, stateFor(room, ws.token));
}

function join(ws, { room: id, token, saved }) {
  const room = rooms.get(String(id));
  if (!room) return send(ws, { t: 'missing' });
  const has = (t) => t && (room.seats.w === t || room.seats.b === t);
  const busy = (t) => [...room.sockets].some((s) => s.token === t);
  if (has(token)) ws.token = token;
  else if (has(saved) && !busy(saved)) ws.token = saved;
  else {
    const open = !room.seats.w ? 'w' : !room.seats.b ? 'b' : null;
    ws.token = open ? (room.seats[open] = randomBytes(16).toString('hex')) : null;
  }
  ws.room = room;
  room.sockets.add(ws);
  send(ws, { t: 'joined', token: ws.token });
  broadcast(room);
}

function handle(ws, msg) {
  if (!msg || typeof msg !== 'object') return;
  if (msg.t === 'join' && !ws.room) return join(ws, msg);
  const room = ws.room;
  if (!room || !ws.token) return;
  room.touched = Date.now();
  flagIfOut(room);
  const turn = room.chess.turn();
  const me = room.local ? turn : room.seats.w === ws.token ? 'w' : 'b';
  const ready = room.seats.w && room.seats.b;

  if (msg.t === 'rematch') {
    if (!room.result) return;
    room.rematch[me] = true;
    if (room.local || (room.rematch.w && room.rematch.b)) {
      room.seats = { w: room.seats.b, b: room.seats.w };
      resetGame(room);
    }
  } else if (room.result || !ready) {
  } else if (msg.t === 'move') {
    if (turn !== me || !playMove(room, msg)) return send(ws, stateFor(room, ws.token));
  } else if (msg.t === 'strike') {
    if (turn !== me || !playStrike(room)) return send(ws, stateFor(room, ws.token));
  } else if (msg.t === 'resign') {
    finish(room, other(me), 'resign');
  } else if (msg.t === 'draw') {
    if (room.local || room.drawOffer === other(me)) finish(room, null, 'agreement');
    else room.drawOffer = me;
  } else if (msg.t === 'decline') {
    if (room.drawOffer === other(me)) room.drawOffer = null;
  } else return;
  broadcast(room);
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
  const vendor = [...html.matchAll(/\/vendor\/three@[^/]+\/([\w/.-]+\.js)/g)].map((m) => `node_modules/three/${m[1]}`);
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
    const lib = /^\/vendor\/three@[\d.]+\/((?:build|examples\/jsm)\/[\w/.-]+\.js)$/.exec(path);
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
    ws.room.touched = Date.now();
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
    if (!room.sockets.size && Date.now() - room.touched > IDLE_MS) { clearTimeout(room.timer); rooms.delete(id); }
}, 20000);

server.listen(PORT, HOST, () => {
  console.log(`체스 서버: http://localhost:${PORT}`);
  warmCache();
  if (lanBase()) console.log(`같은 와이파이에서: ${lanBase()}`);
});

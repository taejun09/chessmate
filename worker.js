import { DurableObject } from 'cloudflare:workers';
import { Game, IDLE_MS, randomHex } from './game.js';

const ROOM = /^[0-9a-f]{8}$/;
const PING = '{"t":"ping"}';
const text = (body, status) => new Response(body, { status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
const post = (ws, msg) => { try { ws.send(JSON.stringify(msg)); } catch {} };

export class ChessRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    const saved = ctx.storage.kv.get('game');
    this.game = saved ? Game.load(saved) : null;
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, '{"t":"pong"}'));
  }

  async create(id, options) {
    if (this.game) return null;
    const { game, token } = Game.create(id, options);
    this.game = game;
    await this.commit();
    return token;
  }

  async fetch() {
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  sockets(gone) {
    return this.ctx.getWebSockets().filter((ws) => ws !== gone && ws.readyState === WebSocket.OPEN && ws.deserializeAttachment());
  }

  broadcast(gone) {
    const list = this.sockets(gone), online = new Set(list.map((ws) => ws.deserializeAttachment().token));
    for (const ws of list) post(ws, this.game.view(ws.deserializeAttachment().token, online));
  }

  async commit() {
    this.ctx.storage.kv.put('game', this.game.save());
    await this.ctx.storage.setAlarm(this.game.flagAt() ?? this.game.touched + IDLE_MS);
  }

  async webSocketMessage(ws, data) {
    if (typeof data !== 'string' || data.length > 4096) return;
    let msg;
    try { msg = JSON.parse(data); } catch { return; }
    if (!msg || typeof msg !== 'object') return;
    if (!this.game) return post(ws, { t: 'missing' });
    const me = ws.deserializeAttachment();
    if (!me) {
      if (msg.t !== 'join') return;
      const token = this.game.seatFor(msg, new Set(this.sockets().map((s) => s.deserializeAttachment().token)));
      this.game.touched = Date.now();
      ws.serializeAttachment({ token });
      await this.commit();
      post(ws, { t: 'joined', token });
      return this.broadcast();
    }
    const to = this.game.act(me.token, msg);
    if (to === 'all') { await this.commit(); this.broadcast(); }
    else if (to === 'me') post(ws, this.game.view(me.token, new Set(this.sockets().map((s) => s.deserializeAttachment().token))));
  }

  async webSocketClose(ws) {
    if (this.game && ws.deserializeAttachment()) this.broadcast(ws);
  }

  async webSocketError(ws) {
    await this.webSocketClose(ws);
  }

  async alarm() {
    if (!this.game) return;
    if (this.game.flagIfOut()) { await this.commit(); return this.broadcast(); }
    if (this.game.flagAt() === null && Date.now() >= this.game.touched + IDLE_MS) {
      if (!this.sockets().length) {
        this.game = null;
        return this.ctx.storage.deleteAll();
      }
      this.game.touched = Date.now();
    }
    await this.commit();
  }
}

async function createRoom(request, env) {
  const { success } = await env.CREATE_LIMIT.limit({ key: request.headers.get('cf-connecting-ip') ?? 'local' });
  if (!success) return text('too many', 429);
  const body = await request.text();
  if (body.length > 1000) return text('too large', 413);
  let options;
  try { options = JSON.parse(body); } catch { options = null; }
  if (!options || typeof options !== 'object') return text('bad request', 400);
  const { color, tc, local } = options;
  for (let i = 0; i < 5; i++) {
    const id = randomHex(4), token = await env.ROOMS.getByName(id).create(id, { color, tc, local });
    if (token) return Response.json({ id, token }, { headers: { 'cache-control': 'no-store' } });
  }
  return text('busy', 503);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url), path = url.pathname;
    if (path === '/ws') {
      if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') return text('upgrade required', 426);
      let origin;
      try { origin = new URL(request.headers.get('origin')).host; } catch {}
      if (origin !== url.host) return text('forbidden', 403);
      const id = url.searchParams.get('room') ?? '';
      if (ROOM.test(id)) return env.ROOMS.getByName(id).fetch(request);
      const { 0: client, 1: server } = new WebSocketPair();
      server.accept();
      server.addEventListener('message', () => post(server, { t: 'missing' }));
      return new Response(null, { status: 101, webSocket: client });
    }
    if (path === '/api/rooms' && request.method === 'POST') return createRoom(request, env);
    if (request.method !== 'GET' && request.method !== 'HEAD') return text('method not allowed', 405);
    if (path === '/api/info') return Response.json({ lan: null });
    if (path.startsWith('/r/') && ROOM.test(path.slice(3))) return env.ASSETS.fetch(new Request(new URL('/', url), request));
    if (request.headers.get('accept')?.includes('text/html')) return env.ASSETS.fetch(request);
    return text('not found', 404);
  },
};

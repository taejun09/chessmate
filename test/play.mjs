import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { Chess } from 'chess.js';
import { stepToss } from '../public/physics.js';
import { applyStrike, pickStrike } from '../public/rules.js';
const BASE = process.env.BASE || 'http://localhost:3000';
const LAG = Number(process.env.LAG) || 30;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const create = async (o) => (await fetch(`${BASE}/api/rooms`, { method: 'POST', body: JSON.stringify(o) })).json();
async function client(room, token, saved) {
  const ws = new WebSocket(`${BASE.replace('http', 'ws')}/ws?room=${room}`, { origin: BASE });
  const c = { ws, send: async (m) => { ws.send(JSON.stringify(m)); await wait(LAG); } };
  ws.on('message', (d) => { const m = JSON.parse(d); if (m.t === 'joined') c.token = m.token; else c.s = m; });
  await new Promise((r) => ws.on('open', r));
  await c.send({ t: 'join', room, token, saved });
  for (let i = 0; !c.s && i < 200; i++) await wait(20);
  await wait(LAG);
  return c;
}
const mv = (s) => ({ t: 'move', from: s.slice(0, 2), to: s.slice(2, 4), promotion: s[4] });
async function pair(o = {}) {
  const { id, token } = await create({ color: 'w', tc: 'none', ...o });
  const w = await client(id, token), b = await client(id);
  return { id, w, b, play: async (l) => { let i = w.s.moves.length; for (const m of l.split(' ')) await (i++ % 2 ? b : w).send(mv(m)); } };
}

{
  const { id, token } = await create({ color: 'w', tc: 'none' });
  const w = await client(id, token);
  await w.send(mv('e2e4'));
  assert.equal(w.s.moves.length, 0, '상대가 오기 전에는 못 둠');
  const b = await client(id), v = await client(id);
  assert.deepEqual([w.s.role, b.s.role, v.s.role], ['w', 'b', 'watch']);
  await b.send(mv('e7e5')); await v.send(mv('e2e4')); await w.send(mv('e2e5'));
  assert.equal(w.s.moves.length, 0);
  await w.send(mv('f2f3')); await b.send(mv('e7e5')); await w.send(mv('g2g4')); await b.send(mv('d8h4'));
  assert.deepEqual(w.s.result, { winner: 'b', reason: 'checkmate' });
  await w.send({ t: 'rematch' }); assert.ok(w.s.result);
  await b.send({ t: 'rematch' });
  assert.deepEqual([w.s.result, w.s.role, b.s.role, w.s.moves.length], [null, 'b', 'w', 0]);
  b.ws.close(); await wait(LAG + 20);
  assert.equal(w.s.online.w, false);
  const back = await client(id, null, b.token);
  assert.equal(back.s.role, 'w');
  const tab = await client(id, null, b.token);
  assert.equal(tab.s.role, 'watch');
}
{
  const g = await pair();
  await g.play('e2e4 a7a6 e4e5 d7d5 e5d6 a6a5 g1f3 a5a4 f1e2 a4a3 e1g1 a3b2 d6c7 b2a1n c7d8q');
  assert.deepEqual([4, 10, 13, 14].map((i) => g.w.s.moves[i].san), ['exd6', 'O-O', 'bxa1=N', 'cxd8=Q+']);
}
{
  let g = await pair();
  await g.w.send({ t: 'draw' }); assert.equal(g.b.s.drawOffer, 'w');
  await g.w.send({ t: 'draw' }); assert.equal(g.b.s.result, null, '자기 제안은 스스로 못 받음');
  await g.b.send({ t: 'decline' }); assert.equal(g.w.s.drawOffer, null);
  await g.b.send({ t: 'draw' }); await g.w.send({ t: 'draw' });
  assert.equal(g.w.s.result.reason, 'agreement');
  g = await pair(); await g.play('g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8');
  assert.equal(g.w.s.result.reason, 'repetition');
  g = await pair(); await g.w.send({ t: 'resign' });
  assert.deepEqual(g.b.s.result, { winner: 'b', reason: 'resign' });
}
{
  const g = await pair();
  await g.b.send({ t: 'strike' }); assert.equal(g.w.s.moves.length, 0);
  await g.w.send({ t: 'strike' });
  const hit = g.b.s.moves[0].strike;
  assert.ok(hit.length >= 2 && hit.length <= 3 && hit.every((v) => v.type !== 'k' && '78'.includes(v.sq[1])));
  await g.w.send({ t: 'strike' }); assert.equal(g.w.s.moves.length, 1, '남의 차례');
  for (let i = 0; i < 6; i++) await (i % 2 ? g.w : g.b).send({ t: 'strike' });
  assert.equal(g.w.s.moves.length, 7, '무제한');
  const c = await pair(); await c.play('e2e4 f7f6 d2d4 g7g5 d1h5');
  assert.ok(c.w.s.result?.reason === 'checkmate');
}
{
  const r = (a, b) => a + Math.random() * (b - a);
  for (let i = 0; i < 5000; i++) {
    const p = { x: r(-3.5, 3.5), y: 0, z: r(-3.5, 3.5) }, v = { x: r(-5, 5), y: r(3, 11), z: r(-5, 5) }, dt = r(0.004, 0.1);
    let t = 0;
    while (p.y > -14 && t < 7) { stepToss(p, v, dt); t += dt; }
    assert.ok(p.y <= -14, `판에 남음: ${JSON.stringify(p)}`);
  }
}
{
  assert.equal(pickStrike(new Chess('4k3/8/8/8/8/8/4r3/4K2R w - - 0 1')), null, '체크 중');
  assert.equal(pickStrike(new Chess('4k3/8/8/8/8/8/8/4K2R w - - 0 1')), null, '킹만 남음');
  for (let i = 0; i < 50; i++) assert.ok(pickStrike(new Chess('k3r3/8/8/8/4n3/8/8/4K3 w - - 0 1')).some((v) => v.sq === 'e8'));
  let strikes = 0;
  for (let i = 0; i < 150; i++) {
    const c = new Chess();
    for (let n = 0; n < 80 && !c.isGameOver(); n++) {
      const hit = Math.random() < 0.08 && pickStrike(c);
      if (hit) {
        const me = c.turn(); applyStrike(c, hit.map((v) => v.sq)); strikes++;
        assert.notEqual(c.turn(), me);
        const k = c.board().flat().find((p) => p?.type === 'k' && p.color === me);
        assert.ok(!c.isAttacked(k.square, c.turn()));
      } else { const m = c.moves(); c.move(m[Math.floor(Math.random() * m.length)]); }
    }
  }
  assert.ok(strikes > 100);
}
{
  const g = await pair({ tc: '15+10' });
  await wait(100); assert.equal(g.w.s.running, false);
  await g.play('e2e4'); await wait(300); await g.play('e7e5');
  await g.play('g1f3'); await g.b.send({ t: 'strike' });
  const before = g.w.s.clock.w; await wait(300); await g.b.send({ t: 'draw' });
  assert.equal(g.w.s.clock.w, before, '컷신 동안 시계 멈춤');
  assert.ok(g.w.s.hold > 8000);
  assert.ok(g.w.s.clock.b > 919000 - 4 * LAG && g.w.s.clock.b < 919750, String(g.w.s.clock.b));
}
{
  const { id, token } = await create({ local: true });
  const c = await client(id, token);
  await c.send(mv('e2e4')); await c.send(mv('e7e5'));
  assert.equal(c.s.moves.length, 2); assert.equal(c.s.role, 'both');
  c.ws.send('not json'); c.ws.send('null'); await c.send({ t: 'move', from: {}, to: null });
  assert.equal((await client('zzzz')).s.t, 'missing');
  assert.equal((await fetch(`${BASE}/api/rooms`, { method: 'POST', body: 'null' })).status, 400);
  assert.equal((await fetch(`${BASE}/server.js`)).status, 404);
  const lost = await fetch(`${BASE}/nowhere`, { headers: { accept: 'text/html' } });
  assert.equal(lost.status, 404);
  const lostPage = await lost.text(), notice = (html) => html.match(/<section id="notice"[\s\S]*?<\/section>/)?.[0];
  assert.match(lostPage, /새 방 만들기/);
  const home = await (await fetch(BASE)).text(), linked = [...home.matchAll(/(?:href|src)="(\/[^"]+\.(js|woff2|css|svg))"/g)];
  assert.ok(linked.length >= 6);
  for (const [, path, ext] of linked) {
    const res = await fetch(BASE + path);
    assert.equal(res.status, 200, path); assert.match(res.headers.get('content-type'), { js: /javascript/, woff2: /woff2/, css: /css/, svg: /svg/ }[ext], path);
  }
  for (const [path, type] of [['/fonts/fonts.css', 'text/css'], ['/fonts/pretendard-1.3.9/91.woff2', 'font/woff2'], ['/fonts/LICENSE.txt', 'text/plain']]) {
    const res = await fetch(BASE + path);
    assert.equal(res.status, 200, path); assert.ok(res.headers.get('content-type').startsWith(type), path);
  }
  assert.ok(notice(lostPage));
  assert.equal(notice(lostPage), notice(home));
}
console.log('모두 통과');
process.exit(0);

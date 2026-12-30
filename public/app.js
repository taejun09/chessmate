import { Chess } from '/vendor/chess.js';
import { svg, NAMES } from '/pieces.js';
import { applyStrike, strikeTargets } from '/rules.js';
import { createView } from '/view.js';
import { isMuted, setMuted, speak, hush } from '/sound.js';
import { LINES } from '/voice.js';

const $ = (id) => document.getElementById(id);
const other = (c) => (c === 'w' ? 'b' : 'w');
const KO = { w: '백', b: '흑' };
const roomId = location.pathname.match(/^\/r\/([0-9a-f]{8})$/)?.[1];
const store = (area, value) => {
  try {
    if (value === undefined) return area.getItem(`chess:${roomId}`);
    area.setItem(`chess:${roomId}`, value);
  } catch { return null; }
};

const wide = matchMedia('(min-width: 821px)');
let view;
document.body.className = roomId ? 'in-game' : 'at-home';
$(roomId ? 'game' : 'home').hidden = false;
try {
  view = createView($('stage'), { panel: () => (wide.matches ? (roomId ? 380 : 500) : 0), spinning: !roomId });
} catch (err) {
  console.error(err);
  $('glError').hidden = false;
}
if (roomId) { if (view) startGame(); } else startHome();

function startHome() {
  const demo = new Chess();
  for (const m of ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'O-O', 'Nf6', 'd3', 'd6', 'Bg5', 'h6']) demo.move(m);
  view?.set(demo);
  view?.spin(0.08);
  const form = $('setup');
  for (const i of form.querySelectorAll('[data-k]')) i.innerHTML = [...i.dataset.k].map((c) => svg(c, 'k')).join('');
  const sync = () => { $('colors').hidden = form.mode.value === 'local'; };
  form.addEventListener('change', sync);
  sync();
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = form.querySelector('button');
    btn.disabled = true;
    $('setupError').textContent = '';
    try {
      const res = await fetch('/api/rooms', {
        method: 'POST',
        body: JSON.stringify({ color: form.mode.value === 'local' ? 'w' : form.color.value, tc: form.tc.value, local: form.mode.value === 'local'}),
      });
      if (!res.ok) throw new Error(res.status);
      const { id, token } = await res.json();
      try { sessionStorage.setItem(`chess:${id}`, token); localStorage.setItem(`chess:${id}`, token); } catch {}
      location.href = `/r/${id}`;
    } catch (err) {
      $('setupError').textContent = err.message === '429' ? '방을 너무 자주 만들었어요. 1분 뒤에 다시 눌러 주세요.' : '방을 만들지 못했어요. 잠시 뒤에 다시 눌러 주세요.';
      btn.disabled = false;
    }
  });
}

function startGame() {
  let ws, state = null, chess = new Chess(), received = 0;
  let selected = null, flipped = false, drag = null, pending = false, retry = 500, gone = false;
  let shown = -1, history = [], over = null, cursor = null;
  const cells = new Map();

  function connect() {
    ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?room=${roomId}`);
    ws.onopen = () => {
      retry = 500;
      $('net').hidden = true;
      send({ t: 'join', room: roomId, token: store(sessionStorage), saved: store(localStorage) });
    };
    ws.onmessage = (e) => {
      const msg = JSON.parse(e.data);
      if (msg.t === 'missing') {
        gone = true;
        $('game').hidden = $('stage').hidden = true;
        document.body.className = '';
        $('missing').hidden = false;
      } else if (msg.t === 'joined') {
        if (msg.token) { store(sessionStorage, msg.token); store(localStorage, msg.token); }
      } else if (msg.t === 'state') receive(msg);
    };
    ws.onclose = () => {
      if (gone) return;
      $('net').hidden = false;
      setTimeout(connect, retry);
      retry = Math.min(retry * 2, 5000);
    };
  }
  const send = (msg) => { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); };

  function receive(next) {
    const flippedSide = !state || next.role !== state.role;
    const wasPending = pending;
    state = next;
    received = performance.now();
    pending = false;
    const n = state.moves.length;
    if (n !== history.length || wasPending || flippedSide) {
      chess = new Chess();
      history = state.moves;
      for (const m of history) replay(m);
      if (selected && !canPick(selected)) selected = null;
      if ($('promo').open) $('promo').close();
    }
    if (flippedSide) view.side(bottom(), shown < 0);
    if (n !== shown) {
      view.skip();
      const e = history[n - 1];
      if (n !== shown + 1 || !n || document.hidden) view.set(chess);
      else if (e.strike) announce(e);
      else view.move(e, chess);
      shown = n;
    }
    render();
  }
  const replay = (m) => (m.strike ? applyStrike(chess, m.strike.map((v) => v.sq)) : chess.move(m.san));
  const names = (e) => e.strike.map((v) => NAMES[v.type]).join(', ');
  let cornerTaps = [];
  function tapCorner() {
    const now = performance.now();
    cornerTaps = [...cornerTaps.filter((t) => now - t < 1200), now];
    if (cornerTaps.length < 3) return;
    cornerTaps = [];
    const why = state.result ? '이미 끝난 판이에요' : !state.ready ? '친구가 들어와야 출격해요' : !myTurn() ? '내 차례에 출격할 수 있어요'
      : chess.inCheck() ? '체크부터 막아야 해요' : !strikeTargets(chess).length ? '킹만 남아서 쏠 게 없어요' : '';
    if (why) return toast(why, 1600);
    if (ws.readyState !== 1) return;
    selected = null;
    pending = true;
    send({ t: 'strike' });
    render();
  }
  function toast(text, ms) {
    const el = $('toast');
    el.textContent = text;
    el.classList.add('on');
    clearTimeout(toast.t);
    toast.t = setTimeout(() => el.classList.remove('on'), ms);
  }

  function subtitle(key) {
    const el = $('sub');
    clearTimeout(subtitle.t);
    if (!key) { hush(); return el.classList.remove('on'); }
    const { who, text, sec } = LINES[key];
    speak(key);
    el.replaceChildren(Object.assign(document.createElement('b'), { textContent: who }), text);
    el.classList.add('on');
    subtitle.t = setTimeout(() => el.classList.remove('on'), sec * 1000 + 900);
  }
  function announce(e) {
    const curtain = (on) => { document.body.classList.toggle('cine', on); $('skip').hidden = !on; };
    drag = over = null;
    view.strike(e, {
      full: history.filter((m) => m.strike).length === 1,
      onStart: () => { $('toast').classList.remove('on'); curtain(true); },
      onSay: subtitle,
      onLaunch: () => toast('KF-21 출격!', 1300),
      onWait: () => toast('작전본부 연결 중…', 20000),
      onReturn: () => curtain(false),
      onEnd: () => { curtain(false); toast(`격추: ${names(e)}`, 2600); render(); },
    });
  }
  $('skip').onclick = () => { subtitle(); view.skip(); };
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && view.busy) { subtitle(); view.skip(); } });

  const bottom = () => (state.role === 'b') !== flipped ? 'b' : 'w';
  const myTurn = () => !view.busy && state?.ready && !state.result && !pending && (state.role === 'both' || state.role === chess.turn());
  const canPick = (sq) => myTurn() && chess.get(sq)?.color === chess.turn();
  let known = {};
  const targets = () => {
    if (!selected) return [];
    if (known.sq !== selected || known.at !== history || known.chess !== chess) known = { sq: selected, at: history, chess, list: chess.moves({ square: selected, verbose: true }) };
    return known.list;
  };

  async function tryMove(to, quick) {
    const options = targets().filter((m) => m.to === to);
    if (!options.length) return false;
    const from = selected;
    let promotion;
    if (options[0].promotion) {
      promotion = await askPromotion(chess.turn());
      if (!promotion || !myTurn()) { selected = null; render(); return true; }
    }
    if (ws.readyState !== 1) { selected = null; render(); return true; }
    const m = chess.move({ from, to, promotion });
    const entry = { color: m.color, san: m.san, from, to, captured: m.captured };
    history = [...history, entry];
    shown = history.length;
    view.move(entry, chess, quick);
    pending = true;
    selected = null;
    send({ t: 'move', from, to, promotion });
    render();
    return true;
  }

  function askPromotion(color) {
    const box = $('promo');
    box.innerHTML = [...'qrbn'].map((t) => `<button value="${t}" aria-label="${NAMES[t]}">${svg(color, t)}</button>`).join('');
    box.returnValue = '';
    box.showModal();
    return new Promise((done) => {
      box.onclick = (e) => { const b = e.target.closest('button'); if (b) { done(b.value); box.close(b.value); } };
      box.onclose = () => done('');
    });
  }

  const choose = (sq) => { selected = canPick(sq) ? sq : null; if (selected) view.boing(sq); render(); };
  const stage = $('stage');
  const targetAt = (e) => {
    const { piece, square } = view.pick(e.clientX, e.clientY);
    const hit = (sq) => sq && targets().some((m) => m.to === sq);
    if (piece && !(piece === selected && hit(square))) return piece;
    return square;
  };
  let tap = null;
  stage.addEventListener('pointerdown', (e) => {
    if (e.button || !e.isPrimary || !state || view.busy) return;
    cursor = null;
    const sq = targetAt(e);
    if (sq && canPick(sq)) {
      view.controls.enabled = false;
      const again = selected === sq;
      if (!again) choose(sq);
      drag = { sq, again, x: e.clientX, y: e.clientY, id: e.pointerId, moved: false };
      stage.setPointerCapture(e.pointerId);
    } else if (!view.busy) tap = { sq, x: e.clientX, y: e.clientY };
  }, { capture: true });
  stage.addEventListener('pointermove', (e) => {
    if (drag) {
      if (e.pointerId !== drag.id) return;
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 6) drag.moved = true;
      if (!drag.moved) return;
      const sq = view.drag.to(drag.sq, e.clientX, e.clientY);
      const next = targets().some((m) => m.to === sq) ? sq : null;
      if (next !== over) { over = next; renderMarks(); }
    } else if (e.pointerType === 'mouse' && !e.buttons && state) {
      const sq = targetAt(e);
      stage.style.cursor = sq && (canPick(sq) || targets().some((m) => m.to === sq)) ? 'pointer' : 'grab';
    }
  });
  const endDrag = async (e, cancelled) => {
    if (!drag) {
      const still = tap && !cancelled && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 8;
      if (still && state.role !== 'watch' && view.isCorner(e.clientX, e.clientY)) tapCorner();
      if (still && selected)
        if (!tap.sq || !(await tryMove(tap.sq))) choose(null);
      tap = null;
      return;
    }
    if (e.pointerId !== drag.id) return;
    const { sq, again, moved } = drag, to = over;
    drag = over = null;
    view.controls.enabled = true;
    if (!moved) { if (again) choose(null); return; }
    if (cancelled || !to || selected !== sq) { view.drag.cancel(sq); renderMarks(); return; }
    await tryMove(to, true);
    if (shown === state.moves.length && !pending) view.drag.cancel(sq);
  };
  stage.addEventListener('pointerup', (e) => endDrag(e, false));
  stage.addEventListener('pointercancel', (e) => endDrag(e, true));

  const keys = $('keys');
  keys.hidden = false;
  keys.addEventListener('click', async (e) => {
    const sq = e.target.dataset.sq;
    if (!sq) return;
    if (selected === sq) choose(null);
    else if (canPick(sq) || !(await tryMove(sq))) choose(sq);
  });
  keys.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -8, ArrowDown: 8 }[e.key];
    if (!step) return;
    e.preventDefault();
    const list = [...cells.values()], i = list.indexOf(e.target), j = i + step;
    if (j < 0 || j > 63 || (Math.abs(step) === 1 && i >> 3 !== j >> 3)) return;
    list[j].focus();
  });
  keys.addEventListener('focusin', (e) => {
    cursor = e.target.matches(':focus-visible') ? e.target.dataset.sq : null;
    for (const c of cells.values()) c.tabIndex = c === e.target ? 0 : -1;
    renderMarks();
  });
  keys.addEventListener('focusout', () => { cursor = null; renderMarks(); });

  let layout = null;
  function buildKeys() {
    const side = bottom();
    if (layout === side) return;
    layout = side;
    cells.clear();
    keys.textContent = '';
    const files = side === 'w' ? [...'abcdefgh'] : [...'hgfedcba'];
    const ranks = side === 'w' ? [8, 7, 6, 5, 4, 3, 2, 1] : [1, 2, 3, 4, 5, 6, 7, 8];
    for (const r of ranks) for (const f of files) {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.sq = f + r;
      b.tabIndex = -1;
      cells.set(f + r, b);
      keys.append(b);
    }
    keys.children[48].tabIndex = 0;
  }

  function renderMarks() {
    const last = history.at(-1);
    const king = chess.inCheck() && chess.board().flat().find((p) => p?.type === 'k' && p.color === chess.turn()).square;
    view.setMarks({
      last: last?.from ? [last.from, last.to] : [], check: king || null, sel: selected, over, cursor,
      hints: [...new Map(targets().map((m) => [m.to, { sq: m.to, cap: !!m.captured }])).values()],
    });
  }

  function render() {
    buildKeys();
    const hints = new Set(targets().map((m) => m.to));
    for (const [sq, cell] of cells) {
      const p = chess.get(sq);
      cell.setAttribute('aria-label', `${sq}${p ? ` ${KO[p.color]} ${NAMES[p.type]}` : ''}${sq === selected ? ' (선택함)' : ''}${hints.has(sq) ? ' (이동 가능)' : ''}`);
    }
    renderMarks();
    renderPlayer($('top'), other(bottom()));
    renderPlayer($('bottom'), bottom());
    renderSide();
    tick();
  }

  function renderPlayer(el, c) {
    const seated = state.ready || state.role === c;
    const name = state.role === 'both' || state.role === 'watch' ? KO[c]
      : state.role === c ? `나 (${KO[c]})` : `친구 (${KO[c]})`;
    const value = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
    const taken = history.filter((m) => m.color === c).flatMap((m) => (m.strike ? m.strike.map((v) => v.type) : m.captured ? [m.captured] : []))
      .sort((a, b) => value[a] - value[b]);
    const score = chess.board().flat().reduce((s, p) => s + (p ? (p.color === c ? 1 : -1) * value[p.type] : 0), 0);
    const turn = state.ready && !state.result && chess.turn() === c;
    const note = !seated ? '기다리는 중' : !state.online[c] ? '연결 끊김' : '';
    el.classList.toggle('turn', turn);
    el.innerHTML = `<span class="face ${c}">${svg(c, 'k')}</span>
      <div class="who"><b>${name}</b>${note ? `<span class="off">${note}</span>` : ''}
      <div class="taken">${taken.map((t) => svg(other(c), t)).join('')}${score > 0 ? `<span>+${score}</span>` : ''}</div></div>
      ${state.clock ? `<div class="clock" data-c="${c}"></div>` : ''}`;
  }

  const REASON = {
    checkmate: '체크메이트', resign: '기권', timeout: '시간 초과', stalemate: '스테일메이트', agreement: '합의',
    material: '기물 부족', repetition: '같은 모양 3번 반복', fifty: '50수 규칙',
  };
  function statusText() {
    const { result, role, ready } = state;
    const playing = role === 'w' || role === 'b';
    if (result) {
      const head = !result.winner ? '무승부예요' : !playing ? `${KO[result.winner]} 승리` : result.winner === role ? '이겼어요!' : '졌어요';
      let sub = REASON[result.reason];
      if (playing && state.rematch[role]) sub += ' · 친구가 다시 두기를 누르면 시작해요';
      else if (playing && state.rematch[other(role)]) sub += ' · 친구가 한 판 더 두고 싶어 해요';
      return [head, sub];
    }
    if (!ready) return ['친구를 기다리고 있어요', '친구가 들어오면 바로 시작해요.'];
    const t = chess.turn();
    const head = playing ? (role === t ? '내 차례예요' : '친구 차례예요') : `${KO[t]} 차례예요`;
    const sub = chess.inCheck() ? '체크!' : role === 'watch' ? '관전 중이에요' : state.drawOffer === role ? '무승부를 제안했어요' : '';
    return [head, sub];
  }

  function renderSide() {
    const [head, sub] = statusText();
    $('status').innerHTML = `${head}${sub ? `<small>${sub}</small>` : ''}`;
    document.title = `${head} · 체스메이트`;
    const playing = state.role !== 'watch';
    const live = state.ready && !state.result && playing;
    $('invite').hidden = state.ready;
    $('offer').hidden = !(live && state.drawOffer && state.drawOffer !== state.role);
    $('draw').hidden = $('resign').hidden = !live;
    $('draw').title = state.local ? '무승부로 끝내기' : '무승부 제안';
    $('draw').disabled = !!state.drawOffer;
    $('rematch').hidden = !(state.result && playing);
    $('rematch').disabled = !!state.rematch[state.role];
    const san = history.map((m) => (m.strike ? `<em>격추</em> ${m.strike.map((v) => v.sq).join(' ')}` : m.san));
    const list = $('moves');
    if (list.dataset.n !== san.join() || !list.firstChild) {
      list.dataset.n = san.join();
      let html = san.length ? '' : '<li class="none">첫 수를 두면 여기에 기록돼요</li>';
      for (let i = 0; i < san.length; i += 2)
        html += `<li><span>${i / 2 + 1}</span>${[i, i + 1].map((j) => `<span class="${j === san.length - 1 ? 'now' : ''}">${san[j] ?? ''}</span>`).join('')}</li>`;
      list.innerHTML = html;
      list.scrollTop = list.scrollHeight;
    }
  }

  function tick() {
    if (!state?.clock) return;
    const turn = state.moves.length % 2 ? 'b' : 'w';
    for (const el of document.querySelectorAll('.clock')) {
      const c = el.dataset.c;
      const on = state.running && c === turn;
      const ms = Math.max(0, state.clock[c] - (on ? Math.max(0, performance.now() - received - state.hold) : 0));
      const s = Math.ceil(ms / 1000);
      el.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
      el.className = `clock${on ? ' on' : ''}${on && s <= 20 ? ' low' : ''}`;
    }
  }
  setInterval(tick, 200);

  $('flip').onclick = () => { flipped = !flipped; view.side(bottom()); render(); };
  $('view').onclick = () => { $('view').lastElementChild.textContent = view.toggleTop() ? '비스듬히' : '위에서'; };
  const showMute = () => { const off = isMuted(); $('mute').lastElementChild.textContent = off ? '소리 켜기' : '소리 끄기'; $('mute').querySelector('use').setAttribute('href', off ? '#i-off' : '#i-on'); };
  $('mute').onclick = () => { setMuted(!isMuted()); showMute(); };
  showMute();
  $('draw').onclick = $('accept').onclick = () => send({ t: 'draw' });
  $('decline').onclick = () => send({ t: 'decline' });
  $('rematch').onclick = () => { send({ t: 'rematch' }); };
  $('resign').onclick = () => { $('confirm').returnValue = ''; $('confirm').showModal(); };
  $('confirm').onclose = () => { if ($('confirm').returnValue === 'yes') send({ t: 'resign' }); };

  const isLocalhost = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  $('link').value = location.href;
  $('link').onfocus = () => $('link').select();
  $('copy').onclick = async () => {
    try { await navigator.clipboard.writeText($('link').value); }
    catch { $('link').select(); document.execCommand('copy'); }
    $('copy').textContent = '복사됨';
    setTimeout(() => { $('copy').textContent = '복사'; }, 1500);
  };
  if (isLocalhost) fetch('/api/info').then((r) => r.json()).then(({ lan }) => {
    if (lan) $('link').value = lan + location.pathname;
    $('linkNote').textContent = lan ? '같은 와이파이에 있는 친구가 열 수 있어요.'
      : '지금은 이 컴퓨터에서만 열리는 주소예요. 다른 기기에서 두려면 서버를 npm run lan 으로 켜세요.';
    $('linkNote').hidden = false;
  }).catch(() => {});

  setInterval(() => send({ t: 'ping' }), 30000);
  connect();
}

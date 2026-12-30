const flip = (c) => (c === 'w' ? 'b' : 'w');

export function applyStrike(chess, squares) {
  const by = chess.turn();
  for (const sq of squares) chess.remove(sq);
  const f = chess.fen().split(' ');
  f[1] = flip(by);
  f[3] = '-';
  f[4] = '0';
  if (by === 'b') f[5] = String(Number(f[5]) + 1);
  chess.load(f.join(' '));
}

export const strikeTargets = (chess) =>
  chess.board().flat().filter((p) => p && p.color !== chess.turn() && p.type !== 'k');

export function pickStrike(chess, random = Math.random) {
  if (chess.inCheck()) return null;
  const me = chess.turn();
  const pool = strikeTargets(chess).map((p) => ({ sq: p.square, type: p.type }));
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  let fallback = null;
  for (let n = Math.min(pool.length, random() < 0.5 ? 2 : 3); n > 0; n--) {
    for (const set of combos(pool, n)) {
      const c = new chess.constructor(chess.fen());
      applyStrike(c, set.map((v) => v.sq));
      const king = c.board().flat().find((p) => p && p.type === 'k' && p.color === me).square;
      if (c.isAttacked(king, flip(me))) continue;
      if (!c.isStalemate()) return set;
      fallback ??= set;
    }
  }
  return fallback;
}

function* combos(list, n, start = 0) {
  if (!n) { yield []; return; }
  for (let i = start; i <= list.length - n; i++)
    for (const rest of combos(list, n - 1, i + 1)) yield [list[i], ...rest];
}

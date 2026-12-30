import * as THREE from 'three';
import { mergeGeometries, mergeVertices, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const V2 = (x, y) => new THREE.Vector2(x, y);
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

function bez(a, c, b, n = 18) {
  return new THREE.QuadraticBezierCurve(V2(...a), V2(...c), V2(...b)).getPoints(n).map((p) => [p.x, p.y]);
}
function lathe(points, r = 0.018) {
  const out = [];
  points.forEach((p, i) => {
    const a = points[i - 1], b = points[i + 1];
    if (!a || !b) { out.push(V2(...p)); return; }
    const P = V2(...p), A = V2(...a).sub(P), B = V2(...b).sub(P);
    const la = A.length(), lb = B.length();
    if (la < 1e-6 || lb < 1e-6) return;
    const turn = Math.PI - A.angleTo(B);
    if (Number.isNaN(turn) || turn < 0.35) { out.push(P); return; }
    const k = Math.min(r, la * 0.45, lb * 0.45);
    out.push(...new THREE.QuadraticBezierCurve(P.clone().addScaledVector(A, k / la), P, P.clone().addScaledVector(B, k / lb)).getPoints(4));
  });
  return new THREE.LatheGeometry(out.map((p) => V2(Math.max(0, p.x), p.y)), 56);
}
const foot = (R) => [[0, 0], [R, 0], [R, 0.09], [R * 0.93, 0.13], [R * 0.8, 0.15], [R * 0.82, 0.2], [R * 0.68, 0.24]];
const ball = (r, x, y, z = 0) => new THREE.SphereGeometry(r, 24, 16).translate(x, y, z);
const block = (w, h, d, x, y, z, r = 0.015) => new RoundedBoxGeometry(w, h, d, 3, r).translate(x, y, z);

function merge(list, fresh = false) {
  const tinted = list.every((g) => g.attributes.color);
  return mergeGeometries(list.map((g) => {
    const n = g.index && !fresh ? g.clone() : g;
    if (!n.index) n.setIndex(new THREE.BufferAttribute(Uint32Array.from({ length: n.attributes.position.count }, (_, i) => i), 1));
    for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k) && !(tinted && k === 'color')) n.deleteAttribute(k);
    return n;
  }));
}

function solid(list) {
  return mergeGeometries(list.map((g) => {
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    return g.index ? g : mergeVertices(g, 1e-5);
  }));
}

function knight() {
  const s = new THREE.Shape();
  s.moveTo(-0.24, 0.22);
  s.lineTo(0.24, 0.22);
  s.bezierCurveTo(0.27, 0.42, 0.12, 0.52, 0.09, 0.69);
  s.bezierCurveTo(0.14, 0.72, 0.19, 0.67, 0.25, 0.63);
  s.bezierCurveTo(0.31, 0.6, 0.38, 0.64, 0.385, 0.71);
  s.bezierCurveTo(0.39, 0.79, 0.33, 0.86, 0.28, 0.93);
  s.bezierCurveTo(0.23, 1.02, 0.18, 1.08, 0.12, 1.12);
  s.lineTo(0.1, 1.27);
  s.bezierCurveTo(0.05, 1.22, 0.02, 1.18, -0.02, 1.15);
  s.bezierCurveTo(-0.2, 1.07, -0.33, 0.86, -0.31, 0.6);
  s.bezierCurveTo(-0.3, 0.46, -0.27, 0.34, -0.24, 0.22);
  let g = new THREE.ExtrudeGeometry(s, { depth: 0.14, bevelEnabled: true, bevelThickness: 0.085, bevelSize: 0.06, bevelOffset: -0.045, bevelSegments: 7, curveSegments: 18 });
  g.translate(0, 0, -0.07);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i);
    const nose = THREE.MathUtils.smoothstep(x, 0.08, 0.38) * THREE.MathUtils.smoothstep(y, 0.5, 0.65);
    const ear = THREE.MathUtils.smoothstep(y, 1.05, 1.25);
    const low = 1 - THREE.MathUtils.smoothstep(y, 0.25, 0.7);
    p.setZ(i, p.getZ(i) * (1 - 0.35 * nose - 0.45 * ear + 0.5 * low));
  }
  g.deleteAttribute('normal');
  g = toCreasedNormals(g, 0.7);
  const parts = [lathe([...foot(0.36), [0.28, 0.27], [0, 0.29]]), g];
  const back = new THREE.CubicBezierCurve(V2(-0.02, 1.15), V2(-0.2, 1.07), V2(-0.33, 0.86), V2(-0.31, 0.55));
  for (let i = 0; i <= 8; i++) {
    const q = back.getPoint(i / 8);
    parts.push(new THREE.SphereGeometry(0.062, 16, 12).scale(1.05, 0.72, 0.95).rotateZ(0.5 + i * 0.08).translate(q.x, q.y, 0));
  }
  for (const z of [-1, 1]) {
    parts.push(ball(0.03, 0.14, 0.95, z * 0.135), ball(0.02, 0.335, 0.73, z * 0.1));
  }
  return solid(parts).rotateY(Math.PI / 2);
}

function rook() {
  const parts = [lathe([...foot(0.36), ...bez([0.245, 0.26], [0.2, 0.42], [0.21, 0.68]), [0.29, 0.71], [0.29, 0.77], [0.265, 0.79], [0.295, 0.98], [0.2, 0.98], [0.2, 0.9], [0, 0.9]])];
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3, w = 0.36, s = new THREE.Shape();
    s.absarc(0, 0, 0.29, a - w, a + w, false);
    s.absarc(0, 0, 0.205, a + w, a - w, true);
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.012, bevelSegments: 3, curveSegments: 10 });
    parts.push(g.rotateX(-Math.PI / 2).translate(0, 0.97, 0));
  }
  return solid(parts);
}

function pieceGeometries() {
  const pawn = solid([
    lathe([...foot(0.31), ...bez([0.2, 0.26], [0.1, 0.34], [0.1, 0.52]), [0.18, 0.54], [0.18, 0.575], [0.09, 0.61], [0, 0.62]]),
    ball(0.165, 0, 0.73),
  ]);
  const bishop = solid([
    lathe([...foot(0.35), ...bez([0.23, 0.26], [0.12, 0.4], [0.11, 0.76]), [0.2, 0.78], [0.2, 0.815], [0.13, 0.84], [0.155, 0.87], [0.12, 0.89],
      ...bez([0.13, 0.9], [0.27, 1.02], [0.035, 1.27]), [0, 1.27]]),
    ball(0.05, 0, 1.3),
  ]);
  const queen = [lathe([...foot(0.385), ...bez([0.255, 0.26], [0.13, 0.42], [0.13, 0.95]), [0.235, 0.97], [0.235, 1.01], [0.155, 1.04], [0.18, 1.07], [0.14, 1.1],
    ...bez([0.145, 1.11], [0.17, 1.26], [0.265, 1.4]), [0.225, 1.41], [0.19, 1.37], ...bez([0.18, 1.38], [0.12, 1.47], [0, 1.48])]), ball(0.062, 0, 1.52)];
  for (let i = 0; i < 9; i++) queen.push(ball(0.042, Math.sin(i * 0.698) * 0.247, 1.42, Math.cos(i * 0.698) * 0.247));
  const king = solid([
    lathe([...foot(0.4), ...bez([0.27, 0.26], [0.14, 0.44], [0.145, 1.04]), [0.25, 1.06], [0.25, 1.1], [0.17, 1.13], [0.195, 1.16], [0.15, 1.19],
      ...bez([0.155, 1.2], [0.18, 1.35], [0.25, 1.49]), [0.225, 1.53], ...bez([0.2, 1.54], [0.12, 1.6], [0, 1.61])]),
    block(0.07, 0.27, 0.06, 0, 1.73, 0), block(0.2, 0.07, 0.06, 0, 1.755, 0),
  ]);
  return { p: pawn, r: rook(), n: knight(), b: bishop, q: solid(queen), k: king };
}

export function createPieceFactory() {
  const geo = pieceGeometries();
  const mat = {
    w: new THREE.MeshPhysicalMaterial({ color: 0xd9bd8c, roughness: 0.42, clearcoat: 0.55, clearcoatRoughness: 0.25, envMapIntensity: 0.6 }),
    b: new THREE.MeshPhysicalMaterial({ color: 0x2b2024, roughness: 0.3, clearcoat: 0.9, clearcoatRoughness: 0.15, envMapIntensity: 1.35 }),
  };
  return (color, type) => {
    const m = new THREE.Mesh(geo[type], mat[color]);
    m.castShadow = m.receiveShadow = true;
    m.rotation.y = (color === 'w' ? 0 : Math.PI) - (type === 'n' ? 0.6 : 0);
    m.userData = { color, type };
    return m;
  };
}

function wood(ctx, x, y, w, h, [hh, s, l], vertical, seed) {
  const rnd = mulberry(seed);
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  ctx.fillStyle = `hsl(${hh + rnd() * 4 - 2} ${s}% ${l + rnd() * 5 - 2.5}%)`;
  ctx.fillRect(x, y, w, h);
  if (vertical) { ctx.translate(x + w / 2, y + h / 2); ctx.rotate(Math.PI / 2); ctx.translate(-x - w / 2, -y - h / 2); }
  const L = Math.max(w, h), cx = x + w / 2, cy = y + h / 2, phase = rnd() * 9;
  for (let i = 0; i < L / 3; i++) {
    const yy = cy - L / 2 + rnd() * L, amp = 2 + rnd() * 6;
    ctx.strokeStyle = `hsl(${hh - 4} ${s + 8}% ${rnd() < 0.7 ? l - 14 : l + 10}% / ${0.06 + rnd() * 0.16})`;
    ctx.lineWidth = 0.6 + rnd() * 2.2;
    ctx.beginPath();
    for (let t = 0; t <= 12; t++) ctx.lineTo(cx - L / 2 + (L * t) / 12, yy + Math.sin(phase + t * 0.45 + yy * 0.012) * amp);
    ctx.stroke();
  }
  ctx.restore();
}
function mulberry(a) {
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export function createBoard(anisotropy) {
  const S = 2048, SIZE = 9.2, u = S / SIZE, m = 0.6 * u;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const ctx = cv.getContext('2d');
  wood(ctx, 0, 0, S, S, [18, 42, 17], false, 3);
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++)
    wood(ctx, m + f * u, m + r * u, u + 0.5, u + 0.5, (r + f) % 2 ? [21, 46, 32] : [34, 48, 62], (r * 3 + f) % 2 === 0, r * 8 + f + 11);
  ctx.strokeStyle = '#d9ae62'; ctx.lineWidth = 5;
  ctx.strokeRect(m - 5, m - 5, 8 * u + 10, 8 * u + 10);
  ctx.lineWidth = 2; ctx.strokeRect(16, 16, S - 32, S - 32);
  ctx.fillStyle = '#e2bd78'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `600 ${u * 0.25}px Georgia, serif`;
  const put = (t, x, y, a) => { ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.fillText(t, 0, 0); ctx.restore(); };
  for (let i = 0; i < 8; i++) {
    const c = m + (i + 0.5) * u, near = S - m * 0.48, far = m * 0.48;
    put('abcdefgh'[i], c, near, 0); put('abcdefgh'[i], c, far, Math.PI);
    put(8 - i, far, c, 0); put(8 - i, near, c, Math.PI);
  }
  const map = new THREE.CanvasTexture(cv);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = anisotropy;
  const group = new THREE.Group();
  const top = new THREE.Mesh(new THREE.PlaneGeometry(SIZE, SIZE).rotateX(-Math.PI / 2),
    new THREE.MeshPhysicalMaterial({ map, roughness: 0.42, clearcoat: 0.45, clearcoatRoughness: 0.28, envMapIntensity: 0.6 }));
  top.receiveShadow = true;
  const body = new THREE.Mesh(new RoundedBoxGeometry(SIZE + 0.16, 0.62, SIZE + 0.16, 5, 0.09).translate(0, -0.315, 0),
    new THREE.MeshPhysicalMaterial({ color: 0x3a1f14, roughness: 0.4, clearcoat: 0.6 }));
  const trim = new THREE.Mesh(new RoundedBoxGeometry(SIZE + 0.22, 0.06, SIZE + 0.22, 3, 0.02).translate(0, -0.33, 0),
    new THREE.MeshStandardMaterial({ color: 0xd8a650, metalness: 1, roughness: 0.28 }));
  group.add(top, body, trim);
  return group;
}

const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const cache = new Map();
const std = (color, roughness, metalness = 0, more) => {
  const make = () => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...more });
  if (more) return make();
  const key = [color, roughness, metalness].join();
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key);
};
function punch(geo, fn) {
  const g = geo.index ? geo.toNonIndexed() : geo, P = g.attributes.position, keep = [];
  for (let i = 0; i < P.count; i += 3) {
    const c = [0, 1, 2].map((k) => (P.getComponent(i, k) + P.getComponent(i + 1, k) + P.getComponent(i + 2, k)) / 3);
    if (!fn(...c)) keep.push(i, i + 1, i + 2);
  }
  const out = new THREE.BufferGeometry();
  for (const [n, a] of Object.entries(g.attributes)) {
    const arr = new Float32Array(keep.length * a.itemSize);
    keep.forEach((src, d) => { for (let k = 0; k < a.itemSize; k++) arr[d * a.itemSize + k] = a.getComponent(src, k); });
    out.setAttribute(n, new THREE.BufferAttribute(arr, a.itemSize));
  }
  return out;
}
const tube = (pts, radius, closed = false, n = 40) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((q) => new THREE.Vector3(...q)), closed), n, radius, 12, closed);

function loft(secs, { rake = 0, close = true, seg = 56, sub = 8 } = {}) {
  const S = secs.map((q) => ({ x: 0, y: 0, n: 2, ...q })), N = S.length - 1;
  const at = (v) => {
    const i = Math.min(N - 1, Math.floor(v)), f = v - i, out = {};
    for (const k of ['z', 'x', 'y', 'w', 't', 'b', 'n']) {
      const [a, b, c, d] = [S[Math.max(0, i - 1)][k], S[i][k], S[i + 1][k], S[Math.min(N, i + 2)][k]];
      out[k] = 0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f ** 3);
    }
    return out;
  };
  const point = (v, a, off = 0) => {
    const q = at(v), c = Math.cos(a), s = Math.sin(a), p = 2 / Math.max(1.6, q.n);
    const dx = (Math.max(0, q.w) + off) * Math.sign(c) * Math.abs(c) ** p, dy = (Math.max(0, s > 0 ? q.t : q.b) + off) * Math.sign(s) * Math.abs(s) ** p;
    return [q.x + dx, q.y + dy, q.z - rake * dy * Math.max(0, 1 - v)];
  };
  const rings = N * sub, P = [], U = [], I = [];
  for (let r = 0; r <= rings; r++) for (let j = 0; j <= seg; j++) {
    const p = point((r / rings) * N, (j / seg) * Math.PI * 2);
    P.push(...p); U.push(j / seg, p[2] * 0.55);
    if (r < rings && j < seg) { const a = r * (seg + 1) + j, b = a + seg + 1; I.push(a, a + 1, b, b, a + 1, b + 1); }
  }
  if (close) {
    const q = S[N], c = P.length / 3; P.push(q.x, q.y, q.z); U.push(0.5, 0.5);
    for (let j = 0; j < seg; j++) I.push(c, rings * (seg + 1) + j + 1, rings * (seg + 1) + j);
  }
  const g = grid(P, U, I);
  g.userData.point = point;
  g.userData.top = (x, z) => {
    let lo = 0, hi = N;
    for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (at(m).z < z) lo = m; else hi = m; }
    const q = at(lo);
    return q.y + q.t * Math.max(0, 1 - Math.abs(x / q.w) ** q.n) ** (1 / q.n);
  };
  return g;
}
function grid(P, U, I) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  g.setIndex(I);
  g.computeVertexNormals();
  return g;
}
function wrap(point, v0, v1, a0, a1) {
  const n = 14, P = [], U = [], I = [];
  for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) {
    P.push(...point(v0 + ((v1 - v0) * i) / n, a0 + ((a1 - a0) * j) / n, 0.003)); U.push(i / n, j / n);
    if (i < n && j < n) { const a = i * (n + 1) + j, b = a + n + 1; I.push(a, b, a + 1, b, b + 1, a + 1); }
  }
  return grid(P, U, I);
}
function wing(secs, s = 1) {
  const n = 16, P = [], U = [], I = [], row = 2 * n + 1;
  for (const q of secs) for (let i = 0; i < row; i++) {
    const c = (1 + Math.cos((i / (2 * n)) * Math.PI * 2)) / 2, up = i <= n ? 1 : -1;
    const y = up * 5 * q.th * (0.2969 * Math.sqrt(c) - 0.126 * c - 0.3516 * c * c + 0.2843 * c ** 3 - 0.1036 * c ** 4), z = q.le + c * q.ch;
    P.push(q.x * s, (q.y ?? 0) + y, z); U.push(q.x * 0.55 + (s > 0 ? 0.1 : 0.63), z * 0.55);
  }
  for (let r = 0; r < secs.length - 1; r++) for (let i = 0; i < row - 1; i++) { const a = r * row + i, b = a + row; I.push(a, b, a + 1, b, b + 1, a + 1); }
  const L = (secs.length - 1) * row;
  for (let i = 0; i < n; i++) I.push(L + i, L + i + 1, L + 2 * n - i, L + i + 1, L + 2 * n - i - 1, L + 2 * n - i);
  return grid(P, U, I);
}

function slab(points, t) {
  const s = new THREE.Shape(points.map(([x, z]) => V2(x, z)));
  return new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false }).rotateX(Math.PI / 2);
}

function skin(base, blotch, seed) {
  const S = 1024, rnd = mulberry(seed), col = canvas(S, S), bmp = canvas(S, S), c = col.getContext('2d'), b = bmp.getContext('2d');
  c.fillStyle = base; c.fillRect(0, 0, S, S);
  b.fillStyle = '#808080'; b.fillRect(0, 0, S, S);
  for (let i = 0; i < 5; i++) {
    const x = rnd() * S, y = rnd() * S, r = 150 + rnd() * 170, ph = rnd() * 6;
    c.fillStyle = blotch; c.shadowColor = blotch; c.shadowBlur = 34;
    for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) {
      c.beginPath();
      for (let a = 0; a < 6.3; a += 0.15) c.lineTo(x + dx + Math.cos(a) * r * (1 + 0.22 * Math.sin(a * 2 + ph)), y + dy + Math.sin(a) * r * 0.6 * (1 + 0.2 * Math.cos(a * 3 + ph)));
      c.fill();
    }
  }
  c.shadowBlur = 0;
  for (let i = 0; i < 420; i++) { c.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,.03)' : 'rgba(0,0,0,.035)'; c.fillRect(rnd() * S, rnd() * S, 2 + rnd() * 9, 8 + rnd() * 90); }
  const line = (pts) => {
    for (const [g, st, w] of [[c, 'rgba(24,30,36,.5)', 1.8], [b, '#303030', 3]]) { g.strokeStyle = st; g.lineWidth = w; g.beginPath(); pts.forEach((p) => g.lineTo(...p)); g.stroke(); }
    for (let k = 1; k < pts.length; k++) {
      const [x0, y0] = pts[k - 1], [x1, y1] = pts[k], n = Math.floor(Math.hypot(x1 - x0, y1 - y0) / 13);
      for (let q = 1; q < n; q++) { c.fillStyle = 'rgba(24,30,36,.3)'; c.fillRect(x0 + ((x1 - x0) * q) / n + 5, y0 + ((y1 - y0) * q) / n + 5, 1.6, 1.6); }
    }
  };
  for (const y of [70, 395, 520, 860]) line([[0, y], [S * 0.3, y], [S * 0.34, y + 26], [S * 0.62, y + 26], [S * 0.66, y], [S, y]]);
  for (const [x, y0, y1] of [[190, 70, 395], [610, 96, 421], [420, 546, 886], [840, 520, 860], [90, 860, 1024]]) line([[x, y0], [x, y1]]);
  for (let i = 0; i < 7; i++) {
    const x = 60 + rnd() * 860, y = 40 + rnd() * 900, w = 46 + rnd() * 50, h = 30 + rnd() * 26;
    line([[x, y], [x + w / 2, y - 9], [x + w, y], [x + w, y + h], [x + w / 2, y + h + 9], [x, y + h], [x, y]]);
  }
  const tex = (cv, srgb) => { const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 16; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  return { map: tex(col, true), bumpMap: tex(bmp, false), bumpScale: 0.9 };
}

const RED = '#cd2e3a', BLUE = '#0047a0';
function taegeuk(g, r) {
  const arc = (x, y, q, a, b, f) => { g.fillStyle = f; g.beginPath(); g.arc(x, y, q, a, b); g.fill(); };
  arc(0, 0, r, Math.PI, 0, RED); arc(0, 0, r, 0, Math.PI, BLUE);
  arc(-r / 2, 0, r / 2, 0, 7, RED); arc(r / 2, 0, r / 2, 0, 7, BLUE);
}
function sticker(w, h, draw) {
  const cv = canvas(w, h), g = cv.getContext('2d');
  draw(g, w, h);
  const map = new THREE.CanvasTexture(cv);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 16;
  return new THREE.MeshStandardMaterial({ map, transparent: true, roughness: 0.5, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
}
const flagArt = (g, w, h) => {
  g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
  g.translate(w / 2, h / 2);
  const d = h / 2, tilt = Math.atan2(2, 3);
  g.save(); g.rotate(tilt); taegeuk(g, d / 2); g.restore();
  g.fillStyle = '#111';
  for (const [sx, sy, bars] of [[-1, -1, [1, 1, 1]], [1, -1, [0, 1, 0]], [-1, 1, [1, 0, 1]], [1, 1, [0, 0, 0]]]) {
    g.save();
    g.rotate(Math.atan2(sy * 2, sx * 3) + Math.PI / 2);
    bars.forEach((solid, i) => {
      const y = -d * (0.75 + (2 - i) * 0.125) - d / 12, L = d / 2;
      if (solid) g.fillRect(-L / 2, y, L, d / 12);
      else { g.fillRect(-L / 2, y, L / 2 - d / 48, d / 12); g.fillRect(d / 48, y, L / 2 - d / 48, d / 12); }
    });
    g.restore();
  }
};
const roundelArt = (g, w, h) => {
  g.translate(w / 2, h / 2);
  const r = h * 0.36;
  for (const s of [-1, 1]) {
    g.fillStyle = BLUE; g.fillRect(s > 0 ? r : -w * 0.48, -h * 0.17, w * 0.48 - r, h * 0.34);
    g.fillStyle = '#fff'; g.fillRect(s > 0 ? r : -w * 0.465, -h * 0.13, w * 0.465 - r, h * 0.26);
    g.fillStyle = RED; g.fillRect(s > 0 ? r : -w * 0.465, -h * 0.04, w * 0.465 - r, h * 0.08);
  }
  for (const [q, f] of [[r * 1.3, BLUE], [r * 1.18, '#fff']]) { g.fillStyle = f; g.beginPath(); g.arc(0, 0, q, 0, 7); g.fill(); }
  taegeuk(g, r);
};

export function createMissile() {
  const g = new THREE.Group();
  const body = std(0xdfe3e6, 0.38, 0.25), fin = std(0x8f989f, 0.45, 0.4), seeker = new THREE.MeshPhysicalMaterial({ color: 0x1a1210, roughness: 0.05, clearcoat: 1, metalness: 0.4 });
  const add = (geo, m) => { const o = new THREE.Mesh(geo, m); o.castShadow = true; g.add(o); return o; };
  const R = 0.042, V = [[0, 0.33], [R * 0.8, 0.33], [R, 0.3], [R, -0.2], [R * 0.92, -0.25], [R * 0.72, -0.3]];
  add(new THREE.LatheGeometry(V.map(([r, z]) => V2(r, z)), 28).rotateX(Math.PI / 2), body);
  add(new THREE.SphereGeometry(R * 0.72, 24, 14).scale(1, 1, 1.35).translate(0, 0, -0.3), seeker);
  for (const [z, c, l] of [[-0.17, 0xe3b21c, 0.018], [0.06, 0x7a4a22, 0.018], [-0.235, 0xc8372b, 0.012]]) add(new THREE.CylinderGeometry(R + 0.0012, R + 0.0012, l, 28, 1, true).rotateX(Math.PI / 2).translate(0, 0, z), std(c, 0.5));
  add(new THREE.CylinderGeometry(R * 0.6, R * 0.75, 0.03, 20, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.34), std(0x2a2a2a, 0.4, 0.9, { side: THREE.DoubleSide }));
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    add(wing([{ x: R * 0.8, le: -0.06, ch: 0.16, th: 0.01 }, { x: 0.1, le: 0.05, ch: 0.05, th: 0.006 }]).rotateZ(a), fin);
    add(wing([{ x: R * 0.8, le: 0.19, ch: 0.13, th: 0.01 }, { x: 0.125, le: 0.27, ch: 0.06, th: 0.006 }]).rotateZ(a), fin);
  }
  return g;
}

function bake(root, keep) {
  root.updateMatrixWorld(true);
  const by = new Map(), gone = [];
  root.traverse((o) => {
    if (!o.isMesh) return;
    for (let p = o; p; p = p.parent) if (keep.includes(p)) return;
    if (!by.has(o.material)) by.set(o.material, []);
    by.get(o.material).push(o.geometry.clone().applyMatrix4(o.matrixWorld));
    gone.push(o);
  });
  const out = new THREE.Group();
  for (const [m, list] of by) {
    const o = new THREE.Mesh(merge(list, true), m);
    o.castShadow = !m.transparent; o.receiveShadow = !m.transparent;
    if (m.userData.glass) o.renderOrder = 3;
    out.add(o);
  }
  for (const k of keep) out.add(k);
  return out;
}

const lerp = THREE.MathUtils.lerp, sstep = THREE.MathUtils.smoothstep;
const hash = (n) => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v); };
const wave = (x) => { const i = Math.floor(x), f = x - i; return lerp(hash(i), hash(i + 1), f * f * (3 - 2 * f)); };

function weave(k = 7) {
  const cv = canvas(128, 128), g = cv.getContext('2d'), rnd = mulberry(4);
  g.fillStyle = '#808080'; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 128; i += 3) { g.fillStyle = `rgba(${rnd() < 0.5 ? '0,0,0' : '255,255,255'},.22)`; g.fillRect(i, 0, 1.5, 128); g.fillRect(0, i, 128, 1.5); }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(k, k);
  return t;
}
const fabric = (color) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.92, bumpMap: weave(), bumpScale: 0.5, sheen: 0.3, sheenRoughness: 0.6, sheenColor: new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.3) });
function camo() {
  const N = 128, cv = canvas(512, 512), g = cv.getContext('2d'), rnd = mulberry(21);
  const layer = (cell) => {
    const n = N / cell, v = Array.from({ length: n * n }, rnd), s = (t) => t * t * (3 - 2 * t);
    return (x, y) => { const a = x / cell, b = y / cell, i = Math.floor(a), j = Math.floor(b), q = (p, r) => v[(p % n) + (r % n) * n]; return lerp(lerp(q(i, j), q(i + 1, j), s(a - i)), lerp(q(i, j + 1), q(i + 1, j + 1), s(a - i)), s(b - j)); };
  };
  const big = [layer(8), layer(16), layer(8)], mid = [layer(4), layer(4), layer(4)];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const f = big.map((b, i) => b(x, y >> 1 << 1) * 0.62 + mid[i](x, y) * 0.3 + rnd() * 0.12);
    g.fillStyle = f[0] > 0.61 ? '#423c32' : f[1] > 0.55 ? '#5c604f' : f[2] > 0.57 ? '#94897a' : '#756e5e';
    g.fillRect(x * 4, y * 4, 4, 4);
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.95, bumpMap: weave(9), bumpScale: 0.4 });
  m.userData.tile = 0.125;
  return m;
}
function boxUV(geo, tile) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone(), p = g.attributes.position, uv = new Float32Array(p.count * 2);
  const a = V3(), b = V3(), c = V3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    const n = b.clone().sub(a).cross(c.clone().sub(a)), x = Math.abs(n.x), y = Math.abs(n.y), z = Math.abs(n.z);
    [a, b, c].forEach((q, k) => { uv[(i + k) * 2] = (x > y && x > z ? q.z + 0.03 : q.x) / tile; uv[(i + k) * 2 + 1] = (y > x && y > z ? q.z : q.y) / tile; });
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}
const label = (text, color, back, w = 512, h = 128, font = 84) => sticker(w, h, (g) => {
  if (back) { g.fillStyle = back; g.beginPath(); g.roundRect(3, 3, w - 6, h - 6, 14); g.fill(); g.strokeStyle = color; g.globalAlpha = 0.55; g.lineWidth = 5; g.stroke(); g.globalAlpha = 1; }
  g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `800 ${font}px "Apple SD Gothic Neo","Malgun Gothic",sans-serif`; g.fillText(text, w / 2, h / 2 + 5, w - 40);
});
const falcon = (g, w, h) => {
  g.translate(w / 2, h / 2);
  for (const [r, c] of [[w * 0.48, '#c9a23a'], [w * 0.45, '#14284f'], [w * 0.31, '#7fb2e0']]) { g.fillStyle = c; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); }
  g.fillStyle = '#fff'; g.font = `800 ${w * 0.1}px "Apple SD Gothic Neo",sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  [...'보라매비행대'].forEach((c, i) => { g.save(); g.rotate((i - 2.5) * 0.4); g.fillText(c, 0, -w * 0.38); g.restore(); });
  g.fillStyle = '#1b1b1b'; g.beginPath(); g.moveTo(0, -w * 0.13);
  for (const s of [1, -1]) { if (s < 0) g.moveTo(0, -w * 0.13); g.quadraticCurveTo(s * w * 0.12, -w * 0.12, s * w * 0.28, -w * 0.2); g.quadraticCurveTo(s * w * 0.2, w * 0.02, s * w * 0.05, w * 0.06); g.lineTo(s * w * 0.07, w * 0.2); g.lineTo(0, w * 0.15); }
  g.fill();
};
const wings = (name) => (g, w, h) => {
  g.fillStyle = '#1d3f8f'; g.beginPath(); g.roundRect(4, 4, w - 8, h - 8, 18); g.fill();
  g.strokeStyle = '#dfe6f2'; g.lineWidth = 6; g.stroke();
  g.fillStyle = '#e9edf5';
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { g.beginPath(); g.ellipse(w / 2 + s * (62 + i * 14), h * 0.3 + i * 7, 62 - i * 13, 6, s * 0.05, 0, 7); g.fill(); }
  g.beginPath(); g.arc(w / 2, h * 0.33, 24, 0, 7); g.fill();
  g.font = `800 ${h * 0.34}px "Apple SD Gothic Neo",sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(name, w / 2, h * 0.73);
};

let camo$;
const camoTex = () => (camo$ ??= camo());
let P$;
const people = () => (P$ ??= {
  face: new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.58, sheen: 0.12, sheenColor: new THREE.Color(0xff9a78), sheenRoughness: 0.5, clearcoat: 0.08, clearcoatRoughness: 0.55 }),
  nail: new THREE.MeshPhysicalMaterial({ color: 0xd39a84, roughness: 0.45, clearcoat: 0.25, clearcoatRoughness: 0.35 }),
  skin: new THREE.MeshPhysicalMaterial({ color: SKIN, roughness: 0.58, sheen: 0.12, sheenColor: new THREE.Color(0xff9a78), sheenRoughness: 0.5 }),
  fair: new THREE.MeshPhysicalMaterial({ color: 0xdcab87, roughness: 0.58, sheen: 0.12, sheenColor: new THREE.Color(0xff9a78), sheenRoughness: 0.5 }),
  hair: new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.62, sheen: 0.12, sheenColor: new THREE.Color(0x4a4038), sheenRoughness: 0.4 }), lash: std(0x14100e, 0.7),
  locks: new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.5, sheen: 0.2, sheenColor: new THREE.Color(0x6a5040), sheenRoughness: 0.4, side: THREE.DoubleSide }),
  eye: new THREE.MeshPhysicalMaterial({ color: 0xeae6e0, roughness: 0.15, clearcoat: 1 }), iris: new THREE.MeshPhysicalMaterial({ color: 0x33190c, roughness: 0.6, specularIntensity: 0.25 }), pupil: new THREE.MeshPhysicalMaterial({ color: 0x040303, roughness: 0.6, specularIntensity: 0.2 }), glint: new THREE.MeshBasicMaterial({ color: 0xffffff }),
  rubber: std(0x17191b, 0.7), steel: std(0x9aa3a8, 0.3, 0.9), black: std(0x0c0d0e, 0.45, 0.1), liner: std(0x26292b, 0.95),
  shell: new THREE.MeshPhysicalMaterial({ color: 0xc3c9cc, roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.15, side: THREE.DoubleSide }),
  visor: new THREE.MeshPhysicalMaterial({ color: 0x20140a, roughness: 0.03, metalness: 0.85, clearcoat: 1, envMapIntensity: 2.2, side: THREE.DoubleSide }),
  camo: camoTex(), sage: fabric(0x59634f), dark: fabric(0x353c30), web: fabric(0x7b8370), glove: fabric(0x565e4b), tee: fabric(0x2c2f28),
  scarf: new THREE.MeshPhysicalMaterial({ color: 0xc4161f, roughness: 0.5, sheen: 1, sheenColor: new THREE.Color(0xff8080), sheenRoughness: 0.35 }),
  flag: sticker(384, 256, flagArt), roundel: sticker(512, 256, roundelArt), falcon: sticker(256, 256, falcon), force: label('대한민국 공군', '#2f55b8', '#6d7360'),
});
const SKIN = 0xcd9670;

function skull(th, ph) {
  const sx = Math.sin(ph) * Math.sin(th), sy = Math.cos(ph), sz = Math.sin(ph) * Math.cos(th);
  const low = sstep(-sy, 0.02, 0.98), front = Math.max(0, sz);
  const x = Math.sign(sx) * Math.abs(sx) ** 0.93 * (0.0408 - 0.0118 * low ** 1.7), y = sy * (sy > 0 ? 0.057 : 0.0545);
  const z = sz > 0 ? sz ** 0.86 * (0.0445 - 0.001 * low) : sz * (0.0515 - 0.012 * low);
  return [x, y, z, sstep(front, 0.12, 0.55)];
}
const bump = (x, y, cx, cy, rx, ry) => Math.exp(-(((Math.abs(x) - cx) / rx) ** 2) - ((y - cy) / ry) ** 2);
function sculpt(x, y, smile) {
  const win = (lo, hi, s) => sstep(y, lo - s, lo + s) * (1 - sstep(y, hi - s, hi + s));
  const down = sstep(-y, -0.012, 0.012), nose = lerp(0.0014, 0.0082, down) * Math.exp(-((x / lerp(0.0034, 0.0046, down)) ** 2)) * win(-0.0152, 0.012, 0.0022);
  const crease = -0.0242 + smile * (x / 0.0125) ** 2;
  return nose + 0.0032 * bump(x, y, 0, -0.0118, 0.0052, 0.0042) + 0.0056 * bump(x, y, 0.0066, -0.0126, 0.0026, 0.003)
    + 0.002 * bump(x, y, 0.015, 0.0135, 0.0145, 0.0042) - 0.0046 * bump(x, y, 0.0162, 0.0036, 0.0088, 0.0056)
    + 0.0026 * bump(x, y, 0.0265, -0.0075, 0.0095, 0.0085) - 0.0014 * bump(x, y, 0.027, -0.024, 0.007, 0.009)
    + 0.0028 * bump(x, y, 0, -0.0245, 0.0155, 0.0085) + 0.0019 * bump(x, y, 0, -0.0215, 0.0108, 0.0021) + 0.0024 * bump(x, y, 0, -0.0272, 0.0088, 0.0024)
    - 0.0023 * Math.exp(-(((y - crease) / 0.00085) ** 2)) * (1 - sstep(Math.abs(x), 0.0105, 0.0138)) - 0.0012 * bump(x, y, 0.0142, -0.0238 + smile, 0.0022, 0.0022)
    - 0.0016 * bump(x, y, 0, -0.0322, 0.0085, 0.0022) + 0.0032 * bump(x, y, 0, -0.0405, 0.0115, 0.0062) - 0.0007 * bump(x, y, 0, -0.018, 0.0016, 0.0024);
}
function* headGrid(fn, nu, nv) {
  const P = [], U = [], C = [], I = [], mid = 1.86;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    if (!i) yield;
    const u = (i / nu) * 2 - 1, v = (j / nv) * 2 - 1, q = fn(-Math.PI * (0.42 * u + 0.58 * u ** 3), mid + (v < 0 ? mid : Math.PI - mid) * (0.45 * v + 0.55 * v ** 3));
    P.push(q.p[0], q.p[1], q.p[2]); U.push(i / nu, j / nv); C.push(...q.c);
    if (i < nu && j < nv) { const a = j * (nu + 1) + i, b = a + nu + 1; I.push(a, b, a + 1, b, b + 1, a + 1); }
  }
  const g = grid(P, U, I);
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  return g;
}
function hairline(th, long) {
  const a = Math.abs(th);
  if (long) return lerp(lerp(0.0385, 0.009, sstep(Math.abs(th - 0.2), 0.05, 0.92) ** 0.8), -0.034, sstep(a, 0.86, 1.15));
  let y = 0.0315 + 0.0005 * Math.cos(a * 9);
  y = lerp(y, 0.004, sstep(a, 0.82, 1.12)); y = lerp(y, 0.0135, sstep(a, 1.24, 1.42)); y = lerp(y, long ? -0.03 : -0.022, sstep(a, 1.82, 2.2));
  return y;
}

const headCache = {};
const headOf = (o) => drain(heading(o));
function* heading(o) { return (headCache[JSON.stringify(o)] ??= yield* makeHead(o)); }
function* makeHead({ gear, smile = 0.0009, fine = true, hair = 'short' }) {
  const M = people(), g = new THREE.Group(), long = hair === 'bob';
  const add = (geo, m, p = g) => { const o = new THREE.Mesh(geo, m); p.add(o); return o; };
  const base = new THREE.Color(SKIN), c = new THREE.Color(), mix = (hex, k) => c.lerp(new THREE.Color(hex), Math.min(1, Math.max(0, k)));
  const [nu, nv] = fine ? [180, 160] : [80, 72], covered = gear === 'helmet';
  const jaw = [];
  const visage = add(yield* headGrid((th, ph) => {
    const [x, y, z, f] = skull(th, ph), out = f * sculpt(x, y, smile), ax = Math.abs(x);
    c.copy(base); if (long) { mix(0xf0c4a4, 0.42); mix(0xe08a78, f * 0.3 * bump(x, y, 0.024, -0.009, 0.011, 0.009)); }
    mix(0xc97b5e, f * (0.42 * bump(x, y, 0.024, -0.011, 0.011, 0.008) + 0.4 * bump(x, y, 0, -0.012, 0.008, 0.005)));
    mix(0xa9714f, f * 0.4 * bump(x, y, 0.0165, 0.003, 0.01, 0.006));
    const crease = -0.0242 + smile * (x / 0.0125) ** 2, lipTop = 0.0033 * Math.sqrt(Math.max(0, 1 - (x / 0.0128) ** 2)) - 0.0006 * Math.exp(-((x / 0.0016) ** 2)), lipLow = 0.0042 * Math.sqrt(Math.max(0, 1 - (x / 0.0118) ** 2));
    if (ax < 0.0132) { mix(long ? 0xc4413f : 0xad5e50, f * (long ? 0.85 : 0.72) * sstep(crease + lipTop - y, -0.0003, 0.0007) * sstep(y - crease + lipLow, -0.0003, 0.0009)); mix(0x3d1512, f * 0.8 * Math.exp(-(((y - crease) / 0.0005) ** 2))); }
    mix(0x3a1a12, f * 0.85 * bump(x, y, 0.004, -0.0156, 0.0019, 0.001));
    const bx = (ax - 0.0165) / 0.0122, by = 0.0138 + 0.0021 * (1 - (bx - 0.25) ** 2), thick = (long ? 0.00145 : 0.0022) * (1 - 0.55 * Math.max(0, bx)) * Math.sqrt(Math.max(0, 1 - bx ** 4));
    if (Math.abs(bx) < 1) mix(long ? 0x2a1710 : 0x0b0807, f ** 0.3 * (long ? 0.82 : 0.98) * sstep(thick - Math.abs(y - by), -0.0005, 0.0004) * (0.84 + 0.16 * wave(ax * 2600 + y * 1500)));
    if (!covered) mix(0x1a1614, 0.86 * sstep(y - hairline(th, long), -0.0012, 0.0022));
    else mix(0x1a1614, 0.8 * sstep(y - 0.03, 0, 0.003));
    {
      const below = sstep(crease - y, -0.0002, 0.0007), side = 1 - sstep(ax, 0.009, 0.034), lipside = Math.max(0, 1 - (x / 0.0135) ** 2);
      const open = f * below * lerp(side * 0.75, Math.sqrt(lipside), Math.exp(-(((y - crease) / 0.005) ** 2))) * (1 - sstep(-y, 0.047, 0.056));
      jaw.push(0, -0.0052 * open + 0.0006 * f * (1 - below) * lipside * Math.exp(-(((y - crease) / 0.003) ** 2)), 0.0075 * f * lipside * Math.exp(-(((y - crease) / 0.0007) ** 2)));
    }
    if (!long) mix(0x8d8176, f * 0.13 * bump(x, y, 0.004, -0.034, 0.02, 0.011));
    return { p: [long ? x * (1 - 0.17 * sstep(-y, 0.002, 0.04)) : x, y, -z - out * (long ? 0.93 : 1) + (long ? f * 0.0022 * bump(x, y, 0, -0.006, 0.006, 0.013) : 0)], c: [c.r, c.g, c.b] };
  }, nu, nv), M.face);
  visage.name = 'face'; visage.castShadow = visage.receiveShadow = true;
  visage.geometry.morphAttributes.position = [new THREE.Float32BufferAttribute(jaw, 3)]; visage.geometry.morphTargetsRelative = true; visage.updateMorphTargets();
  const lids = [], lug0 = gear === 'none' ? 0.00042 : 0.0009;
  for (const s of [-1, 1]) {
    const ex = s * 0.0161, ey = 0.0034, R = 0.0084, ez = -0.0317, ball = new THREE.Group();
    ball.position.set(ex, ey, ez); g.add(ball);
    const cap = (r, a, m) => add(new THREE.SphereGeometry(r, 26, 10, 0, Math.PI * 2, 0, a).rotateX(-Math.PI / 2), m, ball);
    add(new THREE.SphereGeometry(R, 28, 20), M.eye, ball);
    cap(R * 1.012, long ? 0.66 : 0.56, M.iris); cap(R * 1.024, long ? 0.31 : 0.25, M.pupil);
    add(new THREE.SphereGeometry(0.00075, 8, 6).translate(-0.0017, 0.002, -R * 1.0), M.glint, ball);
    ball.rotation.y = s * 0.03;
    const low = add(new THREE.SphereGeometry(R * 1.055, 30, 14, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(1.12, 1, 1), long ? M.fair : M.skin);
    low.position.set(ex, ey, ez); low.rotation.set(-0.3, 0, s * 0.05);
    const lid = new THREE.Group();
    lid.name = 'lid'; lid.position.set(ex, ey, ez); lid.rotation.set(0.36, 0, s * 0.07, 'ZYX');
    lid.add(new THREE.Mesh(new THREE.SphereGeometry(R * 1.085, 30, 14, 0, Math.PI * 2, 0, Math.PI / 2).scale(1.12, 1, 1), long ? M.fair : M.skin));
    lid.add(new THREE.Mesh(new THREE.TorusGeometry(R * 1.085, long ? 0.00085 : 0.00052, 8, 30, Math.PI).rotateX(-Math.PI / 2).scale(1.12, 1, 1), M.lash));
    g.add(lid); lids.push(lid);
    const lug = add(s > 0 ? ear(lug0) : flip(ear(lug0)), M.face); lug.position.set(s * 0.0405, -0.0008, 0.0042); lug.rotation.set(0.14, -s * 0.36, -s * 0.06); lug.scale.setScalar(1.12);
  }

  const moving = [visage, ...lids];
  if (covered) {
    const R = [0.0525, 0.0605, 0.0585], open = (x, y, z) => z < 0 && (x / 0.0385) ** 2 + ((y + 0.0065) / 0.0375) ** 2 < 1;
    add(punch(new THREE.SphereGeometry(1, 150, 120).scale(...R).translate(0, 0.003, 0.004), (x, y, z) => open(x, y, z) || y < -0.043), M.shell);
    add(punch(new THREE.SphereGeometry(1, 60, 44).scale(R[0] * 0.95, R[1] * 0.95, R[2] * 0.95).translate(0, 0.003, 0.004), (x, y, z) => open(x, y, z) || y < -0.041), M.liner);
    const rim = [];
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2, x = 0.0385 * Math.cos(a), y = -0.0065 + 0.0375 * Math.sin(a);
      rim.push([x, y, 0.004 - R[2] * Math.sqrt(Math.max(0, 1 - (x / R[0]) ** 2 - ((y - 0.003) / R[1]) ** 2))]);
    }
    add(tube(rim, 0.0027, true, 100), M.rubber);
    const ring = [];
    for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; ring.push([R[0] * 0.65 * Math.cos(a), -0.043, 0.004 + R[2] * 0.65 * Math.sin(a)]); }
    add(tube(ring, 0.0032, true, 60), M.rubber);
    for (const s of [-1, 1]) {
      add(new THREE.CylinderGeometry(0.0145, 0.016, 0.008, 30).rotateZ(Math.PI / 2).translate(s * 0.0525, 0.001, 0.004), M.rubber);
      add(new THREE.CylinderGeometry(0.0062, 0.0062, 0.01, 20).rotateZ(Math.PI / 2).translate(s * 0.0535, 0.001, 0.004), M.steel);
      const badge = add(new THREE.PlaneGeometry(0.038, 0.019), M.roundel); badge.position.set(s * 0.0487, 0.0295, 0.016); badge.rotation.set(0, (s * Math.PI) / 2, 0); badge.rotateX(-0.52);
      add(tube([[s * 0.043, -0.026, -0.018], [s * 0.031, -0.048, -0.024], [0, -0.0605, -0.026]], 0.0019, false, 20), M.rubber);
    }
    add(new RoundedBoxGeometry(0.022, 0.026, 0.02, 5, 0.008).rotateY(0.5).translate(0.049, -0.036, -0.03), M.rubber);
    add(new THREE.CylinderGeometry(0.0055, 0.0055, 0.008, 16).rotateX(Math.PI / 2).translate(0.054, -0.037, -0.043), M.steel);
    add(tube([[0.05, -0.048, -0.03], [0.058, -0.075, -0.034], [0.05, -0.1, -0.03], [0.036, -0.13, -0.035]], 0.0048), M.rubber);
    const visor = new THREE.Group();
    visor.name = 'visor'; visor.position.set(0, 0.001, 0.004); visor.rotation.x = 1.12;
    visor.add(new THREE.Mesh(punch(new THREE.SphereGeometry(1, 220, 240).scale(0.0555, 0.0635, 0.0625), (x, y, z) => z > -0.006 || y > 0.024 || y < -0.0205 + 0.012 * Math.max(0, 1 - Math.abs(x) / 0.014)), M.visor));
    const lip = [];
    for (let i = 0; i <= 24; i++) { const a = Math.PI * (i / 24); lip.push([0.0555 * 0.92 * Math.cos(a), 0.024, -0.0625 * 0.92 * Math.sin(a)]); }
    visor.add(new THREE.Mesh(tube(lip, 0.0021), M.rubber));
    g.add(visor); moving.push(visor);
  } else {
    if (long) {
      const shade = (k) => [0.05 * k + 0.008, 0.03 * k + 0.005, 0.021 * k + 0.004];
      add(yield* headGrid((th, ph) => {
        const [x, y, z] = skull(th, ph), m = sstep(y - hairline(th, true), -0.0006, 0.004), top = sstep(y, 0.005, 0.04), l = Math.hypot(x, y, z) || 1;
        const strand = wave(z * 1500 + Math.abs(x - 0.008) * 260 + 40) * 0.55 + wave(z * 610 + Math.abs(x - 0.008) * 180 + 90) * 0.45;
        const part = Math.exp(-(((x - 0.008) / 0.0013) ** 2)) * sstep(z, -0.012, 0.004) * sstep(y, 0.03, 0.042);
        const t = lerp(-0.004, lerp(0.0042, 0.0074, top) + (strand - 0.5) * 0.0011 - 0.0034 * part, m), k = (0.3 + 0.7 * strand) * (1 - 0.8 * part);
        return { p: [x + (x / l) * t, y + (y / l) * t, -z - (z / l) * t], c: shade(k) };
      }, 190, 140), M.hair);
      const P = [], U = [], C = [], I = [], nu = 240, nv = 56, A = 2.2;
      for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
        const a = (i / nu * 2 - 1) * A, v = j / nv, down = v < 0.5 ? v * 2 : 2 - v * 2, inner = v > 0.5, front = sstep(Math.abs(a), 1.5, A);
        const strand = wave(a * 58 + 40 + down * 0.8) * 0.6 + wave(a * 23 + 90 - down * 0.5) * 0.4, edge = sstep(Math.min(A - Math.abs(a)) / A, 0, 0.05);
        const tip = lerp(-0.047, -0.041, front) - 0.0022 * strand, y = lerp(0.024, tip, down);
        const puff = 0.0055 * Math.sin(Math.min(1, down * 1.15) * Math.PI * 0.8) - 0.0075 * sstep(down, 0.72, 1) + (strand - 0.5) * 0.0012 - (inner ? 0.0052 * edge * (0.35 + 0.65 * down) : 0) - 0.0025 * front * (1 - down);
        P.push(Math.sin(a) * (0.0445 + puff), y, 0.003 + Math.cos(a) * (0.0525 + puff)); U.push(i / nu, v); C.push(...shade((0.25 + 0.75 * strand) * (inner ? 0.35 : 1) * (0.75 + 0.4 * Math.sin(down * 3))));
        if (i < nu && j < nv) { const q = j * (nu + 1) + i, b = q + nu + 1; I.push(q, b, q + 1, b, b + 1, q + 1); }
      }
      const bob = grid(P, U, I); bob.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
      add(bob, M.locks);
    } else add(yield* headGrid((th, ph) => {
      const [x, y, z] = skull(th, ph), a = Math.abs(th), m = sstep(y - hairline(th, long), -0.0006, 0.0034), top = sstep(y, 0.012, 0.036);
      const strand = wave((x * 0.94 + z * 0.34) * 1500 + 40) * 0.6 + wave((x * 0.9 - z * 0.2) * 640 + 90) * 0.4;
      const t = lerp(-0.004, lerp(long ? 0.0036 : 0.0014, 0.0068 + 0.0036 * (1 - sstep(a, 0.5, 1.3)), top) + (strand - 0.5) * lerp(0.0006, 0.0034, top), m);
      const l = Math.hypot(x, y, z) || 1, k = 0.35 + 0.65 * strand;
      return { p: [x + (x / l) * t, y + (y / l) * t * 1.15, -z - (z / l) * t - 0.0018 * top * m * (1 - sstep(a, 0.4, 1))], c: [0.018 * k + 0.004, 0.015 * k + 0.0035, 0.013 * k + 0.003] };
    }, fine ? 190 : 96, fine ? 140 : 70), M.hair);
    if (gear === 'headset') {
      const band = [], w = long ? 0.0065 : 0;
      for (let i = 0; i <= 16; i++) { const a = Math.PI * (i / 16); band.push([(0.0475 + w) * Math.cos(a), 0.002 + 0.068 * Math.sin(a), 0.006]); }
      add(tube(band, 0.0026), M.rubber);
      for (const s of [-1, 1]) {
        add(new THREE.CylinderGeometry(0.0145, 0.0145, 0.009, 26).rotateZ(Math.PI / 2).translate(s * (0.0478 + w), 0, 0.004), M.rubber);
        add(new THREE.CylinderGeometry(0.0085, 0.0085, 0.0105, 20).rotateZ(Math.PI / 2).translate(s * (0.0488 + w), 0, 0.004), M.steel);
      }
      add(tube([[-0.05 - w, -0.006, 0], [-0.046 - w, -0.026, -0.028], [-0.02, -0.031, -0.051]], 0.0013), M.rubber);
      add(new THREE.SphereGeometry(0.0034, 14, 10).translate(-0.018, -0.031, -0.0515), M.rubber);
    }
  }
  const out = bake(g, moving);
  out.name = 'head'; out.scale.setScalar(0.87);
  return out;
}

const drain = (it) => { let q; do q = it.next(); while (!q.done); return q.value; };
function* carving(dist, lo, hi, cell, tint) {
  const N = lo.map((v, i) => Math.ceil((hi[i] - v) / cell / 4) * 4 + 1), [nx, ny, nz] = N, D = new Float32Array(nx * ny * nz).fill(1), at = (x, y, z) => x + nx * (y + ny * z);
  const w = (i, a) => lo[a] + i * cell;
  for (let z = 0; z < nz; z += 4) { yield; for (let y = 0; y < ny; y += 4) for (let x = 0; x < nx; x += 4) {
    const sgn = dist(w(x + 1.5, 0), w(y + 1.5, 1), w(z + 1.5, 2));
    if (Math.abs(sgn) > cell * 5.5) { for (let c = z; c < Math.min(nz, z + 4); c++) for (let b = y; b < Math.min(ny, y + 4); b++) for (let a = x; a < Math.min(nx, x + 4); a++) D[at(a, b, c)] = sgn; continue; }
    for (let c = z; c < Math.min(nz, z + 4); c++) for (let b = y; b < Math.min(ny, y + 4); b++) for (let a = x; a < Math.min(nx, x + 4); a++) D[at(a, b, c)] = dist(w(a, 0), w(b, 1), w(c, 2));
  } }
  yield;
  const id = new Int32Array(nx * ny * nz).fill(-1), P = [], I = [], corner = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => [k & 1, (k >> 1) & 1, k >> 2]), edges = [];
  for (let a = 0; a < 8; a++) for (const b of [1, 2, 4]) if (!(a & b)) edges.push([a, a | b]);
  for (let z = 0; z < nz - 1; z++) { yield; for (let y = 0; y < ny - 1; y++) for (let x = 0; x < nx - 1; x++) {
    const d = corner.map(([a, b, c]) => D[at(x + a, y + b, z + c)]), neg = d.filter((v) => v < 0).length;
    if (!neg || neg === 8) continue;
    let n = 0; const q = [0, 0, 0];
    for (const [a, b] of edges) if (d[a] < 0 !== d[b] < 0) { const t = d[a] / (d[a] - d[b]); n++; for (let k = 0; k < 3; k++) q[k] += corner[a][k] + (corner[b][k] - corner[a][k]) * t; }
    id[at(x, y, z)] = P.length / 3; P.push(w(x + q[0] / n, 0), w(y + q[1] / n, 1), w(z + q[2] / n, 2));
  } }
  const S = [1, nx, nx * ny];
  for (let z = 1; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) {
    const o = at(x, y, z);
    for (let k = 0; k < 3; k++) if (D[o] < 0 !== D[o + S[k]] < 0) {
      const u = S[(k + 1) % 3], v = S[(k + 2) % 3], [a, b, c, d] = [id[o - u - v], id[o - v], id[o], id[o - u]];
      if (Math.min(a, b, c, d) >= 0) I.push(...(D[o] < 0 ? [a, b, c, a, c, d] : [a, c, b, a, d, c]));
    }
  }
  yield;
  const G = [], C = [], e = cell * 0.5, col = new THREE.Color();
  for (let i = 0; i < P.length; i += 3) {
    if (i % 600 === 0) yield;
    const [x, y, z] = [P[i], P[i + 1], P[i + 2]], n = V3(dist(x + e, y, z) - dist(x - e, y, z), dist(x, y + e, z) - dist(x, y - e, z), dist(x, y, z + e) - dist(x, y, z - e)).normalize();
    G.push(n.x, n.y, n.z); tint(col.set(SKIN), x, y, z, n); C.push(col.r, col.g, col.b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(G, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(P.flatMap((v, i) => (i % 3 === 0 ? [v * 9] : i % 3 === 1 ? [v * 9] : [])), 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  g.setIndex(I);
  return g;
}
const smin = (a, b, k) => { const h = Math.max(0, k - Math.abs(a - b)) / k; return Math.min(a, b) - h * h * k * 0.25; };
const bone = (a, b, ra, rb) => {
  const [x, y, z] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = x * x + y * y + z * z;
  return (px, py, pz) => { const t = Math.min(1, Math.max(0, ((px - a[0]) * x + (py - a[1]) * y + (pz - a[2]) * z) / l)); return Math.hypot(px - a[0] - x * t, py - a[1] - y * t, pz - a[2] - z * t) - ra - (rb - ra) * t; };
};
const DEG = Math.PI / 180;
const GRIP = {
  thumb: { curl: [[82, 98, 62], [84, 98, 62], [86, 97, 62], [88, 95, 60]], thumb: [[0.0052, 0.0215, 0.0165], [0.0045, 0.0252, 0.0275], [0.0018, 0.0245, 0.0378]] },
  point: { curl: [[6, 7, 5], [80, 98, 64], [84, 98, 62], [88, 96, 60]], thumb: [[0.0085, 0.0215, 0.0155], [0.0168, 0.0262, 0.0108], [0.0188, 0.0275, 0.0032]] },
  hold: { curl: [[50, 74, 44], [54, 76, 46], [58, 76, 46], [62, 74, 46]], thumb: [[0.0072, 0.0185, 0.0165], [0.0158, 0.0225, 0.0165], [0.0205, 0.0295, 0.0125]] },
  type: { curl: [[20, 34, 20], [24, 36, 22], [26, 36, 22], [24, 34, 20]], thumb: [[0.0068, 0.0195, 0.0165], [0.0098, 0.0285, 0.0185], [0.0108, 0.0365, 0.0165]] },
};
const HAND = 1.1, held = {};
const handShape = (...a) => drain(shaping(...a));
function* shaping(name, cell) {
  const id = name + cell;
  if (held[id]) return held[id];
  const { curl, thumb } = GRIP[name], prox = [], fingers = [], joints = [], nails = [];
  [[0.0308, 0.0108, 0.0144, 0.0092, 0.0074, 1], [0.0318, 0.0036, 0.0158, 0.0104, 0.0077, 1.02], [0.0306, -0.0036, 0.0147, 0.0096, 0.0076, 0.97], [0.0278, -0.0103, 0.0117, 0.0074, 0.0068, 0.85]].forEach(([y, z, l1, l2, l3, k], i) => {
    let a = 0, p = [-0.0008, y, z]; const R = [0.0047, 0.0043, 0.0039, 0.0033].map((v) => v * k), parts = [], spread = (1.5 - i) * (name === 'type' ? 0.09 : 0.012);
    [l1, l2, l3].forEach((len, n) => {
      a += curl[i][n] * DEG;
      const q = [p[0] + Math.sin(a) * len, p[1] + Math.cos(a) * len, p[2] + spread * len];
      joints.push([p, n ? 0.45 : 0.6]);
      parts.push(bone(p, q, R[n] * (n ? 1.04 : 1), R[n + 1]));
      if (n === 2) nails.push([[lerp(p[0], q[0], 0.72) - Math.cos(a) * R[3] * 0.86, lerp(p[1], q[1], 0.72) + Math.sin(a) * R[3] * 0.86, lerp(p[2], q[2], 0.72)], a, k]);
      p = q;
    });
    prox.push(parts[0]);
    fingers.push((x, y2, z2) => smin(smin(parts[0](x, y2, z2), parts[1](x, y2, z2), 0.0016), parts[2](x, y2, z2), 0.0014));
  });
  const T0 = [0.0022, 0.0095, 0.0092], [T1, T2, T3] = thumb, tb = [bone(T0, T1, 0.0066, 0.0056), bone(T1, T2, 0.0054, 0.0047), bone(T2, T3, 0.0049, 0.0038)];
  joints.push([T2, 0.5], [T3, 0.25]);
  const palm = [bone([0, 0.006, 0.0045], [-0.0008, 0.029, 0.0104], 0.0068, 0.0053), bone([0, 0.005, 0.001], [-0.0012, 0.03, 0.0036], 0.0072, 0.0055), bone([0, 0.005, -0.002], [-0.0012, 0.029, -0.0036], 0.0072, 0.0053), bone([0.0004, 0.005, -0.005], [0, 0.0265, -0.0098], 0.0066, 0.005),
    bone([0.0028, 0.008, -0.0078], [0.0024, 0.02, -0.0098], 0.0058, 0.005), bone([0, -0.02, 0.0038], [0, 0.006, 0.0038], 0.0082, 0.0076), bone([0, -0.02, -0.0038], [0, 0.006, -0.0038], 0.0082, 0.0076)];
  const dist = (x, y, z) => {
    let p = 1; for (const f of palm) p = smin(p, f(x, y, z), 0.005);
    p = smin(p, tb[0](x, y, z), 0.006);
    let d = p; for (const f of prox) d = Math.min(d, smin(p, f(x, y, z), 0.0042));
    d = smin(d, smin(tb[1](x, y, z), smin(tb[0](x, y, z), tb[2](x, y, z), 0.0018), 0.0022), 0.0012);
    for (const f of fingers) d = smin(d, f(x, y, z), 0.0005);
    return d;
  };
  const red = new THREE.Color(0xb86a50), dark = new THREE.Color(0x8d5840);
  const skin = yield* carving(dist, [-0.0115, -0.016, -0.021], [0.029, 0.078, 0.044], cell, (c, x, y, z, n) => {
    for (const [p, k] of joints) c.lerp(red, k * 0.62 * Math.exp(-((x - p[0]) ** 2 + (y - p[1]) ** 2 + (z - p[2]) ** 2) / 4.2e-5));
    c.lerp(red, 0.16 * sstep(n.x, 0.2, 0.9));
    const deep = dist(x + n.x * 0.0022, y + n.y * 0.0022, z + n.z * 0.0022);
    c.lerp(dark, 0.85 * sstep(0.0022 - deep, 0.0002, 0.0019));
  });
  const nail = mergeGeometries([...nails.map(([p, a, k]) => new THREE.SphereGeometry(1, 16, 10).scale(0.0009, 0.0029 * k, 0.0024 * k).rotateZ(-a).translate(...p)), (() => {
    const d = V3(T3[0] - T2[0], T3[1] - T2[1], T3[2] - T2[2]).normalize(), out = V3(name === 'thumb' || name === 'type' ? -1 : 0.55, name === 'thumb' ? 0.25 : name === 'type' ? 0 : 0.8, name === 'type' ? 1 : 0.25).addScaledVector(d, 0); out.addScaledVector(d, -out.dot(d)).normalize();
    const m = new THREE.Matrix4().makeBasis(out, d, V3().crossVectors(out, d)); return new THREE.SphereGeometry(1, 16, 10).scale(0.001, 0.0034, 0.003).applyMatrix4(m).translate(...T3.map((v, i) => lerp(T2[i], v, 0.8) + out.getComponent(i) * 0.0037));
  })()]);
  return (held[id] = { skin, nail });
}
const flip = (geo) => {
  const g = geo.clone().scale(-1, 1, 1), I = g.index.array;
  for (let i = 0; i < I.length; i += 3) [I[i], I[i + 1]] = [I[i + 1], I[i]];
  return g;
};
function hand(pose, { right = false, glove, cell = 0.00092 } = {}) {
  const g = new THREE.Group(), { skin, nail } = handShape(pose, cell), M = people(), use = (q) => (right ? flip(q) : q);
  g.add(new THREE.Mesh(use(skin), glove ?? M.face));
  if (!glove) g.add(new THREE.Mesh(use(nail), M.nail));
  else g.add(new THREE.Mesh(new THREE.TorusGeometry(0.0118, 0.0021, 10, 28).rotateX(Math.PI / 2).translate(0, -0.004, 0), glove));
  g.scale.setScalar(HAND);
  return g;
}
const basis = (o, x, y) => o.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, V3().crossVectors(x, y)));

const earGeo = {};
const ear = (cell) => drain(hearing(cell));
function* hearing(cell) {
  if (earGeo[cell]) return earGeo[cell];
  const chain = (pts, r) => pts.slice(1).map((q, i) => bone(pts[i], q, r[i], r[i + 1]));
  const smoothChain = (pts, r, n) => { const c = new THREE.CatmullRomCurve3(pts.map((q) => V3(...q))); return chain(c.getPoints(n).map((q) => q.toArray()), Array.from({ length: n + 1 }, (_, i) => { const k = (i / n) * (r.length - 1), a = Math.min(r.length - 2, Math.floor(k)); return lerp(r[a], r[a + 1], k - a); })); };
  const rim = smoothChain([[0.0012, 0.0002, -0.0012], [0.0016, 0.0032, -0.0042], [0.0021, 0.0078, -0.0044], [0.0027, 0.0112, -0.0012], [0.0033, 0.0112, 0.0032], [0.0037, 0.0078, 0.0064], [0.0035, 0.0028, 0.0067], [0.0028, -0.0028, 0.005], [0.002, -0.0072, 0.0022]], [0.0008, 0.0013, 0.0014, 0.0014, 0.0014], 22);
  const fold = smoothChain([[0.0018, 0.0082, 0.0012], [0.0021, 0.0042, 0.0032], [0.0022, -0.0008, 0.0034], [0.0019, -0.0052, 0.0012]], [0.0011, 0.0013, 0.0013, 0.0011], 9);
  const lobe = bone([0.0014, -0.0088, 0.0008], [0.0012, -0.0108, -0.0014], 0.0026, 0.0024), tragus = bone([0.0012, -0.0012, -0.0044], [0.0013, -0.0034, -0.0042], 0.0014, 0.0013), stem = bone([-0.004, 0.004, -0.0005], [-0.004, -0.0055, -0.001], 0.0052, 0.004);
  const dist = (x, y, z) => {
    let d = (Math.hypot(x / 0.0014, (y - 0.0012) / 0.0108, (z - 0.0008 - 0.05 * y) / 0.0062) - 1) * 0.0014;
    d = smin(d, stem(x, y, z), 0.0025);
    d = Math.max(d, 0.0026 - Math.hypot((x - 0.0024) * 0.95, (y + 0.0012) * 0.72, z + 0.0008));
    let a = 1, b = 1; for (const f of rim) a = Math.min(a, f(x, y, z)); for (const f of fold) b = Math.min(b, f(x, y, z));
    d = smin(smin(d, a, 0.0012), b, 0.0014);
    return smin(smin(d, lobe(x, y, z), 0.0024), tragus(x, y, z), 0.0014);
  };
  const red = new THREE.Color(0xb8644c), dark = new THREE.Color(0x70402e);
  earGeo[cell] = yield* carving(dist, [-0.0095, -0.0145, -0.0085], [0.0065, 0.014, 0.0095], cell, (c, x, y, z, n) => {
    c.lerp(red, 0.3 + 0.25 * sstep(Math.hypot(y, z), 0.005, 0.012));
    c.lerp(dark, 0.8 * sstep(0.002 - dist(x + n.x * 0.002, y + n.y * 0.002, z + n.z * 0.002), 0.0002, 0.0018) + 0.5 * Math.exp(-((y + 0.0014) ** 2 + (z + 0.001) ** 2) / 5e-6));
  });
  return earGeo[cell];
}
function sleeve(pts, radii, folds = 1, seed = 0) {
  const curve = new THREE.CatmullRomCurve3(pts.map((q) => V3(...q))), n = 48, m = 26, g = new THREE.TubeGeometry(curve, n, 1, m), p = g.attributes.position, c = V3(), v = V3();
  for (let i = 0; i <= n; i++) {
    const t = i / n, k = t * (radii.length - 1), a = Math.min(radii.length - 2, Math.floor(k)); curve.getPointAt(t, c);
    for (let j = 0; j <= m; j++) {
      const at = i * (m + 1) + j, w = (j / m) * Math.PI * 2, r = lerp(radii[a], radii[a + 1], sstep(k - a, 0, 1));
      const fold = 1 + folds * (0.045 * Math.sin(t * 34 + Math.sin(w + seed) * 2.4 + seed) + 0.03 * Math.sin(t * 61 + Math.cos(w * 2) * 1.8));
      v.fromBufferAttribute(p, at).sub(c).multiplyScalar(r * fold); p.setXYZ(at, c.x + v.x, c.y + v.y, c.z + v.z);
    }
  }
  g.computeVertexNormals();
  return g;
}

function makePerson({ gear, pose, name = '', stars = '', smile, fine, hair }) {
  const M = people(), g = new THREE.Group(), pilot = pose === 'stick', suit = pilot ? M.sage : M.camo, grain = fine === false ? 0.0017 : 0.00092;
  const add = (geo, m, p = g) => { const o = new THREE.Mesh(m.userData.tile ? boxUV(geo, m.userData.tile) : geo, m); p.add(o); return o; };
  const torso = loft([{ z: -0.035, w: 0.05, t: 0.036, b: 0.036, n: 2.4 }, { z: 0.02, w: 0.0475, t: 0.037, b: 0.034, n: 2.4 }, { z: 0.075, w: 0.0555, t: 0.0425, b: 0.038, n: 2.5 }, { z: 0.115, w: 0.0635, t: 0.0425, b: 0.0405, n: 2.5 }, { z: 0.142, w: 0.057, t: 0.0345, b: 0.037, n: 2.3 }, { z: 0.16, w: 0.036, t: 0.026, b: 0.03, n: 2.1 }, { z: 0.171, w: 0.022, t: 0.02, b: 0.024 }], { sub: 10 });
  {
    const p = torso.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), f = 1 + 0.018 * (1 - sstep(z, 0.06, 0.12)) * Math.sin(z * 210 + Math.sin(x * 70) * 2.2); p.setXYZ(i, x * f, y * f, z); }
    torso.computeVertexNormals();
  }
  add(torso.clone().rotateX(-Math.PI / 2), suit);
  const patch = (y0, y1, left, right, lift, m, puff = 0) => {
    const p = new THREE.PlaneGeometry(1, 1, 16, 16), a = p.attributes.position, fn = (q) => (typeof q === 'function' ? q : () => q), lf = fn(left), rt = fn(right);
    for (let i = 0; i < a.count; i++) {
      const u = a.getX(i) + 0.5, v = a.getY(i) + 0.5, y = lerp(y0, y1, v), x = lerp(rt(v), lf(v), u), edge = Math.min(u, 1 - u, v, 1 - v);
      a.setXYZ(i, x, y, -torso.userData.top(x, y) - lift - puff * sstep(edge, 0, 0.16));
    }
    p.computeVertexNormals();
    return add(p, m);
  };
  const cuff = (axis, at, r, w, h, m, s) => {
    const o = add(new THREE.CylinderGeometry(r, r, h, 14, 1, true, (s > 0 ? Math.PI / 2 : Math.PI * 1.5) - w / r / 2, w / r), m);
    o.position.set(...at); o.quaternion.setFromUnitVectors(V3(0, 1, 0), V3(...axis).normalize());
  };
  const slim = hair === 'bob';
  add(new THREE.CylinderGeometry(slim ? 0.0148 : 0.0182, slim ? 0.0185 : 0.0215, 0.052, 26).translate(0, 0.178, 0.006), slim ? M.fair : M.skin);
  const head = headOf({ gear, smile, fine, hair });
  head.position.set(0, 0.2275, 0); if (slim) head.scale.multiplyScalar(1.06);
  const elbow = [-0.0865, 0.064, -0.01], phone = pose === 'phone', bend = phone ? [0.104, 0.098, -0.034] : [0.0865, 0.064, -0.01];
  for (const s of [-1, 1]) {
    const E = s > 0 ? bend : elbow, mid = s > 0 && phone ? [0.0855, 0.118, -0.0135] : [s * 0.0785, 0.104, 0.001];
    add(sleeve([[s * 0.036, 0.139, 0.002], [s * 0.0635, 0.131, 0.001], mid, E], [0.021, 0.0245, 0.0218, 0.0192], 1, s), suit);
    add(new THREE.SphereGeometry(0.0195, 22, 16).translate(...E), suit);
  }
  const arm = new THREE.Group(), glove = pilot ? M.glove : undefined;
  add(sleeve([[0, -0.004, 0], [0, 0.03, 0.001], [0, 0.06, 0], [0, 0.084, 0]], [0.0192, 0.0195, 0.0165, 0.0148], 1, 2), suit, arm);
  add(new THREE.TorusGeometry(0.0138, 0.0028, 10, 28).rotateX(Math.PI / 2).translate(0, 0.083, 0), pilot ? M.dark : suit, arm);
  const fist = hand(pilot ? 'thumb' : phone ? 'point' : 'type', { glove, cell: grain }); fist.position.y = 0.091; arm.add(fist);
  if (pilot) fist.rotation.x = -0.35; else if (phone) fist.rotation.y = 0.9; else fist.rotation.y = Math.PI / 2;

  const axisR = [-0.012, 0.034, 0.004], axisL = [0.012, 0.034, 0.004];
  if (pilot) {
    patch(0.012, 0.15, -0.0012, 0.0012, 0.0012, M.steel);
    cuff(axisL, [-0.0775, 0.108, 0.001], 0.0246, 0.03, 0.02, M.flag, -1); cuff(axisL, [-0.0815, 0.086, -0.004], 0.0236, 0.026, 0.026, M.falcon, -1);
    cuff(axisR, [0.0775, 0.108, 0.001], 0.0246, 0.03, 0.02, M.flag, 1);
    for (const s of [-1, 1]) {
      const z = (x, y) => -torso.userData.top(x, y) - 0.006;
      add(sleeve([[0, 0.166, 0.033], [s * 0.027, 0.165, 0.016], [s * 0.032, 0.154, -0.016], [s * 0.0285, 0.125, z(0.028, 0.125)], [s * 0.0265, 0.09, z(0.026, 0.09)], [s * 0.026, 0.058, z(0.026, 0.058)]], [0.008, 0.0115, 0.0125, 0.0135, 0.014, 0.0095], 0.7, s * 2), M.dark);
      add(new THREE.SphereGeometry(0.0095, 18, 12).translate(s * 0.026, 0.057, z(0.026, 0.058)), M.dark);
      for (const y of [0.112, 0.076]) add(new THREE.TorusGeometry(0.0147, 0.0014, 8, 26).rotateX(Math.PI / 2 - 0.05).translate(s * 0.027, y, z(0.027, y)), M.web);
      add(tube([[s * 0.047, 0.146, 0.018], [s * 0.0475, 0.146, -0.02], [s * 0.0475, 0.115, -0.0375], [s * 0.044, 0.07, -0.039], [s * 0.036, 0.02, -0.036]], 0.0032), M.web);
      add(new RoundedBoxGeometry(0.0125, 0.0105, 0.006, 3, 0.002).translate(s * 0.0475, 0.122, -0.0385), M.steel);
      add(new RoundedBoxGeometry(0.011, 0.013, 0.006, 3, 0.002).translate(s * 0.045, 0.084, -0.0415), M.steel);
    }
    add(new RoundedBoxGeometry(0.036, 0.0065, 0.004, 3, 0.0015).translate(0, 0.094, -0.0475), M.web);
    add(new RoundedBoxGeometry(0.014, 0.0135, 0.007, 3, 0.0025).translate(0, 0.094, -0.0495), M.black);
    add(new RoundedBoxGeometry(0.0045, 0.0085, 0.0085, 2, 0.001).translate(0, 0.094, -0.0505), std(0xc8251c, 0.5));
    for (const [y, q, t, a] of [[0.168, 0.0232, 0.0062, -0.2], [0.1755, 0.0222, 0.0052, -0.14]]) add(new THREE.TorusGeometry(q, t, 14, 44).rotateX(Math.PI / 2 + a).translate(0, y, 0.001), M.scarf);
    patch(0.128, 0.166, (v) => -0.001 - 0.0165 * v, (v) => 0.001 + 0.0165 * v, 0.0022, M.scarf, 0.004);
    for (const s of [-1, 1]) add(new RoundedBoxGeometry(0.022, 0.0135, 0.0045, 3, 0.002).rotateX(0.5).rotateY(-s * 0.55).rotateZ(-s * 0.5).translate(s * 0.0205, 0.1605, -0.0245), M.sage);
    for (const s of [-1, 1]) {
      add(sleeve([[s * 0.026, -0.014, 0], [s * 0.034, 0.002, -0.07], [s * 0.038, 0, -0.15]], [0.03, 0.027, 0.0225], 0.7, s), M.sage);
      add(new RoundedBoxGeometry(0.036, 0.008, 0.055, 3, 0.003).translate(s * 0.036, 0.0265, -0.088), s < 0 ? std(0xd8d9d2, 0.8) : M.dark);
    }
    add(sleeve([[0.0865, 0.064, -0.01], [0.083, 0.052, -0.055], [0.068, 0.048, -0.098]], [0.0192, 0.018, 0.0145], 1, 3), suit);
    const right = hand('hold', { right: true, glove }); right.position.set(0.0665, 0.048, -0.103); basis(right, V3(1, 0, 0), V3(0, 0, -1)); g.add(right);
    add(new THREE.CylinderGeometry(0.0062, 0.0056, 0.056, 20).translate(0.056, 0.046, -0.134), M.black);
    add(new RoundedBoxGeometry(0.0165, 0.018, 0.019, 4, 0.005).translate(0.056, 0.0785, -0.135), M.black); add(new THREE.CylinderGeometry(0.0027, 0.0027, 0.004, 14).translate(0.0545, 0.0885, -0.133), std(0xc8251c, 0.4));
  } else {
    patch(0.128, 0.168, (v) => -0.001 - 0.0145 * v, (v) => 0.001 + 0.0145 * v, 0.001, M.tee);
    patch(-0.02, 0.13, -0.0065, 0.0065, 0.0022, M.camo, 0.0012);
    for (const s of [-1, 1]) {
      add(new RoundedBoxGeometry(0.027, 0.0165, 0.0042, 4, 0.002).rotateX(0.42).rotateY(-s * 0.62).rotateZ(-s * 0.55).translate(s * 0.0195, 0.1605, -0.0248), M.camo);
      const lo = s < 0 ? -0.0475 : 0.0125, hi = s < 0 ? -0.0125 : 0.0475;
      patch(0.062, 0.101, lo, hi, 0.0012, M.camo, 0.0042);
      patch(0.0915, 0.1045, lo - 0.001, hi + 0.001, 0.0036, M.camo, 0.0034);
      add(new THREE.CylinderGeometry(0.0021, 0.0021, 0.0015, 14).rotateX(Math.PI / 2).translate(s * 0.03, 0.095, -torso.userData.top(0.03, 0.095) - 0.0078), M.tee);
    }
    patch(0.107, 0.1155, 0.0125, 0.0475, 0.0022, M.force);
    patch(0.107, 0.1155, -0.0475, -0.0125, 0.0022, label(name, '#2f55b8', '#6d7360'));
    const rank = label(stars || '≡', stars ? '#eef0ea' : '#2f55b8', '#4c5344', 256, 128, stars ? 58 : 110);
    patch(0.1165, 0.1265, -0.0085, 0.0085, 0.0044, rank);
    if (phone) { const ax = [-0.0195, 0.0185, 0.0205]; cuff(ax, [0.0815, 0.1195, -0.0105], 0.0252, 0.031, 0.0205, M.flag, 1); cuff(ax, [0.0922, 0.1092, -0.0218], 0.0238, 0.031, 0.0085, M.force, 1); }
    else { cuff(axisR, [0.0775, 0.108, 0.001], 0.0246, 0.031, 0.0205, M.flag, 1); cuff(axisR, [0.0815, 0.0915, -0.003], 0.0238, 0.031, 0.0085, M.force, 1); }
    cuff(axisL, [-0.0775, 0.108, 0.001], 0.0246, 0.022, 0.014, rank, -1); cuff(axisL, [-0.081, 0.0945, -0.0025], 0.024, 0.03, 0.0085, label(name, '#2f55b8', '#6d7360'), -1);
    add(new THREE.CylinderGeometry(0.0495, 0.0495, 0.0125, 40, 1, true).scale(1, 1, 0.755).translate(0, 0.001, 0), M.tee);
    add(new RoundedBoxGeometry(0.016, 0.0125, 0.004, 3, 0.0015).translate(0, 0.001, -0.0385), M.black);
    if (pose === 'phone') {
      const grip = V3(0.0575, 0.2085, -0.024), Z = V3(0.184, 0.597, 0.781).normalize(), X = V3(1, 0, 0).addScaledVector(Z, -Z.x).normalize(), Y = V3().crossVectors(Z, X);
      const w = grip.clone().addScaledVector(X, 0.0098 * HAND).addScaledVector(Y, -0.0272 * HAND), c = w.clone().addScaledVector(Y, -0.004);
      add(sleeve([bend, [lerp(bend[0], c.x, 0.5) + 0.003, lerp(bend[1], c.y, 0.5), lerp(bend[2], c.z, 0.5)], c.toArray()], [0.0192, 0.0182, 0.0146], 1, 4), suit);
      const right = hand('hold', { right: true }); right.position.copy(w); basis(right, X, Y); g.add(right);
      add(sleeve([[0.0505, 0.2335, 0.0045], [0.0555, 0.2255, -0.004], [0.0575, 0.2085, -0.024], [0.0515, 0.196, -0.041], [0.0425, 0.193, -0.049]], [0.0068, 0.0058, 0.0053, 0.0058, 0.0068], 0), M.black);
      for (const [q, dir] of [[[0.0465, 0.232, 0.005], V3(-1, -0.12, -0.05)], [[0.0385, 0.1925, -0.0495], V3(-0.72, 0.18, 0.62)]]) {
        const cup = new THREE.Group(); cup.position.set(...q); cup.quaternion.setFromUnitVectors(V3(0, 1, 0), dir.clone().normalize()); g.add(cup);
        add(new THREE.LatheGeometry([[0, -0.0075], [0.006, -0.007], [0.0098, -0.0045], [0.0112, 0], [0.0112, 0.0022], [0.0102, 0.0036], [0.0086, 0.0036], [0.0078, 0.0026], [0, 0.0022]].map((v) => V2(...v)), 40), M.black, cup);
        for (let i = 0; i < 13; i++) { const a = i * 2.4, d = 0.0019 * Math.sqrt(i); add(new THREE.CylinderGeometry(0.0006, 0.0006, 0.0005, 8).translate(Math.cos(a) * d, 0.0026, Math.sin(a) * d), M.steel, cup); }
      }
      const cord = [];
      for (let i = 0; i <= 260; i++) { const t = i / 260, a = t * 2 * Math.PI * 30; cord.push([lerp(0.042, 0.13, t) + 0.0034 * Math.cos(a), 0.186 - 0.21 * t + 0.09 * t * t + 0.0034 * Math.sin(a) * 0.5, -0.05 - 0.02 * Math.sin(t * 3) + 0.0034 * Math.sin(a)]); }
      add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(cord.map((q) => V3(...q))), 780, 0.0012, 5), M.black);
      for (const s of [-1, 1]) {
        add(sleeve([[s * 0.025, -0.02, 0], [s * 0.028, -0.11, -0.002], [s * 0.029, -0.19, 0.002], [s * 0.029, -0.275, 0.002]], [0.029, 0.026, 0.023, 0.0205], 1, s), M.camo);
        add(new RoundedBoxGeometry(0.012, 0.045, 0.04, 4, 0.004).translate(s * 0.052, -0.12, 0), M.camo);
        add(new THREE.CylinderGeometry(0.0165, 0.0175, 0.05, 20).translate(s * 0.029, -0.292, 0.002), M.black);
        add(new RoundedBoxGeometry(0.033, 0.022, 0.08, 5, 0.009).translate(s * 0.029, -0.318, -0.015), M.black);
      }
    } else {
      add(sleeve([[0.0865, 0.064, -0.01], [0.082, 0.05, -0.05], [0.055, 0.048, -0.095]], [0.0192, 0.018, 0.0145], 1, 3), suit);
      const right = hand('type', { right: true, cell: grain }); right.position.set(0.0525, 0.048, -0.1); basis(right, V3(0, 1, 0), V3(-0.25, 0, -1).normalize()); g.add(right);
      for (const s of [-1, 1]) add(sleeve([[s * 0.026, -0.018, 0], [s * 0.032, -0.012, -0.07], [s * 0.034, -0.014, -0.14]], [0.03, 0.027, 0.023], 0.8, s), suit);
    }
  }
  const baked = bake(arm, []);
  baked.name = 'arm'; baked.position.set(...elbow);
  g.add(head, baked);
  return bake(g, [head, baked]);
}
const BOSS = { gear: 'none', pose: 'phone', name: '이하늘', stars: '★★★★', smile: 0.0003 }, CREW = [{ gear: 'headset', pose: 'desk', name: '박미르', fine: false, hair: 'short', smile: 0.0006 }, { gear: 'headset', pose: 'desk', name: '한가람', fine: true, hair: 'bob', smile: 0.0014 }], PILOT = { gear: 'helmet', pose: 'stick', smile: 0.0021 };
const persons = new Map(), person = (o) => { if (!persons.has(o)) persons.set(o, makePerson(o)); return persons.get(o); };
export const createCommander = () => person(BOSS);
export const createOperator = (n = 0) => person(CREW[n % 2]);
export const chores = () => [
  () => camoTex(), () => people(), () => shaping('hold', 0.00092), () => shaping('point', 0.00092), () => shaping('type', 0.00092), () => shaping('thumb', 0.00092), () => shaping('type', 0.0017), () => hearing(0.00042), () => hearing(0.0009),
  ...[BOSS, CREW[0], CREW[1], PILOT].flatMap((o) => [() => heading({ gear: o.gear, smile: o.smile, fine: o.fine, hair: o.hair }), () => person(o)]),
];
export { bake };
export const flagSticker = () => people().flag;
export const emblemSticker = () => people().roundel;

export function createJet(side) {
  const light = side === 'w', jet = new THREE.Group();
  const grey = new THREE.MeshPhysicalMaterial({ ...(light ? skin('#87929c', '#727e89', 5) : skin('#4c5560', '#3c454f', 9)), roughness: 0.5, metalness: 0.25, clearcoat: 0.2, clearcoatRoughness: 0.4, envMapIntensity: 0.8, side: THREE.DoubleSide });
  const edge = std(light ? 0x7f8b95 : 0x434c56, 0.5, 0.3, { side: THREE.DoubleSide });
  const dark = std(0x14171a, 0.85, 0.1), black = new THREE.MeshBasicMaterial({ color: 0x030405, side: THREE.DoubleSide });
  const metal = std(0x6b625a, 0.3, 1, { side: THREE.DoubleSide }), burnt = std(0x3a3532, 0.42, 1, { side: THREE.DoubleSide });
  const add = (geo, m, p = jet) => { const o = new THREE.Mesh(geo, m); p.add(o); return o; };

  const body = loft([
    { z: -2.16, w: 0.003, t: 0.003, b: 0.003, y: -0.035 }, { z: -2.02, w: 0.042, t: 0.034, b: 0.03, y: -0.033 }, { z: -1.78, w: 0.095, t: 0.072, b: 0.066, y: -0.025, n: 2.05 },
    { z: -1.45, w: 0.148, t: 0.112, b: 0.104, y: -0.012, n: 2.1 }, { z: -1.05, w: 0.183, t: 0.14, b: 0.132, n: 2.15 }, { z: -0.62, w: 0.212, t: 0.176, b: 0.146, n: 2.2 },
    { z: -0.15, w: 0.25, t: 0.205, b: 0.15, n: 2.3 }, { z: 0.4, w: 0.29, t: 0.19, b: 0.15, n: 2.6 }, { z: 0.95, w: 0.29, t: 0.15, b: 0.128, n: 2.9 }, { z: 1.42, w: 0.225, t: 0.09, b: 0.09, n: 3 }], { seg: 120, sub: 22 });
  const HZ = -1.03, HX = 0.107, HL = 0.41;
  add(punch(body, (x, y, z) => y > 0.02 && (x / HX) ** 2 + ((z - HZ) / HL) ** 2 < 1), grey);
  add(loft([{ z: -2.162, w: 0.004, t: 0.004, b: 0.004, y: -0.035 }, { z: -2.02, w: 0.0435, t: 0.0355, b: 0.0315, y: -0.033 }, { z: -1.79, w: 0.0955, t: 0.0725, b: 0.0665, y: -0.0255, n: 2.05 }], { close: false }), edge);
  add(new THREE.CylinderGeometry(0.0045, 0.009, 0.3, 12).rotateX(-Math.PI / 2).translate(0, -0.035, -2.28), metal);
  add(new THREE.SphereGeometry(0.03, 20, 14).translate(0.055, 0.088, -1.56), new THREE.MeshPhysicalMaterial({ color: 0x0c0d12, roughness: 0.04, clearcoat: 1 }));

  const tub = std(0x2a3036, 0.8, 0.2, { side: THREE.DoubleSide });
  add(new THREE.CylinderGeometry(1, 0.86, 0.17, 64, 1, true).scale(HX, 1, HL).translate(0, 0.022, HZ), tub);
  add(new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2).scale(HX, 1, HL).translate(0, -0.05, HZ), dark);
  const sill = [];
  for (let i = 0; i < 56; i++) { const a = (i / 56) * Math.PI * 2, x = HX * Math.cos(a), z = HZ + HL * Math.sin(a); sill.push([x, body.userData.top(x, z) + 0.001, z]); }
  add(tube(sill, 0.0085, true, 200), edge);
  const screen = new THREE.CanvasTexture((() => {
    const cv = canvas(512, 256), g = cv.getContext('2d');
    g.fillStyle = '#04110d'; g.fillRect(0, 0, 512, 256);
    g.fillStyle = '#1b5fae'; g.fillRect(14, 14, 150, 110); g.fillStyle = '#7a4a1e'; g.fillRect(14, 124, 150, 110);
    g.strokeStyle = '#fff'; g.lineWidth = 3; for (const y of [70, 97, 124, 151, 178]) { g.beginPath(); g.moveTo(66, y); g.lineTo(112, y); g.stroke(); }
    g.strokeStyle = '#38ff9c'; for (const q of [34, 66, 98]) { g.beginPath(); g.arc(262, 128, q, 0, 7); g.stroke(); }
    g.beginPath(); g.moveTo(262, 128); g.lineTo(330, 60); g.stroke();
    g.fillStyle = '#ff4a3a'; for (const [x, y] of [[288, 84], [230, 150], [300, 168]]) g.fillRect(x, y, 9, 9);
    g.font = '700 22px monospace'; ['MSL  6', 'SPD 912', 'ALT 24K', 'LOCK ON'].forEach((t, i) => { g.fillStyle = i === 3 ? '#ffcf3a' : '#8dffd0'; g.fillText(t, 384, 50 + i * 48); });
    return cv;
  })());
  screen.colorSpace = THREE.SRGBColorSpace;
  add(new RoundedBoxGeometry(0.176, 0.1, 0.04, 4, 0.012).rotateX(-0.3).translate(0, 0.055, -1.245), dark);
  add(new THREE.PlaneGeometry(0.15, 0.072).rotateX(-0.3).translate(0, 0.062, -1.2235), new THREE.MeshBasicMaterial({ map: screen, color: new THREE.Color(1.5, 1.5, 1.5) }));
  add(new THREE.SphereGeometry(1, 36, 18, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.093, 0.034, 0.105).translate(0, 0.103, -1.3), std(0x15181b, 0.95));
  add(new RoundedBoxGeometry(0.046, 0.026, 0.05, 4, 0.008).translate(0, 0.139, -1.27), dark);
  add(new THREE.PlaneGeometry(0.05, 0.046).rotateX(-0.55).translate(0, 0.17, -1.25), new THREE.MeshBasicMaterial({ color: 0x6affb8, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false }));
  const lamp = [0xff5a3a, 0x43ff9a, 0xffc93a].map((c) => new THREE.MeshBasicMaterial({ color: c }));
  for (const s of [-1, 1]) {
    add(new RoundedBoxGeometry(0.03, 0.04, 0.3, 3, 0.006).translate(s * 0.084, 0.012, -1.03), dark);
    for (let i = 0; i < 9; i++) add(new RoundedBoxGeometry(0.0055, 0.003, 0.0055, 2, 0.001).translate(s * (0.078 + (i % 2) * 0.011), 0.0335, -1.15 + i * 0.024), lamp[i % 3]);
  }
  add(new RoundedBoxGeometry(0.018, 0.034, 0.024, 4, 0.006).translate(-0.082, 0.045, -1.05), std(0x3a4046, 0.5));
  add(new RoundedBoxGeometry(0.112, 0.2, 0.036, 5, 0.014).rotateX(0.16).translate(0, 0.1, -0.852), std(0x3b4238, 0.9));
  for (const s of [-1, 1]) add(new RoundedBoxGeometry(0.014, 0.23, 0.05, 3, 0.005).rotateX(0.16).translate(s * 0.061, 0.105, -0.848), dark);
  add(new RoundedBoxGeometry(0.084, 0.066, 0.034, 5, 0.013).translate(0, 0.232, -0.83), dark);
  for (const x of [-0.021, 0.021]) add(new THREE.TorusGeometry(0.0125, 0.0036, 10, 24).translate(x, 0.276, -0.833), std(0xf2c21a, 0.5));
  const man = person(PILOT).clone();
  man.name = 'pilot';
  man.position.set(0, 0.012, -0.918);
  jet.add(man);
  const glass = new THREE.MeshPhysicalMaterial({ color: 0xc9b88e, roughness: 0.02, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.02, transparent: true, opacity: 0.13, envMapIntensity: 1.7, depthWrite: false });
  glass.userData.glass = true;
  add(new THREE.SphereGeometry(1, 64, 36, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.121, 0.262, 0.52).translate(0, 0.075, -0.98), glass);
  add(new THREE.TorusGeometry(1, 0.045, 10, 44, Math.PI).scale(0.102, 0.223, 0.15).translate(0, 0.075, -0.7), edge);
  add(loft([{ z: -0.72, w: 0.085, t: 0.17, b: 0.02, y: 0.12 }, { z: -0.45, w: 0.095, t: 0.125, b: 0.02, y: 0.12 }, { z: 0.1, w: 0.085, t: 0.09, b: 0.02, y: 0.12 }, { z: 0.8, w: 0.05, t: 0.05, b: 0.02, y: 0.11 }, { z: 1.2, w: 0.01, t: 0.01, b: 0.01, y: 0.1 }]), grey);

  const roundel = sticker(512, 256, roundelArt), flag = sticker(384, 256, flagArt);
  const word = sticker(1024, 160, (g, w, h) => { g.fillStyle = light ? '#2b333a' : '#dfe4e8'; g.font = '700 118px "Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('대한민국 공군', w / 2, h / 2 + 6); });
  const num = sticker(256, 128, (g, w, h) => { g.fillStyle = light ? '#2b333a' : '#dfe4e8'; g.font = '800 96px "Helvetica Neue",Arial,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('KF-21', w / 2, h / 2 + 4); });
  add(wrap(body.userData.point, 4.35, 3.1, -0.32, 0.2), word);
  add(wrap(body.userData.point, 3.1, 4.35, Math.PI + 0.32, Math.PI - 0.2), word);

  for (const s of [-1, 1]) {
    const duct = (k) => [
      { z: -0.6, x: s * 0.315, w: 0.112 * k, t: 0.1 * k, b: 0.165 * k, n: 5 }, { z: -0.2, x: s * 0.318, w: 0.118 * k, t: 0.118 * k, b: 0.165 * k, n: 4.5 }, { z: 0.35, x: s * 0.3, w: 0.13 * k, t: 0.13 * k, b: 0.155 * k, n: 3.6 },
      { z: 0.9, x: s * 0.22, w: 0.135 * k, t: 0.128 * k, b: 0.135 * k, n: 2.6 }, { z: 1.4, x: s * 0.15, w: 0.122 * k, t: 0.122 * k, b: 0.122 * k, n: 2 }];
    add(loft(duct(1), { rake: 0.55 }), grey);
    add(loft(duct(0.9).slice(0, 3), { rake: 0.55 }), black);
    add(wing([{ x: 0.1, y: 0.03, le: -1.12, ch: 2.05, th: 0.03 }, { x: 0.215, y: 0.03, le: -0.86, ch: 1.8, th: 0.034 }, { x: 0.33, y: 0.03, le: -0.42, ch: 1.37, th: 0.056 }, { x: 0.46, y: 0.028, le: -0.24, ch: 1.17, th: 0.055 }, { x: 1.27, y: 0.012, le: 0.5, ch: 0.37, th: 0.02 }, { x: 1.3, y: 0.012, le: 0.55, ch: 0.29, th: 0.008 }], s), grey);
    for (const [x0, x1, z0, z1] of [[0.45, 0.8, 0.79, 0.8], [0.84, 1.2, 0.78, 0.765]]) add(slab([[s * x0, z0], [s * x1, z1], [s * x1, z1 + 0.012], [s * x0, z0 + 0.012]], 0.024).translate(0, 0.021, 0), dark);
    add(wing([{ x: 0.24, y: 0, le: 0.98, ch: 0.62, th: 0.032 }, { x: 0.9, y: -0.01, le: 1.42, ch: 0.27, th: 0.014 }, { x: 0.92, y: -0.01, le: 1.46, ch: 0.2, th: 0.006 }], s), grey);
    add(new RoundedBoxGeometry(0.07, 0.08, 0.95, 4, 0.03).translate(s * 0.265, 0, 1.0), grey);
    const tail = new THREE.Group();
    tail.position.set(s * 0.285, 0.05, 0); tail.rotation.z = -s * 0.4;
    add(wing([{ x: 0, le: 0.46, ch: 0.82, th: 0.045 }, { x: 0.6, le: 0.95, ch: 0.4, th: 0.018 }, { x: 0.63, le: 1.0, ch: 0.3, th: 0.006 }]).rotateZ(Math.PI / 2), grey, tail);
    for (const d of [-1, 1]) {
      const f = add(new THREE.PlaneGeometry(0.2, 0.133).rotateY((d * Math.PI) / 2).translate(d * 0.0165, 0.4, 1.03), flag, tail);
      f.renderOrder = 1;
      add(new THREE.PlaneGeometry(0.2, 0.1).rotateY((d * Math.PI) / 2).translate(d * 0.0205, 0.24, 0.98), num, tail);
    }
    jet.add(tail);
    for (const d of [-1, 1]) add(new THREE.PlaneGeometry(0.4, 0.2).rotateX((-d * Math.PI) / 2).translate(s * 0.8, 0.02 + d * 0.026, 0.45), roundel);
    for (let i = 0; i < 18; i++) for (const [r, l, z, m, t] of [[0.108, 0.2, 1.5, metal, 0.12], [0.094, 0.13, 1.63, burnt, 0.2]])
      add(new THREE.BoxGeometry(0.036, 0.007, l).rotateX(t).translate(0, r, 0).rotateZ((i / 18) * Math.PI * 2).translate(s * 0.15, 0, z), m);
    add(new THREE.CylinderGeometry(0.1, 0.1, 0.2, 32, 1, true).rotateX(Math.PI / 2).translate(s * 0.15, 0, 1.48), burnt);
    add(new THREE.CircleGeometry(0.092, 28).translate(s * 0.15, 0, 1.45), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.5, 0.6) }));
    add(new THREE.SphereGeometry(0.014, 12, 10).translate(s * 1.3, 0.02, 0.56), new THREE.MeshBasicMaterial({ color: s < 0 ? new THREE.Color(4, 0.3, 0.2) : new THREE.Color(0.2, 4, 0.8) }));
    add(new RoundedBoxGeometry(0.03, 0.028, 0.5, 3, 0.01).translate(s * 1.315, 0.01, 0.66), edge);
    const tip = createMissile(); tip.scale.setScalar(0.82); tip.position.set(s * 1.362, 0.01, 0.6); jet.add(tip);
    for (const [x, z] of [[0.58, 0.3], [0.9, 0.48]]) add(new RoundedBoxGeometry(0.02, 0.09, 0.34, 3, 0.008).translate(s * x, -0.035, z), edge);
    const far = createMissile(); far.position.set(s * 0.9, -0.12, 0.44); jet.add(far);
    for (const z of [-0.12, 0.62]) { const m = createMissile(); m.scale.setScalar(0.9); m.position.set(s * 0.1, -0.165, z); jet.add(m); }
  }
  const stores = [-1, 1].map((s) => { const m = createMissile(); m.name = 'store'; m.scale.setScalar(1.15); m.position.set(s * 0.58, -0.13, 0.25); return m; });

  const fire = (r, g, b, opacity) => new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b), transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const outer = fire(1.6, 0.55, 0.15, 0.32), mid = fire(1.4, 0.8, 0.6, 0.4), core = fire(1.2, 1.7, 3, 0.7), knot = fire(3, 2.2, 1.4, 0.7);
  const plume = (r, l) => new THREE.LatheGeometry(new THREE.SplineCurve([V2(r * 0.9, 0), V2(r * 1.12, l * 0.16), V2(r * 0.72, l * 0.5), V2(0.001, l)]).getPoints(20).map((p) => V2(Math.max(0, p.x), p.y)), 24).rotateX(Math.PI / 2);
  const flames = [-1, 1].map((s) => {
    const f = new THREE.Group();
    f.name = 'flame'; f.position.set(s * 0.15, 0, 1.66);
    for (const [r, l, m] of [[0.1, 1.5, outer], [0.078, 1.1, mid], [0.05, 0.75, core]]) f.add(new THREE.Mesh(plume(r, l), m));
    for (let i = 0; i < 5; i++) f.add(new THREE.Mesh(new THREE.SphereGeometry(0.036 - i * 0.005, 14, 10).scale(1, 1, 1.5).translate(0, 0, 0.1 + i * 0.17), knot));
    return f;
  });
  jet.add(...stores, ...flames);
  return bake(jet, [man, ...stores, ...flames]);
}

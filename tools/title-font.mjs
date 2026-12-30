import { readFileSync, writeFileSync } from 'node:fs';
import { brotliCompressSync, constants } from 'node:zlib';

const at = (p) => new URL(`../${p}`, import.meta.url);
const src = readFileSync(at('tools/fonts/GmarketSansTTFBold.ttf')), T = {};
for (let i = 0; i < src.readUInt16BE(4); i++) {
  const p = 12 + 16 * i, o = src.readUInt32BE(p + 8);
  T[src.toString('latin1', p, p + 4)] = Buffer.from(src.subarray(o, o + src.readUInt32BE(p + 12)));
}
const words = ['public/index.html', 'public/404.html', 'public/app.js'].map((p) => readFileSync(at(p), 'utf8')).join('');
const want = new Set([...words].map((c) => c.codePointAt(0)).filter((c) => c > 126 && c < 0xffff));
for (let c = 32; c < 127; c++) want.add(c);

const cm = T.cmap, map = new Map();
for (let i = 0; i < cm.readUInt16BE(2); i++) {
  const o = cm.readUInt32BE(8 + 8 * i);
  if (cm.readUInt16BE(o) !== 4) continue;
  const n = cm.readUInt16BE(o + 6), u = (p) => cm.readUInt16BE(o + p);
  for (let s = 0; s < n; s += 2) {
    const end = u(14 + s), start = u(16 + n + s), delta = u(16 + 2 * n + s), r = 16 + 3 * n + s, off = u(r);
    for (let c = start; c <= end && c < 0xffff; c++) {
      let g = off ? u(r + off + 2 * (c - start)) : c;
      if (g || !off) g = (g + delta) & 0xffff;
      if (g && want.has(c)) map.set(c, g);
    }
  }
}
if (!map.size) throw new Error('cmap 형식 4를 찾지 못했어요');

const long = T.head.readInt16BE(50) === 1, count = T.maxp.readUInt16BE(4);
const loca = (g) => (long ? T.loca.readUInt32BE(4 * g) : 2 * T.loca.readUInt16BE(2 * g));
const keep = new Set([0]), todo = [...map.values()];
while (todo.length) {
  const g = todo.pop();
  if (keep.has(g)) continue;
  keep.add(g);
  const a = loca(g);
  if (loca(g + 1) === a || T.glyf.readInt16BE(a) >= 0) continue;
  for (let p = a + 10, flags = 32; flags & 32;) {
    flags = T.glyf.readUInt16BE(p); todo.push(T.glyf.readUInt16BE(p + 2));
    p += 4 + (flags & 1 ? 4 : 2) + (flags & 8 ? 2 : flags & 64 ? 4 : flags & 128 ? 8 : 0);
  }
}
const parts = [], newLoca = Buffer.alloc(4 * (count + 1)), wide = T.hhea.readUInt16BE(34);
let size = 0;
for (let g = 0; g < count; g++) {
  newLoca.writeUInt32BE(size, 4 * g);
  if (keep.has(g)) { const b = T.glyf.subarray(loca(g), loca(g + 1)), pad = Buffer.alloc(-b.length & 3); parts.push(b, pad); size += b.length + pad.length; }
  else if (g < wide) T.hmtx.writeUInt32BE(0, 4 * g);
}
newLoca.writeUInt32BE(size, 4 * count);
T.head.writeInt16BE(1, 50); T.head.writeUInt16BE(T.head.readUInt16BE(16) | 0x800, 16);

const cs = [...map].sort((a, b) => a[0] - b[0]).concat([[0xffff, 0]]), n = cs.length, cmap = Buffer.alloc(12 + 16 + 8 * n), log = Math.floor(Math.log2(n));
[0, 1, 3, 1, 0, 12, 4, 16 + 8 * n, 0, 2 * n, 2 << log, log, 2 * n - (2 << log)].forEach((v, i) => cmap.writeUInt16BE(v, 2 * i));
cs.forEach(([c, g], i) => {
  cmap.writeUInt16BE(c, 26 + 2 * i); cmap.writeUInt16BE(c, 28 + 2 * n + 2 * i);
  cmap.writeUInt16BE(c === 0xffff ? 1 : (g - c) & 0xffff, 28 + 4 * n + 2 * i);
});
const post = Buffer.from(T.post.subarray(0, 32)); post.writeUInt32BE(0x30000, 0);

const names = [[0, 'Copyright (c) 2019 eBay Korea Co., Ltd. Modified subset.'], [1, 'Chessmate Title'], [2, 'Bold'], [3, 'ChessmateTitle-Bold'], [4, 'Chessmate Title Bold'], [5, 'Version 1.000'], [6, 'ChessmateTitle-Bold'], [13, 'Licensed under the SIL Open Font License, Version 1.1.'], [14, 'https://scripts.sil.org/OFL']];
const texts = names.map(([, s]) => Buffer.from(s, 'utf16le').swap16()), name = Buffer.alloc(6 + 12 * names.length);
name.writeUInt16BE(names.length, 2); name.writeUInt16BE(name.length, 4);
let off = 0;
names.forEach(([id], i) => { [3, 1, 0x409, id, texts[i].length, off].forEach((v, k) => name.writeUInt16BE(v, 6 + 12 * i + 2 * k)); off += texts[i].length; });

const out = { cmap, head: T.head, hhea: T.hhea, hmtx: T.hmtx, maxp: T.maxp, name: Buffer.concat([name, ...texts]), 'OS/2': T['OS/2'], post, 'cvt ': T['cvt '], fpgm: T.fpgm, prep: T.prep, GPOS: T.GPOS, GDEF: T.GDEF, glyf: Buffer.concat(parts), loca: newLoca };
const base128 = (v) => { const b = [v & 127]; while (v >>>= 7) b.unshift((v & 127) | 128); return Buffer.from(b); };
const dir = Object.entries(out).flatMap(([t, b]) => [t === 'glyf' ? Buffer.from([0xca]) : t === 'loca' ? Buffer.from([0xcb]) : Buffer.from(`\x3f${t}`, 'latin1'), base128(b.length)]);
const all = Object.values(out), raw = Buffer.concat(all), packed = brotliCompressSync(raw, { params: { [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_FONT, [constants.BROTLI_PARAM_LGWIN]: 22 } });
const head = Buffer.alloc(48), body = Buffer.concat([...dir, packed]), tail = Buffer.alloc(-(48 + body.length) & 3);
head.write('wOF2', 0, 'latin1'); head.writeUInt32BE(0x10000, 4); head.writeUInt32BE(48 + body.length + tail.length, 8); head.writeUInt16BE(all.length, 12);
head.writeUInt32BE(12 + 16 * all.length + all.reduce((s, b) => s + ((b.length + 3) & ~3), 0), 16); head.writeUInt32BE(packed.length, 20); head.writeUInt16BE(1, 24);
writeFileSync(at('public/fonts/title.woff2'), Buffer.concat([head, body, tail]));
const missing = [...want].filter((c) => !map.has(c)).map((c) => String.fromCodePoint(c)).join('');
console.log(`글자 ${map.size}개, ${Math.round((48 + body.length) / 1024)}KB${missing ? `, 글꼴에 없는 글자: ${missing}` : ''}`);

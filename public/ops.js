import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LOOKS } from '/film.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createCommander, createOperator, flagSticker, emblemSticker, bake } from '/models.js';
import { play as sfx, mouth } from '/sound.js';
import { LINES } from '/voice.js';

const NAMES = { p: '폰', n: '나이트', b: '비숍', r: '룩', q: '퀸', k: '킹' }, GLYPH = { p: '♟', n: '♞', b: '♝', r: '♜', q: '♛', k: '♚' };
const L = THREE.MathUtils.lerp, S = THREE.MathUtils.smoothstep;
const back = (t) => { const k = Math.min(1, Math.max(0, t)) - 1; return 1 + 2.7 * k ** 3 + 1.7 * k * k; };
const jitter = (n) => { const v = Math.sin(n * 127.1) * 43758.5; return v - Math.floor(v); };
const SANS = '"Apple SD Gothic Neo","Malgun Gothic",sans-serif', MONO = 'ui-monospace,Menlo,Consolas,monospace';

const KOREA = [[124.4, 40.1], [125.0, 39.6], [125.4, 39.4], [125.1, 38.7], [124.7, 38.1], [125.3, 37.8], [126.1, 37.75], [126.6, 37.6], [126.7, 37.1], [126.2, 36.8], [126.5, 36.3], [126.6, 35.8], [126.4, 35.3], [126.2, 34.8], [126.5, 34.35], [127.2, 34.6], [127.7, 34.75], [128.5, 34.9], [129.1, 35.15], [129.45, 35.6], [129.5, 36.1], [129.4, 37.0], [128.9, 37.75], [128.35, 38.6], [127.6, 39.2], [127.5, 39.7], [128.2, 40.0], [129.1, 40.6], [129.75, 41.1], [129.7, 41.8], [130.65, 42.3], [130.0, 42.95], [129.0, 42.1], [128.1, 41.45], [127.0, 41.75], [126.3, 41.1], [125.0, 40.5]];
const MDL = [[126.6, 37.85], [126.95, 38.1], [127.5, 38.3], [128.0, 38.35], [128.36, 38.6]];
function paintKorea(g, w, h, light) {
  const k = h / 10.6, X = (lon) => w / 2 + (lon - 127.7) * k * 0.8, Y = (lat) => h / 2 - (lat - 38.05) * k;
  const line = (list, close) => { g.beginPath(); list.forEach(([a, b], i) => g[i ? 'lineTo' : 'moveTo'](X(a), Y(b))); if (close) g.closePath(); };
  g.fillStyle = light ? '#a9cfe0' : '#06202b'; g.fillRect(0, 0, w, h);
  g.lineJoin = 'round';
  line(KOREA, true); g.fillStyle = light ? '#e4e6da' : '#123c42'; g.fill(); g.strokeStyle = light ? '#5b7f8f' : '#3aa7b8'; g.lineWidth = 3; g.stroke();
  g.save(); line(KOREA, true); g.clip();
  g.beginPath(); g.moveTo(0, h); g.lineTo(0, Y(37.7)); for (const [a, b] of MDL) g.lineTo(X(a), Y(b)); g.lineTo(w, Y(38.6)); g.lineTo(w, h); g.fillStyle = light ? '#9fd486' : '#1d6350'; g.fill();
  g.globalAlpha = 0.35; g.lineWidth = 1.5;
  for (let i = 0; i < 70; i++) { const a = 126 + ((i * 0.618) % 1) * 3.6, b = 34.4 + ((i * 0.381) % 1) * 7.8; g.strokeStyle = i % 3 ? (light ? '#6c9c5a' : '#4db39a') : '#d08a4a'; g.beginPath(); g.moveTo(X(a), Y(b)); g.quadraticCurveTo(X(a + 0.4), Y(b + 0.35), X(a + 0.25 + (i % 5) * 0.16), Y(b - 0.5)); g.stroke(); }
  g.restore();
  g.fillStyle = light ? '#9fd486' : '#1d6350';
  for (const [a, b, rx, ry] of [[126.55, 33.38, 0.42, 0.19], [130.87, 37.5, 0.09, 0.07], [131.6, 37.24, 0.05, 0.04]]) { g.beginPath(); g.ellipse(X(a), Y(b), rx * k * 0.8, ry * k, 0, 0, 7); g.fill(); }
  g.strokeStyle = '#e0412f'; g.lineWidth = 4; g.setLineDash([12, 7]); line(MDL); g.stroke(); g.setLineDash([]);
  g.strokeStyle = light ? '#23292c' : '#8fe6ef'; g.lineWidth = 2.5;
  for (const d of [0.32, 0.5, 0.68]) { line(MDL.map(([a, b]) => [a + d * 0.25, b - d])); g.stroke(); }
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 ${h * 0.026}px ${SANS}`;
  for (const [n, a, b] of [['서울', 126.98, 37.55], ['대전', 127.4, 36.35], ['대구', 128.6, 35.87], ['부산', 129.05, 35.2], ['광주', 126.85, 35.15], ['강릉', 128.85, 37.7], ['제주', 126.55, 33.0], ['독도', 131.6, 36.95]]) {
    g.fillStyle = '#d6322a'; g.beginPath(); g.arc(X(a), Y(b), 3.4, 0, 7); g.fill(); g.fillStyle = light ? '#1c2a2e' : '#c8f4f8'; g.fillText(n, X(a), Y(b) + h * 0.026);
  }
  for (const [a, b] of [[126.7, 37.2], [127.5, 37.75], [128.2, 37.9], [127.0, 36.7], [128.3, 36.3]]) {
    const x = X(a), y = Y(b), u = h * 0.017; g.fillStyle = '#c7f03a'; g.fillRect(x - u * 1.3, y - u, u * 2.6, u * 2); g.strokeStyle = '#17210a'; g.lineWidth = 2; g.strokeRect(x - u * 1.3, y - u, u * 2.6, u * 2);
    g.beginPath(); g.moveTo(x - u * 0.8, y); g.lineTo(x, y - u * 0.5); g.lineTo(x + u * 0.8, y); g.stroke();
  }
}
const picture = (w, h, draw) => {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; draw(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
};

export async function createOps(environment, pause = async () => {}) {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(40, 1, 0.05, 40);
  scene.background = new THREE.Color(0x05070a);
  scene.environment = environment;
  scene.environmentIntensity = 0.2;
  scene.fog = new THREE.FogExp2(0x16303c, 0.034);
  const cache = {};
  const std = (color, roughness = 0.6, metalness = 0.1) => (cache[[color, roughness, metalness]] ??= new THREE.MeshStandardMaterial({ color, roughness, metalness }));
  const glowing = (map, k) => new THREE.MeshBasicMaterial({ map, color: new THREE.Color(k, k, k) });
  const lit = (color, k = 1) => (cache[`lit${color},${k}`] ??= new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k) }));
  const fixed = new THREE.Group();
  const add = (geo, m, x = 0, y = 0, z = 0, p = fixed) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); p.add(o); return o; };
  const boxes = {};
  const box = (w, h, d, r = 0.02) => (boxes[[w, h, d, r]] ??= new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.1, h / 2.1, d / 2.1))).clone();
  const black = std(0x0b0d0f, 0.5, 0.2), trim = std(0x15191d, 0.55, 0.3), wood = std(0xb98350, 0.6), white = std(0xd3d5cf, 0.55), blue = std(0x4a77b8, 0.7), steel = std(0x7d868c, 0.35, 0.8);

  const carpet = picture(256, 256, (g) => { g.fillStyle = '#294468'; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 5000; i++) { g.fillStyle = i % 2 ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.12)'; g.fillRect((i * 97) % 256, (i * 57.3) % 256, 2, 2); } });
  carpet.wrapS = carpet.wrapT = THREE.RepeatWrapping; carpet.repeat.set(9, 9);
  add(new THREE.PlaneGeometry(15, 13).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: carpet, roughness: 0.96 }));
  const tiles = picture(512, 512, (t) => { t.fillStyle = '#6d7276'; t.fillRect(0, 0, 512, 512); for (let i = 0; i < 9000; i++) { t.fillStyle = i % 2 ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.16)'; t.fillRect((i * 97.7) % 512, (i * 57.3) % 512, 2, 2); } t.strokeStyle = '#2b2f33'; t.lineWidth = 7; t.strokeRect(0, 0, 512, 512); t.strokeStyle = 'rgba(255,255,255,.25)'; t.lineWidth = 2; t.strokeRect(5, 5, 502, 502); });
  tiles.wrapS = tiles.wrapT = THREE.RepeatWrapping; tiles.repeat.set(20, 17);
  add(new THREE.PlaneGeometry(15, 13).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ map: tiles, roughness: 0.95 }), 0, 4.75, 0);
  add(new THREE.PlaneGeometry(15, 4.75), black, 0, 2.375, -4.75);
  const panel = picture(256, 64, (t) => { const q = t.createLinearGradient(0, 0, 0, 64); q.addColorStop(0, '#cfd6da'); q.addColorStop(0.5, '#ffffff'); q.addColorStop(1, '#cfd6da'); t.fillStyle = q; t.fillRect(0, 0, 256, 64); t.strokeStyle = 'rgba(90,105,115,.35)'; for (let x = 0; x <= 256; x += 16) { t.beginPath(); t.moveTo(x, 0); t.lineTo(x, 64); t.stroke(); } });
  const lamp = glowing(panel, 1.55), frameM = std(0xc9ced0, 0.45, 0.4);
  for (const z of [-2.55, -0.05, 2.45, 4.6]) for (const x of [-4.6, -1.55, 1.55, 4.6]) {
    add(new THREE.PlaneGeometry(1.46, 0.36).rotateX(Math.PI / 2), lamp, x, 4.728, z);
    for (const [w, d, dx, dz] of [[1.56, 0.05, 0, 0.2], [1.56, 0.05, 0, -0.2], [0.05, 0.45, 0.755, 0], [0.05, 0.45, -0.755, 0]]) add(box(w, 0.045, d, 0.01), frameM, x + dx, 4.73, z + dz);
  }
  for (const x of [-5.4, -3.1, 0, 3.1, 5.4]) for (const z of [-3.6, 1.2]) { add(new THREE.TorusGeometry(0.1, 0.018, 10, 28).rotateX(Math.PI / 2), frameM, x, 4.735, z); add(new THREE.CircleGeometry(0.09, 24).rotateX(Math.PI / 2), lit(0xfff0d4, 1.9), x, 4.732, z); }
  add(box(13.8, 0.24, 0.55, 0.03), trim, 0, 4.63, -4.45); add(new THREE.BoxGeometry(12.8, 0.02, 0.03), lit(0x67c8ff, 1.7), 0, 4.505, -4.2);
  add(box(13.8, 0.44, 0.34, 0.03), trim, 0, 0.22, -4.55); add(new THREE.BoxGeometry(12.8, 0.016, 0.02), lit(0x3f9fe0, 1.3), 0, 0.452, -4.38);
  const wash = picture(1024, 320, (t) => {
    t.fillStyle = '#a79f8c'; t.fillRect(0, 0, 1024, 320);
    for (let i = 0; i < 7; i++) { const q = t.createRadialGradient(80 + i * 144, -20, 10, 80 + i * 144, 60, 230); q.addColorStop(0, 'rgba(255,240,205,.62)'); q.addColorStop(1, 'rgba(255,240,205,0)'); t.fillStyle = q; t.fillRect(0, 0, 1024, 320); }
    const d = t.createLinearGradient(0, 180, 0, 320); d.addColorStop(0, 'rgba(40,30,20,0)'); d.addColorStop(1, 'rgba(40,30,20,.4)'); t.fillStyle = d; t.fillRect(0, 0, 1024, 320);
    for (let i = 0; i < 6000; i++) { t.fillStyle = i % 2 ? 'rgba(255,255,255,.035)' : 'rgba(0,0,0,.04)'; t.fillRect((i * 97.7) % 1024, (i * 57.3) % 320, 2, 2); }
  });
  add(new THREE.PlaneGeometry(15, 4.75).rotateY(Math.PI), new THREE.MeshStandardMaterial({ map: wash, roughness: 0.92 }), 0, 2.375, 5.8);
  const slat = std(0x7a5233, 0.55), slatDark = std(0x3a2718, 0.8);
  add(new THREE.PlaneGeometry(13.8, 1.3).rotateY(Math.PI), slatDark, 0, 0.65, 5.79);
  for (let i = 0; i < 92; i++) add(box(0.1, 1.24, 0.05, 0.012), slat, -6.82 + i * 0.15, 0.66, 5.77);
  add(box(13.8, 0.06, 0.1), wood, 0, 1.32, 5.75); add(box(13.8, 0.1, 0.07), slatDark, 0, 0.05, 5.76);
  const felt = std(0x4b545d, 0.97), feltDark = std(0x333b43, 0.97);
  for (const s of [-1, 1]) {
    add(new THREE.PlaneGeometry(13, 4.75).rotateY(-s * Math.PI / 2), std(0x23282d, 0.9), s * 6.9, 2.375, 0);
    for (let i = 0; i < 9; i++) for (let j = 0; j < 3; j++) add(box(0.07, 1.36, 1.14, 0.03), (i + j) % 3 ? felt : feltDark, s * 6.86, 0.85 + j * 1.43, -4.1 + i * 1.2);
    for (const y of [1.565, 2.995]) add(new THREE.BoxGeometry(0.02, 0.014, 10.6), lit(0x58b7f0, 0.9), s * 6.84, y, 0.6);
  }
  await pause();
  add(new THREE.CylinderGeometry(0.02, 0.02, 2.06, 18).rotateZ(Math.PI / 2), std(0xd8b45c, 0.3, 0.85), -1.25, 3.5, 5.52); for (const e of [-1, 1]) add(new THREE.SphereGeometry(0.04, 20, 14), std(0xe8c566, 0.25, 0.9), -1.25 + e * 1.05, 3.5, 5.52);
  add(new THREE.PlaneGeometry(1.5, 0.75).rotateY(Math.PI), emblemSticker(), 1.05, 2.95, 5.75);
  const sign = picture(1024, 160, (g) => { g.fillStyle = '#16305f'; g.fillRect(0, 0, 1024, 160); g.strokeStyle = '#d6b45a'; g.lineWidth = 8; g.strokeRect(10, 10, 1004, 140); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `900 82px ${SANS}`; g.fillText('하늘은 우리가 지킨다', 512, 86); });
  add(new THREE.PlaneGeometry(3.2, 0.5).rotateY(Math.PI), new THREE.MeshStandardMaterial({ map: sign, roughness: 0.7 }), 0, 3.95, 5.74);
  const banner = picture(480, 320, (t) => { t.fillStyle = '#1c3f86'; t.fillRect(0, 0, 480, 320); t.strokeStyle = '#e0bd5c'; t.lineWidth = 14; t.strokeRect(7, 7, 466, 306); t.fillStyle = '#fff'; t.font = `900 62px ${SANS}`; t.textAlign = 'center'; t.fillText('대한민국 공군', 240, 262); t.font = `900 120px ${SANS}`; t.fillStyle = '#e9c96a'; t.fillText('★', 240, 180); });
  const wind = { value: 0 };
  const WAVE = `uniform float wind, gust, hang;
    vec3 wave(vec2 q){ float u=clamp(q.x/1.05+.5,0.,1.), v=.5-q.y/.72, t=wind+gust, a=mix(pow(u,.75),.1+.9*v,hang), p=u*8.5-t*5.4+v*1.2, g=.8+.2*sin(t*.9);
      return vec3(-u*(.93+.03*sin(t*1.3))-a*.03*cos(p), -v*.72-u*u*(.2+.05*sin(t*1.7))*(1.-hang)+(1.-hang)*a*.025*sin(p*.9+1.), a*g*(.085*sin(p)+.03*sin(u*16.-t*8.7+v*3.)+.03*sin(u*3.-t*1.9))); }`;
  const cloth = (m, x, z, hang = 0) => {
    m.onBeforeCompile = (sh) => {
      sh.uniforms.wind = wind; sh.uniforms.gust = { value: x * 3.1 }; sh.uniforms.hang = { value: hang };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + WAVE)
        .replace('#include <beginnormal_vertex>', 'vec2 e=vec2(.008,0.); vec3 objectNormal=normalize(cross(wave(position.xy+e)-wave(position.xy-e),wave(position.xy+e.yx)-wave(position.xy-e.yx)));')
        .replace('#include <begin_vertex>', 'vec3 transformed=wave(position.xy);');
    };
    const q = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 0.72, 56, 24), m);
    q.position.set(x, 2.52, z); q.frustumCulled = false; q.receiveShadow = true; scene.add(q);
    if (hang) { q.position.y = 3.5; q.scale.set(1.94, 1.67, 1); return; }
    add(new THREE.CylinderGeometry(0.018, 0.018, 2.5, 18), std(0xd8b45c, 0.3, 0.85), x + 0.012, 1.31, z); add(new THREE.SphereGeometry(0.045, 20, 14), std(0xe8c566, 0.25, 0.9), x + 0.012, 2.59, z);
    add(new THREE.LatheGeometry([[0, 0.07], [0.05, 0.07], [0.07, 0.045], [0.19, 0.03], [0.2, 0]].map(([a, b]) => new THREE.Vector2(a, b)), 36), std(0xd8b45c, 0.35, 0.8), x + 0.012, 0, z);
  };
  const flagCloth = flagSticker().clone(); flagCloth.side = THREE.DoubleSide; flagCloth.polygonOffset = false;
  cloth(flagCloth, 2.55, 5.25); cloth(flagCloth.clone(), -0.35, 5.52, 1); cloth(new THREE.MeshStandardMaterial({ map: banner, roughness: 0.75, side: THREE.DoubleSide }), -2.65, 5.25);
  const dial = picture(256, 256, (t) => { t.fillStyle = '#f6f5ef'; t.beginPath(); t.arc(128, 128, 126, 0, 7); t.fill(); t.translate(128, 128); t.fillStyle = '#1b1f22'; t.font = `800 30px ${SANS}`; t.textAlign = 'center'; t.textBaseline = 'middle'; for (let i = 1; i <= 12; i++) t.fillText(i, 92 * Math.sin(i * Math.PI / 6), -92 * Math.cos(i * Math.PI / 6)); const d = new Date(); for (const [a, l, w] of [[(d.getHours() % 12 + d.getMinutes() / 60) / 12, 56, 9], [d.getMinutes() / 60, 84, 6]]) { t.save(); t.rotate(a * Math.PI * 2); t.fillRect(-w / 2, -l, w, l + 12); t.restore(); } });
  add(new THREE.CircleGeometry(0.25, 40).rotateY(Math.PI), new THREE.MeshStandardMaterial({ map: dial, roughness: 0.4 }), -3.75, 3.3, 5.73); add(new THREE.TorusGeometry(0.26, 0.025, 14, 48), black, -3.75, 3.3, 5.74);
  add(box(1.05, 2.15, 0.08), wood, 3.9, 1.075, 5.76); add(new THREE.SphereGeometry(0.04, 16, 12), steel, 3.5, 1.05, 5.68);
  const exit = picture(256, 96, (g) => { g.fillStyle = '#0a8a4a'; g.fillRect(0, 0, 256, 96); g.fillStyle = '#fff'; g.font = `900 56px ${SANS}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('비상구', 128, 52); });
  add(new THREE.PlaneGeometry(0.5, 0.19).rotateY(Math.PI), glowing(exit, 1.2), 3.9, 2.4, 5.72);

  await pause();
  const W = 1280, H = 640, cv = document.createElement('canvas');
  cv.width = W * 1.5; cv.height = H * 1.5;
  const g = cv.getContext('2d'), tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; g.scale(1.5, 1.5);
  const backdrop = document.createElement('canvas'); backdrop.width = W; backdrop.height = H;
  { const b = backdrop.getContext('2d'); b.fillStyle = '#04141c'; b.fillRect(0, 0, W, H); b.globalAlpha = 0.5; b.save(); b.translate(560, -170); b.scale(1.5, 1.5); paintKorea(b, 480, 640, false); b.restore(); b.globalAlpha = 1; b.fillStyle = 'rgba(3,16,23,.62)'; b.fillRect(0, 0, W, H); }
  const table = picture(560, 640, (t) => {
    t.fillStyle = '#04060a'; t.fillRect(0, 0, 560, 640);
    t.font = `700 25px ${SANS}`; t.fillStyle = '#9fb7d8'; t.textBaseline = 'middle'; ['기지', '풍향/풍속', '상층풍', '기온'].forEach((n, i) => t.fillText(n, [22, 128, 292, 450][i], 26));
    ['서울', '수원', '원주', '강릉', '충주', '서산', '청주', '대구', '포항', '예천', '사천', '김해', '광주', '군산', '제주'].forEach((n, i) => {
      const y = 66 + i * 39, r = (k) => Math.floor(jitter(i * 7 + k) * 100) / 100;
      if (i % 4 > 1) { t.fillStyle = '#0c1c3a'; t.fillRect(0, y - 19, 560, 39); }
      t.fillStyle = '#eef3f8'; t.font = `600 25px ${SANS}`; t.fillText(n, 22, y);
      t.font = `600 26px ${MONO}`; t.fillText(`${1 + Math.floor(r(1) * 7)}/${String(10 * Math.floor(r(2) * 20)).padStart(3, '0')}`, 128, y); t.fillText(`${4 + Math.floor(r(3) * 4)}/${150 + 10 * Math.floor(r(4) * 6)}`, 292, y); t.fillText((18 + r(5) * 8).toFixed(1), 450, y);
    });
  });
  const korea = picture(560, 640, (t, w, h) => paintKorea(t, w, h, true));
  add(box(12.6, 3.5, 0.14, 0.04), black, 0, 2.3, -4.6);
  const main = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 3.2), new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(1.35, 1.35, 1.35) }));
  main.position.set(0, 2.3, -4.5); scene.add(main);
  add(new THREE.PlaneGeometry(2.8, 3.2), glowing(table, 1.15), -4.72, 2.3, -4.5);
  add(new THREE.PlaneGeometry(2.8, 3.2), glowing(korea, 0.95), 4.72, 2.3, -4.5);
  for (const x of [-5.42, -4.02, -1.6, 0, 1.6, 4.02, 5.42]) add(new THREE.BoxGeometry(Math.abs(x) > 2 || x === 0 ? 0.008 : 0.008, 3.2, 0.004), black, x, 2.3, -4.496);
  for (const [w, x] of [[2.8, -4.72], [6.4, 0], [2.8, 4.72]]) add(new THREE.BoxGeometry(w, 0.008, 0.004), black, x, 2.3, -4.496);
  const setClocks = (t) => {
    t.fillStyle = '#050505'; t.fillRect(0, 0, 1280, 72); t.textBaseline = 'middle';
    [['서울', 'Asia/Seoul'], ['ZULU', 'UTC'], ['워싱턴', 'America/New_York'], ['괌', 'Pacific/Guam']].forEach(([a, timeZone], i) => {
      t.font = `700 30px ${SANS}`; t.fillStyle = '#d8dde0'; t.fillText(a, 40 + i * 320, 38);
      t.font = `800 44px ${MONO}`; t.fillStyle = '#ff4a36'; t.fillText(new Date().toLocaleTimeString('en-GB', { timeZone, hour: '2-digit', minute: '2-digit' }), 150 + i * 320, 39);
    });
  };
  const clocks = picture(1280, 72, setClocks);
  add(new THREE.PlaneGeometry(6.4, 0.34), glowing(clocks, 1.2), 0, 4.26, -4.6);

  await pause();
  const doc = picture(320, 200, (t) => { t.fillStyle = '#e9edf0'; t.fillRect(0, 0, 320, 200); t.fillStyle = '#23427c'; t.fillRect(0, 0, 320, 22); for (let i = 0; i < 13; i++) { t.fillStyle = i % 4 ? '#7b858d' : '#2c3a48'; t.fillRect(18 + (i % 3) * 5, 36 + i * 12, 120 + ((i * 61) % 150), 5); } });
  const radar = picture(320, 200, (t) => { t.fillStyle = '#031712'; t.fillRect(0, 0, 320, 200); t.strokeStyle = '#2fd48e'; t.lineWidth = 2; for (const r of [28, 56, 84]) { t.beginPath(); t.arc(110, 100, r, 0, 7); t.stroke(); } t.beginPath(); t.moveTo(110, 100); t.lineTo(166, 42); t.stroke(); t.fillStyle = '#ffd24a'; for (const [x, y] of [[132, 66], [80, 124], [150, 120]]) t.fillRect(x, y, 6, 6); for (let i = 0; i < 12; i++) { t.fillStyle = i % 3 ? '#1f8f86' : '#9df5cf'; t.fillRect(214, 20 + i * 14, 34 + ((i * 37) % 56), 6); } });
  const sheets = [korea, doc, radar].map((t) => glowing(t, 1.05));
  const phoneTape = std(0xf2d21a, 0.6), lcd = lit(0x9fc7d8, 0.9);
  function phone(p, x, y, z, turn = 0) {
    const f = new THREE.Group(); f.position.set(x, y, z); f.rotation.y = turn; p.add(f);
    const body = new THREE.Group(); body.rotation.x = 0.5; body.position.y = 0.05; f.add(body);
    add(box(0.21, 0.035, 0.2, 0.01), black, 0, 0, 0, body); add(new THREE.BoxGeometry(0.09, 0.004, 0.05), lcd, 0.035, 0.019, -0.06, body);
    for (let i = 0; i < 12; i++) add(box(0.016, 0.008, 0.013, 0.003), steel, 0.01 + (i % 3) * 0.026, 0.02, -0.012 + Math.floor(i / 3) * 0.021, body);
    add(box(0.045, 0.035, 0.2, 0.015), black, -0.075, 0.034, 0, body); add(new THREE.BoxGeometry(0.02, 0.003, 0.12), phoneTape, -0.075, 0.053, 0, body);
  }
  const keys = picture(512, 160, (t) => { t.fillStyle = '#15181b'; t.fillRect(0, 0, 512, 160); for (let r = 0; r < 5; r++) for (let i = 0; i < 17; i++) { if (r === 4 && i > 3 && i < 10) continue; t.fillStyle = '#3a4046'; t.beginPath(); t.roundRect(8 + i * 29.4, 7 + r * 30, 25, 26, 5); t.fill(); t.fillStyle = '#c9d0d5'; t.fillRect(15 + i * 29.4, 13 + r * 30, 7, 7); } t.fillStyle = '#3a4046'; t.beginPath(); t.roundRect(125, 127, 172, 26, 5); t.fill(); });
  const keyM = new THREE.MeshStandardMaterial({ map: keys, roughness: 0.65 });
  const memo = picture(210, 290, (t) => { t.fillStyle = '#f4f4ee'; t.fillRect(0, 0, 210, 290); t.fillStyle = '#1c2733'; t.font = `800 19px ${SANS}`; t.fillText('작전 상황 보고', 40, 36); for (let i = 0; i < 17; i++) { t.fillStyle = i % 5 ? '#8a9198' : '#434b53'; t.fillRect(20, 58 + i * 13, 90 + ((i * 47) % 80), 4); } t.strokeStyle = '#c33'; t.lineWidth = 3; t.beginPath(); t.arc(170, 255, 16, 0, 7); t.stroke(); });
  const memoM = new THREE.MeshStandardMaterial({ map: memo, roughness: 0.9 });
  const ROLES = ['방공통제', '표적처리', '기상', '정보', '작전', '통신', '전자전'];
  const plate = (n) => new THREE.MeshStandardMaterial({ map: picture(256, 64, (t) => { t.fillStyle = '#10264f'; t.fillRect(0, 0, 256, 64); t.strokeStyle = '#d6b45a'; t.lineWidth = 4; t.strokeRect(4, 4, 248, 56); t.fillStyle = '#fff'; t.font = `900 36px ${SANS}`; t.textAlign = 'center'; t.textBaseline = 'middle'; t.fillText(ROLES[n % 7], 128, 35); }), roughness: 0.5 });
  function monitor(p, x, z, turn, sheet, y = 1.09) {
    const m = new THREE.Group(); m.position.set(x, y, z); m.rotation.set(-0.06, turn, 0); p.add(m);
    add(box(0.63, 0.385, 0.022, 0.01), black, 0, 0, 0, m); add(box(0.4, 0.25, 0.035, 0.015), trim, 0, 0, -0.022, m); add(new THREE.PlaneGeometry(0.606, 0.345), sheets[sheet], 0, 0.009, 0.0118, m);
    add(new THREE.CircleGeometry(0.004, 10), lit(0x59ff9a, 1.6), 0.28, -0.179, 0.0118, m);
    add(new THREE.CylinderGeometry(0.018, 0.022, 0.24, 18), steel, 0, -0.2, -0.035, m); add(new THREE.CylinderGeometry(0.115, 0.125, 0.014, 36), black, 0, -0.312, -0.01, m);
  }
  function chair(c) {
    const bend = (geo, k) => { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) - k * p.getX(i) ** 2 - 0.35 * p.getY(i) ** 2); geo.computeVertexNormals(); return geo; };
    const seat = new RoundedBoxGeometry(0.52, 0.085, 0.5, 5, 0.04); add(seat, black, 0, 0.475, 0.02, c); add(box(0.4, 0.03, 0.36), trim, 0, 0.42, 0.02, c);
    const shell = new THREE.BoxGeometry(0.46, 0.56, 0.035, 18, 22, 1); add(bend(shell, 0.75), trim, 0, 0.86, 0.29, c);
    for (let i = 0; i < 13; i++) add(bend(new THREE.BoxGeometry(0.4, 0.007, 0.008, 14, 1, 1).translate(0, -0.24 + i * 0.04, 0), 0.75), std(0x2d343a, 0.8), 0, 0.86, 0.311, c);
    add(box(0.07, 0.42, 0.04, 0.015), steel, 0, 0.68, 0.325, c);
    for (const s of [-1, 1]) { add(box(0.035, 0.2, 0.05, 0.012), black, s * 0.285, 0.57, 0.07, c); add(box(0.07, 0.028, 0.27, 0.013), black, s * 0.285, 0.68, 0.04, c); }
    add(new THREE.CylinderGeometry(0.027, 0.027, 0.3, 18), steel, 0, 0.27, 0.02, c); add(new THREE.CylinderGeometry(0.045, 0.05, 0.12, 18), black, 0, 0.16, 0.02, c);
    for (let i = 0; i < 5; i++) { add(box(0.31, 0.028, 0.045, 0.012).translate(0.155, 0, 0).rotateZ(-0.09).rotateY(i * 1.257), black, 0, 0.115, 0.02, c); add(new THREE.TorusGeometry(0.02, 0.014, 10, 18).rotateY(i * 1.1).translate(0.3 * Math.cos(i * 1.257), 0.034, 0.02 - 0.3 * Math.sin(i * 1.257)), black, 0, 0, 0, c); }
  }
  const staff = [], kinds = [createOperator(0), createOperator(1)], used = [0, 0];
  let serial = 0;
  function station(x, z, turn, kind) {
    const n = serial++, d = new THREE.Group(); d.position.set(x, 0, z); d.rotation.y = turn; fixed.add(d);
    add(box(1.95, 0.045, 0.78, 0.015), white, 0, 0.755, 0, d); add(box(1.95, 0.74, 0.05), white, 0, 0.37, -0.33, d); add(box(1.955, 0.014, 0.79, 0.006), std(0x3b4147, 0.5), 0, 0.728, 0, d); add(box(0.4, 0.56, 0.5, 0.015), std(0xbfc3c1, 0.5), 0.7, 0.32, 0.05, d); for (let i = 0; i < 3; i++) { add(box(0.36, 0.165, 0.02, 0.008), white, 0.7, 0.13 + i * 0.185, 0.305, d); add(box(0.12, 0.014, 0.02, 0.006), steel, 0.7, 0.18 + i * 0.185, 0.322, d); }
    add(box(0.36, 0.092, 0.02, 0.006), steel, -0.62, 1.165, -0.37, d); add(new THREE.PlaneGeometry(0.34, 0.08), plate(n), -0.62, 1.166, -0.359, d);
    add(box(1.95, 0.34, 0.045), blue, 0, 0.93, -0.38, d); add(box(1.97, 0.03, 0.07), steel, 0, 1.11, -0.38, d);
    for (const s of [-1, 1]) add(box(0.05, 0.74, 0.7), white, s * 0.94, 0.37, 0, d);
    monitor(d, -0.34, -0.12, 0.2, n % 3); monitor(d, 0.34, -0.12, -0.2, (n + 1) % 3);
    add(box(0.42, 0.018, 0.14, 0.006), black, 0, 0.79, 0.22, d); add(new THREE.PlaneGeometry(0.405, 0.128).rotateX(-Math.PI / 2), keyM, 0, 0.8, 0.22, d); add(box(0.2, 0.004, 0.18, 0.002), std(0x1a2f55, 0.9), 0.32, 0.78, 0.24, d);
    add(new THREE.SphereGeometry(1, 16, 10).scale(0.026, 0.014, 0.042), black, 0.3, 0.785, 0.24, d); phone(d, -0.78, 0.785, 0.1, 0.35);
    for (let i = 0; i < 3; i++) add(new THREE.PlaneGeometry(0.21, 0.29).rotateX(-Math.PI / 2).rotateY(0.15 * i - 0.2), memoM, 0.62, 0.78 + i * 0.0025, 0.18, d);
    if (n % 2) { add(new THREE.CylinderGeometry(0.036, 0.036, 0.23, 20), std(0x24395e, 0.35, 0.5), 0.84, 0.893, -0.06, d); add(new THREE.CylinderGeometry(0.03, 0.036, 0.05, 20), black, 0.84, 1.03, -0.06, d); } else { add(new THREE.CylinderGeometry(0.032, 0.032, 0.12, 18), std(0xdfeef5, 0.2), 0.84, 0.84, -0.06, d); add(new THREE.CylinderGeometry(0.009, 0.012, 0.05, 12), std(0x3f86d8, 0.5), 0.84, 0.925, -0.06, d); }
    const c = new THREE.Group(); c.position.set(x + Math.sin(turn) * 0.72, 0, z + Math.cos(turn) * 0.72); c.rotation.y = turn; fixed.add(c);
    chair(c);
    const man = used[kind]++ ? kinds[kind].clone() : kinds[kind];
    man.scale.setScalar(kind ? 2.9 : 3.1); man.position.set(c.position.x, 0.62, c.position.z); man.rotation.y = turn; scene.add(man); staff.push(man);
  }
  for (const a of [[-3.35, -2.1, 0.2, 0], [-1.25, -2.3, 0.06, 1], [1.25, -2.3, -0.06, 0], [3.35, -2.1, -0.2, 0], [-3.5, 1.75, 0.14, 0], [-1.35, 2.1, 0.05, 0], [3.3, 1.5, -0.14, 1]]) { station(...a); await pause(); }
  add(box(0.7, 0.8, 0.5, 0.03), std(0x20262c, 0.5, 0.3), 0.84, 0.44, 0.2); add(box(0.62, 0.6, 0.03, 0.02), slat, 0.84, 0.47, 0.455); add(box(0.74, 0.05, 0.56, 0.02), std(0x9a9d9b, 0.85, 0), 0.84, 0.855, 0.2);
  add(new THREE.BoxGeometry(0.62, 0.012, 0.012), lit(0x59b8f2, 1.5), 0.84, 0.815, 0.462); add(box(0.64, 0.06, 0.44), black, 0.84, 0.03, 0.2);
  add(new THREE.PlaneGeometry(0.4, 0.2), emblemSticker(), 0.84, 0.52, 0.473);
  phone(fixed, 0.66, 0.88, 0.16, 0.1); phone(fixed, 0.97, 0.88, 0.16, -0.1); add(new THREE.PlaneGeometry(0.15, 0.21).rotateX(-Math.PI / 2).rotateY(0.2), memoM, 0.82, 0.883, 0.35);

  const boss = createCommander();
  boss.scale.setScalar(3.1); boss.position.set(0, 1.03, 0.55);
  await pause();
  scene.add(boss, bake(fixed, []));
  await pause();
  const crew = [...staff, boss].map((m) => {
    const o = { m, y: m.position.y, lids: [] };
    m.traverse((c) => { if (c.name === 'lid') o.lids.push(c); if (c.name === 'head') o.head = c; if (c.name === 'arm') o.arm = c; if (c.name === 'face') o.face = c; });
    return o;
  }), chief = crew.at(-1);

  scene.add(new THREE.HemisphereLight(0xb9d6ee, 0x2a2622, 0.36));
  const glow = new THREE.PointLight(0x74c4ff, 34, 11, 1.6); glow.position.set(0, 2.4, -3.2);
  const over = new THREE.DirectionalLight(0xffe2bd, 1.35); over.position.set(-2.2, 8, 3.4);
  const shade = (l, size) => { l.castShadow = true; l.shadow.mapSize.set(size, size); l.shadow.bias = -0.0006; l.shadow.normalBias = 0.012; l.shadow.radius = 3; };
  shade(over, 2048); Object.assign(over.shadow.camera, { left: -6.8, right: 6.8, top: 6.2, bottom: -6.2, near: 3.6, far: 14 }); over.shadow.autoUpdate = false;
  const key = new THREE.SpotLight(0xffe3c4, 24, 8, 0.6, 0.7, 1.6); key.position.set(-1.7, 3.3, -1.6); key.target.position.set(0, 1.6, 0.55); shade(key, 1024); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.006;
  const rim = new THREE.SpotLight(0x9ccfff, 26, 6, 0.55, 0.8, 1.6); rim.position.set(1.7, 3.1, 2.6); rim.target = key.target;
  const face2 = new THREE.PointLight(0xffe6cc, 0, 3.2, 1.6); face2.position.set(-1.75, 2.0, -2.7);
  const back2 = new THREE.PointLight(0xffcf96, 11, 7, 1.6); back2.position.set(0, 3.9, 4.2);
  const alarm = new THREE.PointLight(0xff2a1a, 0, 12, 1.4); alarm.position.set(2.6, 3.9, 1.5);
  scene.add(rim, face2);
  const beam = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { tone: { value: new THREE.Color(0xffd9a6) } },
    vertexShader: 'varying float h,f; void main(){ h=uv.y; vec4 p=modelViewMatrix*vec4(position,1.); f=abs(dot(normalize(normalMatrix*normal),normalize(-p.xyz))); gl_Position=projectionMatrix*p; }',
    fragmentShader: 'varying float h,f; uniform vec3 tone; void main(){ gl_FragColor=vec4(tone*pow(clamp(h,0.,1.),1.7)*f*f*.085,1.); }' });
  const cone = mergeGeometries([[-3.1, -3.6], [0, -3.6], [3.1, -3.6], [-3.1, 1.2], [0, 1.2], [3.1, 1.2]].map(([x, z]) => new THREE.CylinderGeometry(0.09, 1.05, 4.1, 36, 1, true).translate(x, 2.68, z)));
  const beams = new THREE.Mesh(cone, beam); beams.renderOrder = 5; scene.add(beams);
  scene.add(glow, over, key, key.target, back2, alarm);

  const M = 60, C = 65, TOP = 82;
  function text(t, x, y, font, color, align = 'left') { g.font = font; g.fillStyle = color; g.textAlign = align; g.fillText(t, x, y); }
  function scramble(t, k, T) {
    return [...t].map((c, i) => (i < k * t.length || c === ' ' ? c : i < k * t.length + 5 ? '0123456789ABCDEF#%'[Math.floor(jitter(i * 3 + Math.floor(T * 30)) * 18)] : '')).join('');
  }
  function paint(T, run) {
    const { flip, list, targets, times, lockAll } = run;
    const cell = (sq) => { const f = 'abcdefgh'.indexOf(sq[0]), r = Number(sq[1]) - 1; return [M + (flip ? 7 - f : f) * C + C / 2, TOP + (flip ? r : 7 - r) * C + C / 2]; };
    g.textBaseline = 'middle';
    g.drawImage(backdrop, 0, 0);
    g.strokeStyle = 'rgba(60,170,200,.13)'; g.lineWidth = 1;
    for (let x = 0; x < W; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
    for (let y = 0; y < H; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
    text('대한민국 공군 작전본부', 40, 40, `800 34px ${SANS}`, '#d9fbff');
    const alert = T > lockAll;
    g.fillStyle = alert ? (Math.floor(T * 8) % 2 ? '#ff3a2a' : '#8a1610') : '#0f5a6b'; g.fillRect(W - 300, 16, 264, 48);
    text(alert ? (run.full ? '승인 요청' : '공격 승인') : '표적 분석 중', W - 168, 41, `800 26px ${SANS}`, '#fff', 'center');
    for (let i = 0; i < 64; i++) { g.fillStyle = (i + (i >> 3)) % 2 ? 'rgba(40,150,175,.22)' : 'rgba(90,220,240,.13)'; g.fillRect(M + (i % 8) * C, TOP + (i >> 3) * C, C, C); }
    g.strokeStyle = '#3fc6de'; g.lineWidth = 3; g.strokeRect(M, TOP, C * 8, C * 8);
    for (let i = 0; i < 8; i++) {
      text('ABCDEFGH'[flip ? 7 - i : i], M + (i + 0.5) * C, TOP + C * 8 + 20, `700 20px ${MONO}`, '#6fdcf0', 'center');
      text(String(flip ? i + 1 : 8 - i), M - 22, TOP + (i + 0.5) * C, `700 20px ${MONO}`, '#6fdcf0', 'center');
    }
    const mx = M + C * 4, my = TOP + C * 4, a = T * 2.6;
    g.save(); g.beginPath(); g.rect(M, TOP, C * 8, C * 8); g.clip();
    for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(80,255,190,${0.016 * (26 - i) / 2})`; g.beginPath(); g.moveTo(mx, my); g.arc(mx, my, C * 6, a - i * 0.035, a - i * 0.035 + 0.036); g.fill(); }
    g.restore();
    for (const p of list) {
      const [x, y] = cell(p.sq), i = targets.findIndex((t) => t.sq === p.sq), hot = i >= 0 && T > times[i];
      text(GLYPH[p.type] + '\uFE0E', x, y + 2, `${hot ? 52 : 44}px "Apple Symbols","Segoe UI Symbol",sans-serif`, hot ? '#ff5a46' : p.mine ? '#7ff0ff' : '#ffb866', 'center');
    }
    targets.forEach((t, i) => {
      const at = times[i], y0 = TOP + i * 138, x0 = 640;
      const on = T > at;
      g.strokeStyle = on ? '#ff5a46' : 'rgba(80,190,210,.4)'; g.lineWidth = 2.5; g.strokeRect(x0, y0, 600, 122);
      if (T < at - 0.35) return text(`TARGET ${i + 1}  대기`, x0 + 22, y0 + 61, `600 24px ${SANS}`, 'rgba(120,210,225,.6)');
      const [x, y] = cell(t.sq), k = (T - at + 0.35) / 0.35, e = back(k);
      const cx = L(M + jitter(i + 3) * C * 8, x, e), cy = L(TOP + jitter(i + 9) * C * 8, y, e), z = on ? C * 0.5 * (1 + 0.5 * Math.exp(-9 * (T - at)) * Math.cos((T - at) * 34)) : C * L(1.9, 0.62, Math.min(1, k));
      g.strokeStyle = on ? '#ff4433' : '#ffe14d'; g.lineWidth = 5;
      g.save(); g.translate(cx, cy); g.rotate(on ? 0 : (1 - Math.min(1, k)) * 2.4);
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { g.beginPath(); g.moveTo(sx * z, sy * z * 0.45); g.lineTo(sx * z, sy * z); g.lineTo(sx * z * 0.45, sy * z); g.stroke(); }
      g.restore();
      g.lineWidth = 1.5; g.beginPath(); g.moveTo(M, cy); g.lineTo(M + C * 8, cy); g.moveTo(cx, TOP); g.lineTo(cx, TOP + C * 8); g.stroke();
      const f = 'abcdefgh'.indexOf(t.sq[0]), r = Number(t.sq[1]), u = (T - at + 0.3) / 0.42;
      text(`${t.sq.toUpperCase()}  ${NAMES[t.type]}`, x0 + 22, y0 + 36, `800 34px ${SANS}`, on ? '#fff' : '#ffe14d');
      text(scramble(`X ${(12.5 * f + 31.274).toFixed(3)}  Y ${(12.5 * r + 26.918).toFixed(3)}  Z 000.${40 + r}`, u, T), x0 + 22, y0 + 88, `600 25px ${MONO}`, '#8df5ff');
      if (on) {
        g.fillStyle = '#ff4433'; const b = 1 + 0.35 * Math.exp(-8 * (T - at)) * Math.cos((T - at) * 30);
        g.save(); g.translate(x0 + 505, y0 + 38); g.scale(b, b); g.fillRect(-78, -23, 156, 46); text('LOCK ON', 0, 2, `900 27px ${SANS}`, '#fff', 'center'); g.restore();
      }
    });
    const y1 = TOP + 3 * 138 + 4, pc = Math.min(1, Math.max(0, (T - times[0] + 0.4) / (lockAll - times[0] + 0.4)));
    text(`KF-21 보라매 ${alert ? '3기 출격 준비 완료' : '3기 표적 좌표 전송 중'}`, 642, y1 + 18, `700 25px ${SANS}`, '#d9fbff');
    g.fillStyle = '#0f3d4b'; g.fillRect(640, y1 + 44, 600, 28);
    g.fillStyle = alert ? '#ff5a46' : '#54e6b0'; g.fillRect(640, y1 + 44, 600 * pc, 28);
    text(`${Math.round(pc * 100)}%`, 1226, y1 + 59, `800 21px ${MONO}`, '#fff', 'right');
    tex.needsUpdate = true;
  }

  let run = null;
  const IN = 3.2;
  function begin({ list, targets, flip, full, say }) {
    const from = full ? 3.75 : 0.6, gap = full ? 1.5 : 0.5, times = targets.map((_, i) => from + i * gap), lockAll = times.at(-1) + (full ? 1.45 : 0.3), cut = lockAll + 0.35 + LINES.ready.sec + 0.2;
    run = { list, targets, flip, full, say, times, lockAll, cut, dur: full ? cut + 0.35 + LINES.order.sec + 0.45 : lockAll + LINES.go.sec + 0.15, said: new Set(), drawn: -9 };
    over.shadow.needsUpdate = true;
    setClocks(clocks.image.getContext('2d')); clocks.needsUpdate = true;
    return run.dur;
  }
  const once = (key, T, at, fn) => { if (T >= at && !run.said.has(key)) { run.said.add(key); fn(); } };
  function step(T, aspect) {
    const { full, times, lockAll, cut } = run;
    wind.value = T;
    if (!(full && T > lockAll + 0.4) && (T < run.drawn || T - run.drawn > 1 / 32)) { run.drawn = T; paint(T, run); }
    once('hum', T, 0, () => { sfx.room(run.dur); sfx.radar(); });
    if (full) once('id', T, 0.35, () => run.say?.('id' + Math.min(3, run.targets.length)));
    times.forEach((t, i) => { once('d' + i, T, t - 0.32, () => sfx.digits(i)); once('l' + i, T, t, () => { sfx.lock(i); if (full) run.say?.('aim_' + run.targets[i].type); }); });
    once('go', T, lockAll + (full ? 0.35 : 0), () => { sfx.alarm(); run.say?.(full ? 'ready' : 'go'); });
    if (full) once('call', T, cut + 0.35, () => { sfx.squelch(); run.say?.('order'); });
    const talk = (c, ...keys) => { const f = c.face.morphTargetInfluences; f[0] += (mouth(...keys) - f[0]) * 0.45; return f[0]; };
    talk(chief, 'order'); talk(crew[1], 'id1', 'id2', 'id3', 'ready', 'go'); talk(crew[2], 'aim_p', 'aim_n', 'aim_b', 'aim_r', 'aim_q');
    const solo = full && T > lockAll + 0.35 && T < cut;
    face2.intensity = solo ? 2.5 : 0;
    alarm.intensity = T > lockAll ? 34 * (0.5 + 0.5 * Math.sin((T - lockAll) * 13)) : 0;
    crew.forEach((c, i) => {
      const n = i * 1.7, blink = (T + n) % 1.9 < 0.12;
      for (const l of c.lids) l.rotation.x = blink ? -0.32 : 0.36;
      if (c !== chief) {
        const up = S(T, lockAll - 0.1, lockAll + 0.15);
        c.head.rotation.set(L(-0.14, 0.12, up) + 0.03 * Math.sin(T * 7 + n), 0.22 * Math.sin(T * 1.9 + n) * (1 - up), 0);
        c.arm.rotation.set(-1.72 + 0.06 * Math.abs(Math.sin(T * 17 + n)), 0.2, -0.35 + 0.1 * Math.sin(T * 9 + n));
        c.m.position.y = c.y + 0.006 * Math.sin(T * 17 + n);
        if (solo && i === 1) { c.head.rotation.set(0.1 + 0.05 * c.face.morphTargetInfluences[0] + 0.02 * Math.sin(T * 2.3), 0.16 + 0.05 * Math.sin(T * 1.6), 0.03); c.arm.rotation.set(0.42, 0.5, -0.2); c.m.position.y = c.y; }
      }
    });
    const b = chief, u = T - cut, raise = back((u - 1.45) / 0.35) * (u > 1.45 ? 1 : 0), chop = back((u - 2.6) / 0.22) * (u > 2.6 ? 1 : 0);
    b.arm.rotation.set(L(L(-0.25, -0.1, raise), -0.95, chop), 0.3, L(L(-2.6, 0.02, raise), -0.12, chop));
    b.head.rotation.set(0.1 * raise - 0.2 * chop + 0.02 * Math.sin(T * 3), 0.1 * Math.sin(T * 1.2) * (1 - raise), -0.05 + 0.05 * chop); b.head.rotation.x += 0.05 * b.face.morphTargetInfluences[0];
    b.m.rotation.x = -0.08 * chop; b.m.rotation.y = -0.12 * raise;
    if (full) once('order', T, cut + 2.62, () => sfx.order());

    camera.aspect = aspect;
    const wide = Math.max(1, 1.5 / aspect);
    if (full && T < IN) {
      const k = S(T, -0.8, IN);
      camera.position.set(L(3.3, 1.05, k), L(2.9, 2.15, k), L(4.9, 3.5, k));
      camera.lookAt(L(-0.7, 0, k), L(1.55, 1.8, k), -2.4);
      camera.fov = 52;
    } else if (solo) {
      const k = (T - lockAll - 0.35) / (cut - lockAll - 0.35);
      camera.position.set(L(-1.98, -1.8, k), L(1.62, 1.55, k), L(-3.02, -2.86, k));
      camera.lookAt(-1.2, 1.3, -1.6);
      camera.fov = L(33, 29, k);
    } else if (!full || T < cut) {
      const k = S(T, full ? IN : 0, full ? IN + 1.6 : lockAll + 0.5), hit = times.reduce((s, t) => s + (T > t ? Math.exp(-9 * (T - t)) * Math.sin((T - t) * 40) : 0), 0);
      camera.position.set(L(0.5, 0.12, k), L(2.15, 2.3, k), L(0.75, 0.1, k) + 0.05 * hit);
      camera.lookAt(0, 2.3, -4.4);
      const half = Math.atan(3.36 / (camera.position.z + 4.5) / Math.min(aspect, 1.72));
      camera.fov = (half * 360) / Math.PI * L(1.12, 1, k);
    } else {
      const k = S(u, 0, 3.9);
      camera.position.set(L(0.66, 0.36, k), L(1.6, 1.69, k), L(-1.2, -0.76, k) + 0.08 * chop);
      camera.lookAt(0.02, 1.68, 0.55);
      camera.fov = L(38, 35, k);
    }
    camera.fov = Math.min(115, 2 * Math.atan(Math.tan((camera.fov * Math.PI) / 360) * (full && T < IN ? wide : 1)) * (180 / Math.PI));
    camera.updateProjectionMatrix();
    const wideShot = full && T < IN, boss2 = full && T >= cut;
    Object.assign(look, wideShot || !(solo || boss2) ? LOOKS.ops : LOOKS.face, { focus: solo ? 1.5 : boss2 ? camera.position.distanceTo(at.set(0, 1.7, 0.45)) : wideShot ? camera.position.distanceTo(at.set(0, 1.6, 0.55)) : 4.6, blur: solo ? 1 : boss2 ? 0.7 : wideShot ? 0.13 : 0.1 });
    if (solo) look.exposure = 1.42;
  }
  const look = { ...LOOKS.ops }, at = new THREE.Vector3();
  return { scene, camera, look, begin, step };
}

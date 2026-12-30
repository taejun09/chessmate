import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createPieceFactory, createBoard, createJet, createMissile, chores } from '/models.js';
import { createFilm, LOOKS } from '/film.js';
import { stepToss } from '/physics.js';
import { play as sfx, mouth, cut as cutSound } from '/sound.js';

const pos = (sq, y = 0) => new THREE.Vector3('abcdefgh'.indexOf(sq[0]) - 3.5, y, 4.5 - Number(sq[1]));
const squareAt = (p) => {
  const f = Math.floor(p.x + 4), r = Math.floor(4 - p.z);
  return f >= 0 && f < 8 && r >= 0 && r < 8 ? 'abcdefgh'[f] + (r + 1) : null;
};
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const rand = (a, b) => a + Math.random() * (b - a);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

function softTexture(puffy) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const x = c.getContext('2d');
  for (let i = 0; i < (puffy ? 26 : 1); i++) {
    const a = rand(0, 6.28), d = puffy ? rand(0, 62) : 0, r = puffy ? rand(28, 62) : 128;
    const cx = 128 + Math.cos(a) * d, cy = 128 + Math.sin(a) * d * 0.7;
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, `rgba(255,255,255,${puffy ? 0.32 : 1})`);
    g.addColorStop(puffy ? 0.5 : 0.35, `rgba(255,255,255,${puffy ? 0.14 : 0.45})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, 256, 256);
  }
  return new THREE.CanvasTexture(c);
}

export function createView(stage, { panel = () => 0, spinning = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-hidden', 'true');
  stage.prepend(canvas);
  const film = createFilm(renderer);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
  scene.environmentIntensity = 0.55;
  const sunDir = new THREE.Vector3(-7.4, 7.4, -4.2);
  const sun = new THREE.DirectionalLight(0xffc27e, 3.1);
  sun.position.copy(sunDir).multiplyScalar(1.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -7.5, right: 7.5, top: 7.5, bottom: -7.5, near: 1, far: 40 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  sun.shadow.radius = 3;
  const fill = new THREE.DirectionalLight(0x8fb6ff, 0.75);
  fill.position.set(6, 7, 8);
  scene.add(sun, fill, new THREE.HemisphereLight(0xa9c4ff, 0x7a5038, 0.36));

  const sky = new THREE.Mesh(new THREE.SphereGeometry(150, 48, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { sun: { value: new THREE.Vector3(-0.75, 0.16, -0.62).normalize() } },
    vertexShader: 'varying vec3 d; void main(){ d=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec3 d; uniform vec3 sun;
      float h2(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
      float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
      float fbm(vec2 p){ float s=0., a=.5; for(int i=0;i<5;i++){ s+=a*n2(p); p=p*2.03+17.3; a*=.5; } return s; }
      void main(){ vec3 n=normalize(d); float h=n.y, s=max(dot(n,sun),0.), near=pow(s,3.);
        vec3 c=mix(mix(vec3(.62,.30,.27),vec3(1.25,.50,.16),near),mix(vec3(.21,.22,.36),vec3(.62,.33,.28),near),smoothstep(-.02,.26,h));
        c=mix(c,vec3(.035,.085,.19),smoothstep(.16,.8,h));
        c=mix(c,vec3(.20,.17,.27),smoothstep(0.,-.35,h));
        c=mix(c,vec3(.045,.075,.15),smoothstep(-.25,-.9,h));
        if(h>.015){ vec2 p=n.xz/(h+.12); float f=fbm(p*vec2(.9,1.7)+vec2(3.,1.)), g=smoothstep(.5,.82,f)*smoothstep(.015,.14,h);
          c=mix(c,mix(vec3(.30,.20,.27),vec3(1.5,.62,.26),clamp(near*1.4+(f-.6)*.8,0.,1.)),g*.75); }
        c+=vec3(1.,.42,.14)*pow(s,14.)*.55+vec3(1.,.66,.34)*pow(s,120.)*1.1+vec3(1.,.86,.62)*smoothstep(.99955,.99985,s)*16.;
        gl_FragColor=vec4(c,1.); }` }));
  const backdrop = new THREE.Scene();
  const puff = softTexture(true), glow = softTexture(false);
  const clouds = new THREE.Group();
  for (let i = 0; i < 70; i++) {
    const a = rand(0, 6.28), d = i < 22 ? rand(3, 12) : rand(12, 60);
    const m = new THREE.SpriteMaterial({ map: puff, transparent: true, depthWrite: false, opacity: rand(0.35, 0.75), rotation: rand(-0.4, 0.4) });
    m.color.lerpColors(new THREE.Color(0x6f7399), new THREE.Color(0xffb483), Math.max(0, Math.cos(a - Math.atan2(-0.62, -0.75))) * 0.8 + Math.random() * 0.2);
    const s = new THREE.Sprite(m);
    s.position.set(Math.cos(a) * d, i < 22 ? rand(-10, -5) : rand(-15, -7), Math.sin(a) * d);
    s.scale.setScalar(i < 22 ? rand(7, 13) : rand(16, 34));
    s.scale.y *= 0.5;
    clouds.add(s);
  }
  backdrop.add(sky, clouds);
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { t: { value: film.plate } }, depthWrite: false,
    vertexShader: 'varying vec2 p; void main(){ p=uv; gl_Position=vec4(position.xy,.999999,1.); }',
    fragmentShader: 'varying vec2 p; uniform sampler2D t; void main(){ gl_FragColor=vec4(texture2D(t,p).rgb,1.); }' }));
  plate.frustumCulled = false; plate.renderOrder = 1;
  scene.add(plate);
  scene.add(createBoard(renderer.capabilities.getMaxAnisotropy()));

  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 400);
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.enableDamping = true;
  controls.dampingFactor = 0.09;
  controls.minPolarAngle = 0.02;
  controls.maxPolarAngle = 1.32;
  controls.target.set(0, 0.1, 0);
  let cine = null, rate = 1, ready = false, dirty = 1, cast = 2;
  let fit = 16, side = 'w', topView = false, camTween = null;
  const DEFAULT_POLAR = 0.62;

  function setCam(az, polar, dist) {
    camera.position.setFromSphericalCoords(dist, polar, az).add(controls.target);
    camera.lookAt(controls.target);
  }
  const spherical = () => new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
  function computeFit(polar) {
    const probe = camera.clone();
    probe.clearViewOffset();
    let lo = 6, hi = 60;
    for (let i = 0; i < 22; i++) {
      const d = (lo + hi) / 2;
      probe.position.setFromSphericalCoords(d, polar, 0).add(controls.target);
      probe.lookAt(controls.target);
      probe.updateMatrixWorld();
      probe.updateProjectionMatrix();
      const ok = (spinning ? [-6.4, 6.4] : [-4.7, 4.7]).every((x) => [[4.7, -0.4], [-4.7, 0], [-3.5, 1.8]].every(([z, y]) => {
        const p = new THREE.Vector3(x, y, z).project(probe);
        return Math.abs(p.x) < 0.98 && Math.abs(p.y) < 0.96;
      }));
      if (ok) hi = d; else lo = d;
    }
    return hi;
  }
  function moveCamera(instant) {
    const s = spherical(), polar = topView ? 0.02 : DEFAULT_POLAR;
    fit = computeFit(polar);
    controls.minDistance = fit * 0.45;
    controls.maxDistance = fit * 1.5;
    let az = side === 'w' ? 0 : Math.PI;
    if (instant || document.hidden) { camTween = null; setCam(az, polar, fit); return; }
    while (az - s.theta > Math.PI + 0.01) az -= Math.PI * 2;
    while (az - s.theta < -Math.PI - 0.01) az += Math.PI * 2;
    camTween = { t: 0, from: s, az, polar, dist: fit };
  }
  canvas.addEventListener('pointerdown', () => { camTween = null; });
  canvas.addEventListener('wheel', () => { camTween = null; }, { passive: true });

  function project(px) {
    const w = stage.clientWidth, h = stage.clientHeight, avail = Math.max(200, w - px);
    camera.aspect = avail / h;
    camera.setViewOffset(avail, h, 0, 0, w, h);
    camera.updateProjectionMatrix();
  }

  let first = true;
  function resize() {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    const ratio = renderer.getPixelRatio(); film.setSize(Math.round(w * ratio), Math.round(h * ratio)); dirty = 1;
    if (cine?.moveCam) return;
    project(panel());
    const before = fit;
    fit = computeFit(topView ? 0.02 : DEFAULT_POLAR);
    controls.minDistance = fit * 0.45;
    controls.maxDistance = fit * 1.5;
    if (first) { first = false; setCam(0, DEFAULT_POLAR, fit); }
    else if (camTween) camTween.dist = fit;
    else { const s = spherical(); setCam(s.theta, s.phi, (s.radius * fit) / before); }
  }
  new ResizeObserver(resize).observe(stage);
  resize();

  const fx = new Set();
  let shake = 0;
  const tween = (dur, step, done, home = fx) => {
    let t = 0;
    const f = (dt) => { t = Math.min(1, t + dt / dur); step(t); if (t === 1) { done?.(); return false; } return true; };
    home.add(f);
    return f;
  };
  const after = (sec, fn) => tween(sec, () => {}, fn);

  const make = createPieceFactory();
  const pieces = new THREE.Group();
  scene.add(pieces);
  let map = new Map();
  const flying = new Set();

  const drop = (m) => { flying.delete(m); m.removeFromParent(); };
  const squash = (m, k) => m.scale.set(1 / Math.sqrt(k), k, 1 / Math.sqrt(k));
  const spring = (t, amp, damp = 7, freq = 21) => 1 - amp * Math.exp(-damp * t) * Math.cos(freq * t);
  const upright = (m) => { m.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), m.userData.yaw); squash(m, 1); };
  function own(m) { return (m.userData.move = {}); }

  function toss(mesh, vel, spin) {
    flying.add(mesh);
    mesh.userData.sq = null;
    own(mesh);
    let life = 0, age = 0;
    fx.add((dt) => {
      if (!flying.has(mesh)) return false;
      life += dt; age += dt;
      const bounced = stepToss(mesh.position, vel, dt);
      mesh.rotation.x += spin.x * dt; mesh.rotation.y += spin.y * dt; mesh.rotation.z += spin.z * dt;
      squash(mesh, Math.max(0.3, spring(life, 0.5, 2.6, 19)));
      if (bounced) { life = 0.05; sfx.boing(0.8); dust(mesh.position, 7, 0.5); }
      if (mesh.position.y < -14 || age > 7) { drop(mesh); return false; }
      return true;
    });
  }
  function dust(at, n = 9, size = 0.5) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.28 + rand(-0.2, 0.2), d = sprite(puff, 0xf1e2cc, at, 0.1, 0.4, false), far = rand(0.35, 0.65) * (size / 0.5);
      tween(rand(0.3, 0.5), (t) => {
        const k = 1 - (1 - t) ** 3;
        d.position.set(at.x + Math.cos(a) * far * k, at.y + 0.08 + 0.1 * k, at.z + Math.sin(a) * far * k);
        d.scale.setScalar(size * (0.3 + 0.7 * k)); d.material.opacity = 0.4 * (1 - t);
      }, () => kill(d));
    }
  }
  function glide(mesh, sq, hop, dur = 0.38, { crouch = 0.13, onLand } = {}) {
    const from = mesh.position.clone(), to = pos(sq), token = own(mesh), total = crouch + dur + 0.6;
    const dir = to.clone().sub(from).setY(0), lean = Math.min(0.32, dir.length() * 0.11);
    dir.normalize();
    const axis = new THREE.Vector3(dir.z, 0, -dir.x), q = new THREE.Quaternion();
    upright(mesh);
    const base = mesh.quaternion.clone(), power = 0.16 + Math.min(0.24, hop * 0.22);
    let landed = false;
    tween(total, (u) => {
      const t = u * total;
      if (t >= crouch + dur && !landed) { landed = true; sfx.move(); onLand?.(); if (mesh.userData.move === token) dust(to, 8, 0.3 + hop * 0.3); }
      if (mesh.userData.move !== token) return;
      if (t < crouch) squash(mesh, 1 - 0.2 * Math.sin((t / crouch) * Math.PI * 0.5));
      else if (t < crouch + dur) {
        const k = (t - crouch) / dur, e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
        mesh.position.lerpVectors(from, to, e);
        mesh.position.y = from.y * (1 - e) + 4 * k * (1 - k) * hop;
        squash(mesh, 1 - 0.2 * (1 - Math.min(1, k * 5)) + 0.22 * Math.sin(k * Math.PI));
        mesh.quaternion.copy(q.setFromAxisAngle(axis, lean * Math.sin(k * Math.PI * 2))).multiply(base);
      } else {
        const k = t - crouch - dur;
        mesh.position.copy(to);
        mesh.quaternion.copy(q.setFromAxisAngle(axis, lean * 0.7 * Math.exp(-6 * k) * Math.sin(k * 20))).multiply(base);
        squash(mesh, u === 1 ? 1 : spring(k, power));
      }
      if (u === 1) mesh.userData.move = null;
    });
  }
  function jelly(m, amp = 0.2, jump = 0) {
    if (!m || m.userData.move) return;
    const token = own(m), base = m.position.clone(), up = jump ? 0.42 : 0;
    tween(up + 0.55, (u) => {
      if (m.userData.move !== token) return;
      const t = u * (up + 0.55), k = up ? t / up : 1;
      if (k < 1) { m.position.y = base.y + 4 * k * (1 - k) * jump; squash(m, 1 + 0.18 * Math.sin(k * Math.PI)); } else { m.position.y = base.y; squash(m, u === 1 ? 1 : spring(t - up, amp)); }
      if (u === 1) m.userData.move = null;
    });
  }
  function shock(at, power) {
    for (const m of map.values()) {
      const d = Math.hypot(m.position.x - at.x, m.position.z - at.z), f = 1 - d / 5;
      if (f > 0) after(0.03 + d * 0.045, () => map.get(m.userData.sq) === m && jelly(m, 0.12 + 0.25 * f, power * f));
    }
  }

  function put(p) {
    const m = make(p.color, p.type);
    m.position.copy(pos(p.square));
    m.userData.yaw = m.rotation.y;
    m.userData.sq = p.square;
    pieces.add(m);
    map.set(p.square, m);
    return m;
  }
  function set(chess) {
    for (const m of [...map.values(), ...flying]) m.removeFromParent();
    flying.clear();
    map = new Map();
    for (const p of chess.board().flat()) if (p) put(p);
    dirty = 1; cast = 2;
  }
  function move(e, chess, quick) {
    const m = map.get(e.from);
    if (!m) return set(chess);
    const capSq = e.captured && (map.has(e.to) ? e.to : e.to[0] + e.from[1]);
    const victim = capSq && map.get(capSq);
    map.delete(e.from);
    if (victim) map.delete(capSq);
    map.set(e.to, m);
    m.userData.sq = e.to;
    const dist = pos(e.from).distanceTo(pos(e.to)), type = m.userData.type;
    const onLand = victim && (() => {
      const dir = pos(e.to).sub(pos(e.from)).setY(0).normalize();
      sfx.capture(); sfx.boing(1.5);
      shake = calm ? 0 : Math.max(shake, 0.05);
      own(victim);
      squash(victim, 0.22);
      shock(pos(e.to), 0.16);
      after(0.08, () => toss(victim, dir.multiplyScalar(rand(4, 5.5)).add(new THREE.Vector3(rand(-1.5, 1.5), rand(5, 6.5), 0)), new THREE.Vector3(rand(-9, 9), rand(-4, 4), rand(-9, 9))));
    });
    const dur = quick ? 0.1 : 0.3 + dist * 0.035;
    glide(m, e.to, quick ? 0.05 : victim ? 1.25 : type === 'n' ? 1.1 : 0.3, dur, { crouch: quick ? 0 : 0.13, onLand });
    const now = chess.get(e.to);
    if (now.type !== m.userData.type) after(dur + (quick ? 0.05 : 0.2), () => {
      if (map.get(e.to) !== m) return;
      m.removeFromParent();
      const q = put({ ...now, square: e.to });
      burst(pos(e.to, 0.6), 0xffd27a, 26, 2.2);
      sfx.thumb();
      jelly(q, 0.65, 0.5);
    });
    if (m.userData.type === 'k' && Math.abs('abcdefgh'.indexOf(e.from[0]) - 'abcdefgh'.indexOf(e.to[0])) === 2) {
      const r = e.from[1], [a, b] = e.to[0] === 'g' ? ['h' + r, 'f' + r] : ['a' + r, 'd' + r];
      const rk = map.get(a);
      if (rk) { map.delete(a); map.set(b, rk); rk.userData.sq = b; after(0.12, () => glide(rk, b, 0.7, 0.45)); }
    }
  }

  const flash = new THREE.PointLight(0xffa04a, 0, 14, 1.6);
  scene.add(flash);
  function sprite(tex, color, at, size, opacity, additive) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color, transparent: true, opacity, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, rotation: rand(0, 6.28) }));
    s.position.copy(at); s.scale.setScalar(size);
    scene.add(s);
    return s;
  }
  const kill = (o) => { o.removeFromParent(); o.material.dispose(); };
  function burst(at, color, n, speed) {
    const p = new Float32Array(n * 3), v = [];
    for (let i = 0; i < n; i++) {
      p.set([at.x, at.y, at.z], i * 3);
      v.push(new THREE.Vector3(rand(-1, 1), rand(0.2, 1.5), rand(-1, 1)).normalize().multiplyScalar(speed * rand(0.4, 1.3)));
    }
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(p, 3));
    const pts = new THREE.Points(g, new THREE.PointsMaterial({ map: glow, color, size: 0.17, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    pts.frustumCulled = false;
    scene.add(pts);
    let t = 0;
    fx.add((dt) => {
      t += dt;
      v.forEach((q, i) => { q.y -= 7 * dt; p[i * 3] += q.x * dt; p[i * 3 + 1] += q.y * dt; p[i * 3 + 2] += q.z * dt; });
      g.attributes.position.needsUpdate = true;
      pts.material.opacity = Math.max(0, 1 - t / 1.1);
      if (t < 1.1) return true;
      kill(pts); g.dispose();
      return false;
    });
  }
  const words = ['쾅!', '펑!', '콰광!'].map((w) => textTexture(w, '#ffd21f', '#c8201a'));
  const bang = textTexture('!', '#ff3b2a', '#ffffff');
  function textTexture(text, fill, line) {
    const cv = document.createElement('canvas');
    cv.width = 512; cv.height = 256;
    const g = cv.getContext('2d');
    g.font = '900 170px "Apple SD Gothic Neo","Malgun Gothic",sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    g.lineWidth = 46; g.strokeStyle = line; g.strokeText(text, 256, 136);
    g.fillStyle = fill; g.fillText(text, 256, 136);
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
  function pop(tex, at, size, hold, rise = 0) {
    const s = sprite(tex, 0xffffff, at, 0.01, 1, false), tilt = rand(-0.25, 0.25);
    Object.assign(s.material, { depthFunc: THREE.AlwaysDepth, depthWrite: true, alphaTest: 0.4 }); s.renderOrder = 6;
    tween(hold, (t) => {
      const k = Math.max(0.01, spring(t * hold, 1, 8, 20)) * (t > 0.82 ? (1 - t) / 0.18 : 1);
      s.scale.set(size * 2 * k, size * k, 1);
      s.material.rotation = tilt + 0.18 * Math.exp(-5 * t) * Math.sin(t * 40);
      s.position.y = at.y + rise * t;
    }, () => kill(s));
  }
  const chunk = new THREE.DodecahedronGeometry(0.07, 0);
  function explode(sq, color) {
    const at = pos(sq, 0.35);
    sfx.boom(at.x / 5);
    if (!calm) {
      shake = Math.min(0.4, shake + 0.2);
      flash.position.copy(at).setY(1.4);
      tween(0.4, (t) => { flash.intensity = 60 * (1 - t) ** 2; });
      const core = sprite(glow, 0xfff1cf, at, 1, 1, true);
      tween(0.22, (t) => { core.scale.setScalar(1.5 + 3 * t); core.material.opacity = 1 - t; }, () => kill(core));
    }
    for (let i = 0; i < 16; i++) {
      const s = sprite(puff, 0xff8a2a, at, 0.4, 1, true), d = new THREE.Vector3(rand(-1, 1), rand(0.1, 1.6), rand(-1, 1)).multiplyScalar(rand(0.4, 0.95));
      const size = rand(0.9, 1.7);
      tween(rand(0.45, 0.8), (t) => {
        const k = 1 - (1 - t) ** 3;
        s.position.copy(at).addScaledVector(d, k);
        s.scale.setScalar(0.4 + size * k);
        s.material.color.setHSL(0.1 - 0.09 * t, 1, 0.62 - 0.42 * t);
        s.material.opacity = 1 - t * t;
      }, () => kill(s));
    }
    for (let i = 0; i < 11; i++) {
      const s = sprite(puff, 0x3b3432, at, 0.2, 0, false), d = new THREE.Vector3(rand(-0.7, 0.7), rand(0.9, 2.6), rand(-0.7, 0.7)), size = rand(1.1, 2);
      after(rand(0.05, 0.2), () => tween(rand(1.3, 2.2), (t) => {
        const k = 1 - (1 - t) ** 2;
        s.position.copy(at).addScaledVector(d, k);
        s.scale.setScalar(0.5 + size * k);
        s.material.opacity = 0.6 * Math.min(1, t * 8) * (1 - t);
      }, () => kill(s)));
    }
    burst(at, 0xffb454, 80, 6.5);
    shock(at, calm ? 0.15 : 0.75);
    dust(at, 12, 1.1);
    pop(words[Math.floor(rand(0, 3))], at.clone().add(new THREE.Vector3(rand(-0.4, 0.4), 1.5, 0)), 1.05, 0.9, 0.5);
    const cm = new THREE.MeshStandardMaterial({ color: color === 'w' ? 0xd9bd8c : 0x2b2024, roughness: 0.5 });
    let left = 13;
    for (let i = 0; i < 13; i++) {
      const c = new THREE.Mesh(chunk, cm), v = new THREE.Vector3(rand(-3.5, 3.5), rand(3, 8), rand(-3.5, 3.5)), w = rand(6, 16);
      c.position.copy(at); c.scale.set(rand(0.6, 1.6), rand(0.5, 1.1), rand(0.6, 1.4)); c.castShadow = true;
      scene.add(c);
      let life = 0;
      fx.add((dt) => {
        life += dt; v.y -= 12 * dt; c.position.addScaledVector(v, dt); c.rotation.x += w * dt; c.rotation.z += w * 0.7 * dt;
        if (c.position.y < 0.05 && v.y < 0 && Math.max(Math.abs(c.position.x), Math.abs(c.position.z)) < 4.7) { c.position.y = 0.05; v.y *= -0.4; v.x *= 0.7; v.z *= 0.7; }
        if (life < 2.4) return true;
        c.removeFromParent(); if (!--left) cm.dispose();
        return false;
      });
    }
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 56).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffdca8, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    ring.position.copy(at).setY(0.06);
    scene.add(ring);
    tween(0.5, (t) => { ring.scale.setScalar(0.2 + 2.3 * (1 - (1 - t) ** 3)); ring.material.opacity = 0.8 * (1 - t); }, () => { kill(ring); ring.geometry.dispose(); });
    const scorch = new THREE.Mesh(tile, new THREE.MeshBasicMaterial({ map: puff, color: 0x0a0605, transparent: true, opacity: 0.85, depthWrite: false }));
    scorch.position.copy(at).setY(0.008); scorch.scale.setScalar(1.35); scorch.rotation.y = rand(0, 6);
    scene.add(scorch);
    tween(14, (t) => { scorch.material.opacity = 0.85 * (1 - t ** 3); }, () => kill(scorch));
  }

  const CUT = { pilot: 1.5, dive: 3, ground: 4.4, wide: 6.75, end: 8.2 }, SPEED = 14.4, HOLD = 2.7;
  const jets = {};
  let ops = null;
  const jetFor = (c) => (jets[c] ??= [0, 1, 2].reduce((list, i) => [...list, i ? list[0].clone() : createJet(c)], []));
  let urgent = false, preparing = null;
  let slice = 0;
  const rest = (ms) => new Promise((go) => { setTimeout(go, ms); });
  const pause = async () => {
    if (performance.now() - slice < (urgent ? 40 : 10)) return;
    do {
      if (!urgent && window.requestIdleCallback) await new Promise((go) => { requestIdleCallback(go, { timeout: 100 }); });
      else await rest(0);
      if (!urgent && dirty) await rest(60);
    } while (!urgent && dirty);
    slice = performance.now();
  };
  const prepare = () => (preparing ??= (async () => {
    const { createOps } = await import('/ops.js');
    for (const job of chores()) { await pause(); const it = job(); if (it?.next) while (!it.next().done) await pause(); }
    const set = await createOps(scene.environment, pause);
    for (const c of ['w', 'b']) { await pause(); jetFor(c); }
    const g = new THREE.Group().add(jets.w[0], jets.b[0], createMissile());
    const upload = async (root) => {
      const maps = new Set(); root.traverse((o) => { for (const m of [o.material].flat()) if (m) for (const k of ['map', 'bumpMap', 'normalMap', 'roughnessMap']) if (m[k]) maps.add(m[k]); });
      for (const t of maps) { await pause(); renderer.initTexture(t); }
    };
    set.begin({ list: [], targets: [{ sq: 'e4', type: 'p' }], full: true }); set.step(0, 1.5);
    g.position.y = -30; g.traverse((o) => { o.frustumCulled = false; });
    await upload(set.scene); await upload(g);
    await film.compile(set.scene, set.camera);
    scene.add(g); const compiling = film.compile(scene, camera); g.removeFromParent(); await compiling;
    const reveal = async (root, cam) => {
      const all = []; root.traverse((o) => { if (o.isMesh && o.visible) all.push(o); });
      for (const o of all) o.visible = false;
      for (const o of all) { await pause(); o.visible = true; if (root === g) scene.add(g); warmUp(root === g ? scene : root, cam); if (root === g) g.removeFromParent(); o.visible = false; }
      for (const o of all) o.visible = true;
    };
    await reveal(set.scene, set.camera); await reveal(g, camera);
    g.traverse((o) => { o.frustumCulled = true; }); dirty = 1; cast = 2;
    ops = set; ready = true;
  })());
  const tiny = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType });
  function warmUp(a, b) { renderer.setRenderTarget(tiny); renderer.render(a, b); renderer.setRenderTarget(null); }
  let now$ = null;
  function show(set) { now$ = set; }
  if (!spinning) setTimeout(prepare, 700);

  function strike(e, { full = true, onStart, onWait, onLaunch, onSay, onReturn, onEnd } = {}) {
    skip();
    if (!ready && !calm) {
      const wait = (cine = { step() {}, local: new Set(), moveCam: false, cancel() { for (const v of e.strike) { map.get(v.sq)?.removeFromParent(); map.delete(v.sq); } onEnd?.(); } });
      urgent = true; onStart?.(); onWait?.();
      prepare().catch((err) => { console.error(err); ready = true; }).then(() => { if (cine !== wait) return; cine = null; strike(e, { full: full && !!ops, onStart, onLaunch, onSay, onReturn, onEnd }); });
      return;
    }
    const plan = [...map].map(([sq, m]) => ({ sq, type: m.userData.type, mine: m.userData.color === e.color }));
    const s = e.color === 'w' ? 1 : -1, foe = e.color === 'w' ? 'b' : 'w';
    const at = (x, y, z) => new THREE.Vector3(x * s, y, z * s);
    const victims = e.strike.map((v) => {
      const m = map.get(v.sq);
      map.delete(v.sq);
      if (m) { own(m); upright(m); m.position.copy(pos(v.sq)); m.userData.sq = null; flying.add(m); }
      return { sq: v.sq, m, done: false };
    });
    const focus = victims.reduce((p, v) => p.add(pos(v.sq)), new THREE.Vector3()).divideScalar(victims.length);
    const group = new THREE.Group(), squad = jetFor(e.color), local = new Set();
    const part = (j, name) => { const list = []; j.traverse((o) => { if (o.name === name) list.push(o); }); return list; };
    const crew = squad.map((j) => ({ head: part(j, 'head')[0], face: part(j, 'face')[0], arm: part(j, 'arm')[0], lids: part(j, 'lid'), visor: part(j, 'visor')[0], stores: part(j, 'store'), flames: part(j, 'flame') }));
    squad.forEach((j, i) => { j.scale.setScalar(1.15); crew[i].stores.forEach((m) => { m.visible = true; }); group.add(j); });
    scene.add(group);
    const path = new THREE.CatmullRomCurve3([at(9, 11, 66), at(6.5, 9.5, 44), at(3, 6.8, 24), at(0.6, 4.4, 6), at(-1.5, 4.9, -8), at(-6, 9.5, -24), at(-14, 21, -46)]);
    const length = path.getLength(), runway = path.getPointAt(0.002).sub(path.getPointAt(0)).normalize();
    let held = 0;
    if (full) for (let i = 0; i < 26; i++) {
      const c = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff, transparent: true, depthWrite: false, opacity: rand(0.25, 0.55), color: new THREE.Color(0xd9b8c0).lerp(new THREE.Color(0xffd9b0), Math.random()) }));
      c.position.copy(path.getPointAt(0)).addScaledVector(runway, -rand(-8, HOLD * SPEED + 12)).add(new THREE.Vector3((Math.random() < 0.5 ? -1 : 1) * rand(5, 17), rand(-7, -2.4), 0));
      c.scale.set(rand(5, 11), rand(2.5, 5), 1);
      group.add(c);
    }
    for (let i = 0; i < 40; i++) {
      const p = path.getPointAt(rand(0, 0.5));
      const c = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff, transparent: true, depthWrite: false, opacity: rand(0.25, 0.6), color: new THREE.Color(0xd9b8c0).lerp(new THREE.Color(0xffd9b0), Math.random()) }));
      c.position.copy(p).add(new THREE.Vector3((Math.random() < 0.5 ? -1 : 1) * rand(5, 17), rand(-7, -2.4), 0));
      c.scale.set(rand(5, 11), rand(2.5, 5), 1);
      group.add(c);
    }
    const saved = { p: camera.position.clone(), l: controls.target.clone(), fov: camera.fov };
    const me = (cine = { t: calm ? 3.6 : full ? 0 : CUT.dive - 0.15, back: 0, local, group, victims, saved, onEnd, moveCam: !calm && !!ops });
    controls.enabled = false;
    camTween = null;
    if (me.moveCam) {
      onStart?.();
      me.brief = ops.begin({ list: plan, targets: e.strike, flip: e.color === 'b', full, say: onSay });
      me.o = 0;
      show(ops);
    } else onLaunch?.();

    const lead = new THREE.Vector3(), ahead = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), level = new THREE.Quaternion();
    let lastTrail = 0, returned = false;
    const fired = new Set(), once = (key, T, fn) => { if (me.t >= T && !fired.has(key)) { fired.add(key); fn(); } };
    const L = THREE.MathUtils.lerp, smooth = THREE.MathUtils.smoothstep;
    const back = (t) => { const k = Math.min(1, Math.max(0, t)) - 1; return 1 + 2.9 * k ** 3 + 1.9 * k * k; };

    function flySquad(T) {
      const talk = mouth('roger', 'drop');
      crew[0].face.morphTargetInfluences[0] += (talk - crew[0].face.morphTargetInfluences[0]) * 0.45;
      const gone = T * SPEED - (full && me.moveCam ? (HOLD - held) * SPEED : 0), u = Math.min(0.997, Math.max(0, gone) / length), live = T + held;
      path.getPointAt(u, lead);
      path.getPointAt(u + 0.002, ahead);
      if (gone < 0) { lead.addScaledVector(runway, gone); ahead.addScaledVector(runway, gone); }
      squad[0].position.copy(lead);
      squad[0].lookAt(ahead); squad[0].rotateY(Math.PI);
      level.copy(squad[0].quaternion);
      const fx3 = [0, 1, 2].map((i) => {
        const roll = Math.PI * 2 * back((T - 3.1 - i * 0.16) / 0.85) * (i === 1 ? -1 : 1);
        const climb = 1.05 * back((T - 5.1 - i * 0.12) / 1.2) * (T > 5.1 + i * 0.12 ? 1 : 0);
        return { roll: roll + climb + 0.07 * Math.sin(live * 1.8 + i), nod: 0.05 * Math.sin(live * 2.4 + i * 2) };
      });
      squad.forEach((w, i) => {
        if (i) {
          const k = i === 1 ? -1 : 1, spread = 1 + 0.5 * smooth(T, 3, 3.5) - 0.5 * smooth(T, 3.7, 4.3);
          w.position.set(k * 2.5 * spread, -0.25 + 0.1 * Math.sin(live * 2.3 + i * 2), 2.2).applyQuaternion(level).add(lead);
          w.quaternion.copy(level);
        }
        w.rotateX(fx3[i].nod); w.rotateZ(fx3[i].roll);
        for (const f of crew[i].flames) f.scale.set(rand(0.94, 1.06), rand(0.94, 1.06), rand(0.85, 1.12) * (T > 3 ? 1.35 : 1));
        const look = back((T - 1.7 - i * 0.1) / 0.35) * (T > 1.7 ? 1 : 0) * (1 - smooth(T, 2.8, 2.98)), thumb = back((T - 2.05) / 0.3) * (T > 2.05 ? 1 : 0) * (1 - smooth(T, 2.62, 2.82));
        crew[i].head.rotation.set(0.05 * Math.sin(live * 4) - 0.1 * look + (T > 2.3 && T < 2.6 ? 0.14 * Math.sin((T - 2.3) * 20.9) : 0) + 0.06 * talk, 0.8 * look + 0.05 * Math.sin(live * 1.7) * look, 0.12 * look);
        crew[i].arm.rotation.set(L(-1.5, -0.3, thumb), 0.5 * thumb, L(-0.2, 0.12, thumb) + 0.03 * Math.sin(live * 7) * thumb);
        const wink = (T > 1.86 && T < 1.96) || (T > 2.42 && T < 2.6) || (held > 1.3 && held < 1.42);
        crew[i].lids.forEach((l, n) => { l.rotation.x = wink && (T < 2 || held > 0 || n === 0) ? -0.32 : 0.36; });
        crew[i].visor.rotation.x = 1.12 * (1 - back((T - 2.72) / 0.2) * (T > 2.72 ? 1 : 0));
      });
      if (T - lastTrail > 0.03) {
        lastTrail = T;
        if (T > 0.2 && !(T > CUT.pilot && T < CUT.dive)) for (const q of squad) for (const w of [-1.38, 1.38]) {
          const c = sprite(glow, 0xffffff, q.localToWorld(new THREE.Vector3(w, 0, 0.95)), 0.1, 0.28, false);
          tween(0.8, (k) => { c.material.opacity = 0.28 * (1 - k); c.scale.setScalar(0.1 + 0.3 * k); }, () => kill(c));
        }
      }
    }

    function shoot(v, i) {
      const store = crew[i % 3].stores[i % 2];
      store.visible = false;
      const from = store.getWorldPosition(new THREE.Vector3()), to = pos(v.sq, 0.5), mi = createMissile();
      const c = new THREE.CatmullRomCurve3([from, from.clone().add(at(0, -0.55, -2.4)), from.clone().lerp(to, 0.55).add(new THREE.Vector3(rand(-1.4, 1.4), 1.3, 0)), to]), q = new THREE.Vector3();
      mi.scale.setScalar(1.45);
      group.add(mi);
      let puffed = 0, lit = false;
      tween(0.9, (t) => {
        const k = t < 0.25 ? t * 0.8 : 0.2 + 0.8 * ((t - 0.25) / 0.75) ** 1.7;
        c.getPointAt(Math.min(1, k), mi.position);
        mi.lookAt(c.getPointAt(Math.min(1, k + 0.02), q)); mi.rotateY(Math.PI); mi.rotateZ(t * t * 12);
        if (t < 0.22) return;
        if (!lit) { lit = true; sfx.launch((i % 3 - 1) * 0.5); }
        if (t - puffed < 0.018) return;
        puffed = t;
        const tail = mi.localToWorld(new THREE.Vector3(0, 0, 0.42));
        const f = sprite(glow, 0xffffff, tail, 0.5, 1, true), p = sprite(puff, 0xf3ece4, tail, 0.2, 0.75, false);
        f.material.color.setRGB(2.4, 1.1, 0.35);
        tween(0.1, (z) => { f.material.opacity = 1 - z; }, () => kill(f));
        tween(1.1, (z) => { p.scale.setScalar(0.2 + 0.6 * z); p.material.opacity = 0.7 * (1 - z); }, () => kill(p));
      }, () => { mi.removeFromParent(); hit(v, i); }, local);
    }
    function hit(v, i = -1) {
      if (v.done) return;
      v.done = true;
      explode(v.sq, foe);
      sfx.shatter(pos(v.sq).x / 5);
      if (!v.m || !flying.has(v.m)) return;
      if (me.moveCam && cine === me && i === victims.length - 1) return splat(v.m);
      toss(v.m, new THREE.Vector3(rand(-3, 3), rand(8, 10.5), -s * rand(1, 3)), new THREE.Vector3(rand(-13, 13), rand(-6, 6), rand(-13, 13)));
    }
    me.hit = hit;
    function splat(m) {
      const from = m.position.clone(), spot = new THREE.Vector3(), cam = new THREE.Quaternion();
      const tall = m.geometry.boundingBox ?? (m.geometry.computeBoundingBox(), m.geometry.boundingBox), mid = tall.max.y / 2;
      let stuck = false;
      m.userData.splat = true;
      tween(1.48, (u) => {
        if (!flying.has(m)) return;
        const t = u * 1.48, k = Math.min(1, t / 0.42), z = Math.max(0, t - 0.62);
        camera.updateMatrixWorld();
        camera.getWorldQuaternion(cam);
        const x = 0.12 * flank, y = -mid * 0.8 + 0.05 - (z > 0 ? z * z * 1.5 : 0);
        camera.localToWorld(spot.set(x, y, -2.3));
        if (k < 1) {
          m.position.lerpVectors(from, spot, k * k);
          m.position.y += Math.sin(k * Math.PI) * 1.3;
          m.rotation.set(k * 11, k * 6, k * 3);
          squash(m, 1.15);
          return;
        }
        if (!stuck) { stuck = true; sfx.splat(); shake = Math.max(shake, 0.12); m.userData.slid = false; }
        if (z > 0 && !m.userData.slid) { m.userData.slid = true; sfx.slide(); }
        const w = spring(t - 0.42, 0.45, 6, 24);
        m.position.copy(spot);
        m.quaternion.copy(cam).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, m.userData.type === 'n' ? 1.2 : 0, 0.22 * flank * (1 + z))));
        m.scale.set(0.8 * (1.35 / w), 0.8 * w * (1 + z * 0.25), 0.16);
      }, () => drop(m), local);
    }

    const cp = new THREE.Vector3(), cl = new THREE.Vector3(), off = new THREE.Vector3();
    const flank = focus.x > 0 ? -1 : 1;
    const inJet = (x, y, z, out) => out.copy(off.set(x, y, z).multiplyScalar(1.15).applyQuaternion(level).add(lead));
    const look = { ...LOOKS.jet };
    me.look = look;
    function shot(T) {
      let fov;
      const base = T < CUT.ground ? LOOKS.jet : LOOKS.blast;
      if (T < CUT.pilot) {
        const k = 1 - (1 - T / CUT.pilot) ** 2;
        cp.copy(lead).add(at(L(-6.2, -3.1, k), L(-0.3, 1.1, k), L(-5.5, -2.7, k)));
        cl.copy(lead).add(at(L(1, 0.35, k), 0, L(1.6, 0.3, k)));
        fov = L(44, 38, k);
      } else if (T < CUT.dive) {
        const k = (T - CUT.pilot + held) / (CUT.dive - CUT.pilot + held + (T < 2.63 ? HOLD - held : 0));
        inJet(L(-0.8, -0.56, k), L(0.36, 0.3, k), L(-1.6, -1.46, k), cp);
        inJet(-0.02, 0.205, -0.94, cl);
        fov = L(32, 27, k);
      } else if (T < CUT.ground) {
        const k = (T - CUT.dive) / (CUT.ground - CUT.dive);
        cp.copy(lead).add(at(L(2, 0.6, k), L(1.9, 1.6, k), L(6.8, 5.2, k)));
        cl.copy(lead).add(at(0, -0.6, -8)).lerp(new THREE.Vector3(), 0.35 + 0.4 * k);
        fov = L(44, 62, k * k);
      } else if (T < CUT.wide) {
        const k = (T - CUT.ground) / (CUT.wide - CUT.ground);
        cp.set(focus.x + flank * L(3, 2.3, k), L(1.8, 2.2, k), -s * L(7.6, 8.1, k));
        cl.copy(focus).setY(L(1.5, 1.8, k));
        fov = 46 - 5 * back((T - 4.75) / 0.25) * (T > 4.75 ? 1 : 0);
      } else {
        const k = Math.min(1, (T - CUT.wide) / (CUT.end - CUT.wide));
        cp.copy(at(L(6.5, 5.4, k), L(5.2, 6.4, k), L(12, 13.5, k)));
        cl.copy(at(-0.5, 1.3, -1.5));
        fov = 42;
      }
      const flash = T > 4.8 ? Math.exp(-(T - 4.8) * 7) : 0;
      Object.assign(look, base, T < CUT.pilot ? { focus: cp.distanceTo(lead), blur: 0.55 } : T < CUT.dive ? { focus: cp.distanceTo(cl), blur: 0.95 } : T < CUT.ground ? { focus: cp.distanceTo(lead), blur: 0.35 } : T < CUT.wide ? { focus: cp.distanceTo(focus), blur: 0.8 } : { focus: cp.distanceTo(cl), blur: 0.25 });
      look.exposure = base.exposure * (1 + 0.45 * flash); look.fringe = base.fringe + 4 * flash;
      return fov;
    }

    me.step = (dt) => {
      if (me.brief) {
        me.o += dt;
        if (me.o < me.brief) return ops.step(me.o, stage.clientWidth / stage.clientHeight);
        me.brief = 0;
        show(null);
        onLaunch?.();
        if (full) sfx.cruise(CUT.dive + HOLD); else cutSound();
      }
      if (me.t < CUT.end) {
        if (full && me.moveCam && me.t >= 2.61 && held < HOLD) held = Math.min(HOLD, held + dt); else me.t += dt;
        const T = me.t;
        flySquad(T);
        if (me.moveCam && full) { once('thumb', 2.1, () => sfx.thumb()); once('roger', 1.75, () => { sfx.squelch(); onSay?.('roger'); }); once('visor', 2.76, () => sfx.move()); }
        once('jet', 3.3, () => sfx.jet());
        once('drop', 3.9, () => { sfx.squelch(); onSay?.('drop'); });
        if (me.moveCam) once('done', 6.95, () => onSay?.('done'));
        once('alert', 4.45, () => {
          sfx.alert();
          victims.forEach((v) => { if (v.m) pop(bang, pos(v.sq, v.m.userData.type === 'p' ? 1.35 : 2), 0.7, 0.5); });
        });
        once('duck', 4.55, () => { for (const m of map.values()) after(rand(0, 0.12), () => jelly(m, 0.34)); });
        victims.forEach((v, i) => {
          once('m' + i, 3.95 + i * 0.2, () => shoot(v, i));
          if (T > 4.45 && !v.done && v.m) {
            const p = pos(v.sq), k = T * 70 + i * 2;
            v.m.position.set(p.x + 0.035 * Math.sin(k), 0.02 * Math.abs(Math.sin(k * 0.7)), p.z + 0.035 * Math.cos(k * 1.3));
            squash(v.m, 0.9 + 0.05 * Math.sin(k * 0.5));
          }
        });
        rate = !calm && T > 4.83 && T < 5.35 ? 0.36 : 1;
        if (me.moveCam) { camera.fov = shot(T); camera.position.copy(cp); camera.up.copy(up); camera.lookAt(cl); project(0); }
        return;
      }
      rate = 1;
      if (!me.moveCam) return finish();
      if (!returned) { returned = true; group.visible = false; onReturn?.(); }
      me.back = Math.min(1, me.back + dt / 0.8);
      const k = ease(me.back);
      camera.fov = L(shot(CUT.end), saved.fov, k);
      camera.position.lerpVectors(cp, saved.p, k);
      camera.lookAt(cl.lerp(saved.l, k));
      project(panel() * k);
      if (me.back === 1) finish();
    };
    resize();
  }

  function finish() {
    const c = cine;
    if (!c) return;
    cutSound();
    cine = null;
    rate = 1; dirty = 1;
    show(null);
    if (c.cancel) return c.cancel();
    for (const v of c.victims) c.hit(v);
    for (const v of c.victims) if (v.m?.userData.splat && flying.has(v.m)) drop(v.m);
    c.group.removeFromParent();
    c.group.traverse((o) => { if (o.isSprite) o.material.dispose(); });
    c.group.clear();
    c.onEnd?.();
    camera.fov = c.saved.fov;
    camera.position.copy(c.saved.p);
    camera.lookAt(c.saved.l);
    controls.enabled = true;
    resize();
  }
  const skip = () => finish();

  const tile = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const dot = new THREE.CircleGeometry(0.15, 32).rotateX(-Math.PI / 2);
  const hoop = new THREE.RingGeometry(0.4, 0.475, 48).rotateX(-Math.PI / 2);
  const frame = new THREE.RingGeometry(0.62, 0.7, 4, 1, Math.PI / 4).rotateX(-Math.PI / 2);
  const mark = (color, opacity) => new THREE.MeshBasicMaterial({ color, opacity, transparent: true, depthWrite: false, toneMapped: false });
  const MARK = { last: mark(0xffc845, 0.36), sel: mark(0xffd34d, 0.72), check: mark(0xff2d1a, 0.62), hint: mark(0x58e6c4, 0.9), over: mark(0x58e6c4, 0.38), cursor: mark(0xffffff, 0.95) };
  const marks = new THREE.Group();
  scene.add(marks);
  function setMarks({ last = [], sel, check, hints = [], over, cursor }) {
    marks.clear(); dirty = Math.max(dirty, 0.1);
    const add = (geo, mat, sq, y) => { const m = new THREE.Mesh(geo, mat); m.position.copy(pos(sq, y)); m.renderOrder = 1; marks.add(m); };
    for (const sq of last) add(tile, MARK.last, sq, 0.012);
    if (check) add(tile, MARK.check, check, 0.014);
    if (sel) add(tile, MARK.sel, sel, 0.016);
    if (over) add(tile, MARK.over, over, 0.017);
    for (const h of hints) add(h.cap ? hoop : dot, MARK.hint, h.sq, 0.02);
    if (cursor) add(frame, MARK.cursor, cursor, 0.024);
  }

  const ray = new THREE.Raycaster(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  function aim(x, y) {
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2), camera);
  }
  function groundAt(x, y) { aim(x, y); return ray.ray.intersectPlane(ground, new THREE.Vector3()); }
  function pick(x, y) {
    aim(x, y);
    const hit = ray.intersectObjects([...map.values()], false)[0];
    const p = ray.ray.intersectPlane(ground, new THREE.Vector3());
    return { piece: hit?.object.userData.sq ?? null, square: p && squareAt(p) };
  }
  function isCorner(x, y) {
    const p = groundAt(x, y), k = side === 'w' ? 1 : -1;
    return !!p && p.x * k > 3.2 && p.x * k < 5.3 && p.z * k > 4.02 && p.z * k < 5.6;
  }
  const drag = {
    to(sq, x, y) {
      const m = map.get(sq), p = groundAt(x, y);
      if (!m || !p) return null;
      dirty = 0.3; cast = 2;
      own(m);
      upright(m);
      squash(m, 1.08);
      m.position.set(THREE.MathUtils.clamp(p.x, -5, 5), 0.35, THREE.MathUtils.clamp(p.z, -5, 5));
      return squareAt(p);
    },
    cancel(sq) { const m = map.get(sq); if (m) glide(m, sq, 0.1, 0.2, { crouch: 0 }); },
  };

  const sunV = sky.material.uniforms.sun.value, home = spinning ? { ...LOOKS.board, blur: 0.6, focus: 12, vignette: 0.6, shafts: 0.5 } : LOOKS.board;
  const draw = () => {
    if (now$) return film.render(now$.scene, now$.camera, now$.look);
    if (spinning) home.focus = camera.position.length();
    const far = !cine?.moveCam;
    if (plate.visible !== far) { plate.visible = far; (far ? backdrop : scene).add(sky, clouds); }
    film.render(scene, camera, cine?.moveCam && cine.look ? cine.look : home, sunV, far && backdrop);
  };
  const pace = []; let before = 0, settled = false;
  function measure(ms) {
    if (settled || ms > 250) return;
    pace.push(ms); if (pace.length < 50) return;
    const mid = pace.sort((a, b) => a - b)[25]; pace.length = 0;
    if (before) { if (mid > before * 0.92) { film.tier++; settled = true; } before = 0; if (settled) return; }
    if (mid > 24 && film.tier > 0) { before = mid; film.tier--; }
  }
  controls.addEventListener('change', () => { dirty = Math.max(dirty, 0.3); });
  let idle = 0, waiting = 1;
  const clock = new THREE.Timer();
  clock.connect(document);
  let spin = 0;
  renderer.setAnimationLoop((now) => {
    if (waiting) {
      if (waiting === 1) { waiting = 2; Promise.race([film.warm(scene, camera, backdrop), new Promise((go) => { setTimeout(go, 3000); })]).catch(console.error).then(() => { waiting = 0; }); }
      return;
    }
    clock.update(now);
    const raw = clock.getDelta(), dt = Math.min(cine ? 0.3 : 0.05, raw) * rate;
    cine?.step(dt);
    for (const set of cine ? [fx, cine.local] : [fx]) for (const f of [...set]) if (!f(dt)) set.delete(f);
    clouds.rotation.y += dt * 0.006;
    const moving = cine || fx.size || camTween || spin || shake > 0.002;
    if (cine || fx.size) cast = 2;
    dirty = moving ? 0.25 : Math.max(0, dirty - raw);
    if (cine?.moveCam) { } else if (camTween) {
      const c = camTween;
      c.t = Math.min(1, c.t + dt / 0.9);
      const k = ease(c.t), L = THREE.MathUtils.lerp;
      setCam(L(c.from.theta, c.az, k), L(c.from.phi, c.polar, k), L(c.from.radius, c.dist, k));
      if (c.t === 1) camTween = null;
    } else {
      if (spin) { const s = spherical(); setCam(s.theta + dt * spin, s.phi, s.radius); }
      controls.update();
    }
    idle += raw;
    if (!dirty) { pace.length = 0; if (idle < 1 / 25) return; }
    idle = 0;
    renderer.shadowMap.autoUpdate = cast > 0; cast--;
    if (dirty && !document.hidden) measure(raw * 1000);
    if (shake > 0.002) {
      const o = new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(shake);
      camera.position.add(o); draw(); camera.position.sub(o);
      shake *= Math.exp(-6 * dt);
    } else draw();
  });

  return {
    set, move, strike, skip, setMarks,
    get busy() { return !!cine; }, pick, isCorner, drag, controls, resize,
    boing(sq) { sfx.boing(); jelly(map.get(sq), 0.24); },
    side(c, instant) { side = c; moveCamera(instant); },
    film,
    toggleTop() { topView = !topView; moveCamera(false); return topView; },
    spin(v) { spin = calm ? 0 : v; },
  };
}

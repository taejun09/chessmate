import { LINES } from '/voice.js';

let ctx, white, brown, out, bus, hard, scene, hall, office, grit, voiceBus, meter, muted = false;
try { muted = localStorage.getItem('chess:muted') === '1'; } catch {}
export const isMuted = () => muted;
export function setMuted(v) {
  muted = v;
  if (v) hush();
  if (out) out.gain.setTargetAtTime(v ? 0 : 0.9, ctx.currentTime, 0.03);
  try { localStorage.setItem('chess:muted', v ? '1' : '0'); } catch {}
}
function wake() {
  if (!ctx) {
    ctx = new AudioContext();
    const press = ctx.createDynamicsCompressor();
    press.threshold.value = -16; press.ratio.value = 6; press.attack.value = 0.002; press.release.value = 0.22;
    out = ctx.createGain(); out.gain.value = muted ? 0 : 0.9; out.connect(ctx.destination);
    const half = ctx.createGain(), soft = ctx.createWaveShaper();
    half.gain.value = 0.25; soft.curve = Float32Array.from({ length: 4097 }, (_, i) => { const x = (i / 2048 - 1) * 4, a = Math.abs(x); return Math.sign(x) * (a < 0.6 ? a : 0.6 + 0.38 * Math.tanh((a - 0.6) / 0.38)); });
    press.connect(half).connect(soft).connect(out);
    bus = ctx.createGain(); hard = ctx.createGain();
    bus.connect(press); hard.connect(press);
    hall = echo(2.6, 2.4, 2600); office = echo(0.45, 3, 4200);
    hall.connect(hard); office.connect(bus);
    grit = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh((i / 512 - 1) * 3.2));
    scene = [ctx.createGain(), ctx.createGain()]; scene[0].connect(bus); scene[1].connect(hard);
    voiceBus = ctx.createGain(); voiceBus.gain.value = 1.15;
    meter = ctx.createAnalyser(); meter.fftSize = 512; voiceBus.connect(meter).connect(ctx.destination);
    if (location.pathname !== '/') for (const key of Object.keys(LINES)) fetch(`/voice/${key}.mp3`).then((q) => (q.ok ? q.arrayBuffer() : Promise.reject(q.status))).then((b) => ctx.decodeAudioData(b)).then((b) => { clips[key] = b; }).catch(() => {});
  }
  if (ctx.state === 'suspended') ctx.resume();
  if (!white) {
    const n = ctx.sampleRate * 3;
    [white, brown] = [0, 1].map(() => ctx.createBuffer(1, n, ctx.sampleRate));
    const w = white.getChannelData(0), d = brown.getChannelData(0);
    for (let i = 0, low = 0; i < n; i++) { w[i] = Math.random() * 2 - 1; low = (low + 0.02 * w[i]) / 1.02; d[i] = low * 3.5; }
  }
}
function echo(sec, fall, bright) {
  const n = Math.floor(ctx.sampleRate * sec), ir = ctx.createBuffer(2, n, ctx.sampleRate), c = ctx.createConvolver(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  for (const ch of [0, 1]) { const d = ir.getChannelData(ch); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** fall * Math.min(1, i / 300); }
  c.buffer = ir; f.type = 'lowpass'; f.frequency.value = bright; g.connect(f).connect(c);
  return { in: g, connect: (to) => c.connect(to) };
}
for (const t of ['pointerdown', 'keydown']) addEventListener(t, () => { try { wake(); } catch {} }, { capture: true });
const ready = () => !muted && ctx?.state === 'running' && !document.hidden;

const rnd = (a, b) => a + Math.random() * (b - a);
function curve(param, points, t, from) {
  param.setValueAtTime(from ?? points[0][1], t);
  for (const [at, v] of points) param.exponentialRampToValueAtTime(Math.max(0.00005, v), t + at + 0.0005);
}
function tail(node, t, { g, dur, pan = 0, wet = 0, room = hall, loud = false }) {
  const v = ctx.createGain(), p = ctx.createStereoPanner(), to = scene[loud ? 1 : 0];
  curve(v.gain, g, t, 0.00005);
  if (Array.isArray(pan)) { p.pan.setValueAtTime(pan[0], t); p.pan.linearRampToValueAtTime(pan[1], t + dur); } else p.pan.value = Math.max(-1, Math.min(1, pan));
  node.connect(v).connect(p).connect(to);
  if (wet) { const w = ctx.createGain(); w.gain.value = wet; p.connect(w).connect(room.in); }
}
function air({ at = 0, src = white, type = 'bandpass', f, q = 0.8, dur, drive = false, rate = 1, ...end }) {
  const t = ctx.currentTime + at, s = ctx.createBufferSource(), b = ctx.createBiquadFilter();
  s.buffer = src; s.loop = true; s.playbackRate.value = rate; b.type = type; b.Q.value = q; curve(b.frequency, f, t);
  let last = s.connect(b);
  if (drive) { const w = ctx.createWaveShaper(); w.curve = grit; last = last.connect(w); }
  tail(last, t, { dur, ...end });
  s.start(t, rnd(0, 2)); s.stop(t + dur);
}
function osc({ at = 0, wave = 'sine', f, dur, low, ...end }) {
  const t = ctx.currentTime + at, o = ctx.createOscillator();
  o.type = wave; curve(o.frequency, f, t);
  let last = o;
  if (low) { const b = ctx.createBiquadFilter(); b.type = 'lowpass'; b.frequency.value = low; last = o.connect(b); }
  tail(last, t, { dur, ...end });
  o.start(t); o.stop(t + dur);
}
const hit = (f, vol, dur, more = {}) => osc({ f: [[0, f]], g: [[0.002, vol], [dur * 0.5, vol * 0.12], [dur * 2, 0.00005]], dur: dur * 2 + 0.02, ...more });
export function cut(fade = 0.12) {
  if (!ctx || !scene) return;
  const old = scene;
  for (const g of old) g.gain.setTargetAtTime(0, ctx.currentTime, fade);
  setTimeout(() => { for (const g of old) g.disconnect(); }, fade * 8000);
  scene = [ctx.createGain(), ctx.createGain()]; scene[0].connect(bus); scene[1].connect(hard);
}
const clips = {}, wave = new Uint8Array(512);
let now = null;
export function hush() {
  if (now?.src) { try { now.src.stop(); } catch {} }
  now = null;
  if (bus) { bus.gain.cancelScheduledValues(ctx.currentTime); bus.gain.setTargetAtTime(1, ctx.currentTime, 0.1); }
}
export function speak(key) {
  hush();
  const sec = LINES[key].sec, line = (now = { key, start: performance.now(), sec });
  if (!ready() || !clips[key]) return;
  line.src = ctx.createBufferSource(); line.src.buffer = clips[key]; line.src.connect(voiceBus); line.src.start();
  bus.gain.setTargetAtTime(0.42, ctx.currentTime, 0.04);
  line.src.onended = () => { if (now === line) hush(); };
}
export function mouth(...keys) {
  if (!now || !keys.includes(now.key)) return 0;
  const t = (performance.now() - now.start) / 1000;
  if (t > now.sec) return 0;
  if (!now.src) return 0.55 * Math.abs(Math.sin(t * 9.5)) * (0.6 + 0.4 * Math.sin(t * 4.1));
  meter.getByteTimeDomainData(wave);
  let sum = 0; for (const v of wave) sum += ((v - 128) / 128) ** 2;
  return Math.min(1, Math.sqrt(sum / wave.length) * 4.2);
}
const effects = {
  move() {
    const k = rnd(0.94, 1.06);
    air({ type: 'highpass', f: [[0, 2600]], g: [[0.001, 0.2], [0.014, 0.00005]], dur: 0.02 });
    hit(415 * k, 0.4, 0.07, { wet: 0.12, room: office }); hit(905 * k, 0.24, 0.045); hit(1630 * k, 0.12, 0.03);
    air({ src: brown, type: 'lowpass', f: [[0, 260]], g: [[0.004, 0.5], [0.09, 0.00005]], dur: 0.1 });
  },
  capture() {
    effects.move();
    hit(300, 0.26, 0.12, { at: 0.045, wet: 0.15, room: office }); hit(760, 0.14, 0.07, { at: 0.045 });
    air({ at: 0.045, f: [[0, 1500], [0.1, 500]], g: [[0.003, 0.3], [0.12, 0.00005]], dur: 0.13 });
  },
  boing(p = 1) { osc({ f: [[0, 190 * p], [0.07, 420 * p], [0.19, 230 * p]], g: [[0.01, 0.12], [0.08, 0.1], [0.2, 0.00005]], dur: 0.21 }); },
  alert() { for (const [at, f] of [[0, 880], [0.09, 1320]]) osc({ at, wave: 'triangle', f: [[0, f], [0.06, f * 1.02]], g: [[0.004, 0.16], [0.14, 0.00005]], dur: 0.15, wet: 0.2 }); },

  room(sec = 4) {
    const hold = (v) => [[0.5, v], [sec, v], [sec + 0.6, 0.00005]], dur = sec + 0.7;
    air({ src: brown, type: 'lowpass', f: [[0, 170]], g: hold(0.3), dur });
    air({ f: [[0, 780]], q: 0.5, g: hold(0.018), dur, pan: -0.4 });
    air({ f: [[0, 3100]], q: 0.6, g: hold(0.007), dur, pan: 0.5 });
    hit(120, 0.014, 0.1); osc({ f: [[0, 120]], g: hold(0.012), dur }); osc({ f: [[0, 317]], g: hold(0.004), dur, pan: 0.6 });
    for (const pan of [-0.75, -0.3, 0.35, 0.8]) for (let t = rnd(0.1, 0.6); t < sec; t += rnd(0.3, 1.1))
      for (let n = Math.floor(rnd(2, 7)); n-- && t < sec; t += rnd(0.07, 0.15)) {
        const v = rnd(0.5, 1) * 0.055;
        air({ at: t, f: [[0, rnd(2300, 4200)]], q: 2, g: [[0.001, v], [0.018, 0.00005]], dur: 0.025, pan, wet: 0.35, room: office });
        air({ at: t + 0.004, f: [[0, 420]], q: 2, g: [[0.002, v * 1.4], [0.03, 0.00005]], dur: 0.035, pan });
      }
    for (let t = 1.1; t < sec - 0.8; t += rnd(1.8, 3)) {
      const pan = rnd(-0.8, 0.8); let k = t;
      for (let n = Math.floor(rnd(4, 8)); n--; k += rnd(0.09, 0.17)) air({ at: k, f: [[0, rnd(700, 1900)], [0.08, rnd(700, 1900)]], q: 5, g: [[0.02, 0.05], [0.09, 0.00005]], dur: 0.1, pan, wet: 0.5, room: office });
      hit(1050, 0.012, 0.05, { at: k + 0.03, pan });
    }
  },
  radar() { osc({ f: [[0, 1180], [0.9, 1120]], g: [[0.004, 0.13], [0.9, 0.00005]], dur: 0.95, wet: 0.5, room: hall }); hit(2360, 0.03, 0.3); hit(62, 0.3, 0.5); },
  digits(i = 0) {
    for (let k = 0; k < 11; k++) {
      const f = 1250 + ((k * 397 + i * 173) % 1100);
      osc({ at: k * 0.028, wave: 'square', f: [[0, f]], low: 4200, g: [[0.001, 0.035], [0.02, 0.00005]], dur: 0.024, pan: 0.25 });
      air({ at: k * 0.028, type: 'highpass', f: [[0, 5200]], g: [[0.001, 0.03], [0.006, 0.00005]], dur: 0.01, pan: 0.25 });
    }
  },
  lock(i = 0) {
    air({ f: [[0, 900], [0.09, 3600]], q: 3, g: [[0.05, 0.1], [0.1, 0.00005]], dur: 0.11 });
    for (const at of [0.09, 0.17]) osc({ at, wave: 'triangle', f: [[0, 1760 + i * 110]], g: [[0.002, 0.17], [0.05, 0.13], [at === 0.17 ? 0.26 : 0.07, 0.00005]], dur: 0.28, wet: 0.3, room: office });
    hit(74, 0.5, 0.28, { at: 0.09 });
  },
  alarm() {
    for (let k = 0; k < 3; k++) for (const d of [1, 1.007]) osc({ at: k * 0.42, wave: 'sawtooth', f: [[0, 430 * d], [0.3, 660 * d], [0.36, 640 * d]], low: 1700, g: [[0.03, 0.11], [0.3, 0.11], [0.38, 0.00005]], dur: 0.4, wet: 0.55, room: office });
  },
  squelch() {
    air({ type: 'highpass', f: [[0, 1500]], g: [[0.002, 0.16], [0.05, 0.05], [0.13, 0.00005]], dur: 0.14 });
    hit(1420, 0.05, 0.05, { at: 0.02 }); air({ f: [[0, 400]], g: [[0.001, 0.3], [0.012, 0.00005]], dur: 0.015 });
  },
  order() {
    air({ f: [[0, 420], [0.13, 2100], [0.22, 700]], q: 1.2, g: [[0.1, 0.34], [0.24, 0.00005]], dur: 0.25, pan: [-0.3, 0.3] });
    osc({ at: 0.13, f: [[0, 130], [0.5, 42]], g: [[0.004, 0.75], [0.7, 0.00005]], dur: 0.75, wet: 0.3, loud: true });
    air({ at: 0.13, src: brown, type: 'lowpass', f: [[0, 900], [0.3, 120]], g: [[0.004, 0.6], [0.35, 0.00005]], dur: 0.4, loud: true });
  },
  thumb() { hit(1245, 0.1, 0.32, { wet: 0.3 }); hit(1865, 0.08, 0.45, { at: 0.09, wet: 0.3 }); },

  cruise(sec = 5.7) {
    cut(0.1);
    const hold = (v) => [[0.25, v], [sec - 0.6, v], [sec, 0.00005]], dur = sec + 0.05;
    air({ at: 0, f: [[0, 500], [0.5, 1700], [1.2, 420]], g: [[0.35, 0.4], [1.3, 0.00005]], dur: 1.35, pan: [-0.8, 0.6], wet: 0.4 });
    air({ src: brown, type: 'lowpass', f: [[0, 190], [sec, 330]], g: hold(0.75), dur });
    air({ f: [[0, 620], [sec, 900]], q: 0.7, g: hold(0.075), dur, pan: -0.25 });
    air({ f: [[0, 2600], [sec, 3300]], q: 0.9, g: hold(0.028), dur, pan: 0.3 });
    for (const [f, v] of [[1480, 0.011], [1494, 0.011], [2965, 0.005]]) osc({ wave: 'sawtooth', low: 5200, f: [[0, f * 0.94], [sec, f * 1.1]], g: hold(v), dur });
    for (let t = 1.5; t < sec - 1; t += 2.1) {
      air({ at: t, f: [[0, 1100], [0.6, 1700]], q: 2.2, g: [[0.35, 0.055], [0.65, 0.00005]], dur: 0.7 });
      air({ at: t + 0.85, f: [[0, 900], [0.7, 480]], q: 1.8, g: [[0.12, 0.06], [0.75, 0.00005]], dur: 0.8 });
    }
  },
  jet() {
    const p = 1.25, end = 4.2;
    for (const [f, v] of [[2050, 0.035], [2085, 0.03], [3120, 0.014]]) osc({ wave: 'sawtooth', low: 6500, f: [[0, f * 0.9], [p - 0.2, f], [p + 0.35, f * 0.52], [end, f * 0.4]], g: [[0.5, v * 0.3], [p, v], [p + 0.5, v * 0.3], [2.6, 0.00005]], dur: 2.7, pan: [-0.9, 0.9], wet: 0.25 });
    air({ f: [[0, 420], [p, 2300], [p + 0.5, 520], [end, 170]], q: 0.7, g: [[0.6, 0.12], [p, 0.6], [p + 0.7, 0.22], [end, 0.00005]], dur: end, pan: [-0.8, 0.8], wet: 0.45, loud: true });
    air({ src: brown, type: 'lowpass', f: [[0, 160], [p + 0.1, 900], [end, 110]], drive: true, g: [[0.8, 0.1], [p + 0.12, 0.42], [2.2, 0.16], [end, 0.00005]], dur: end, pan: [-0.5, 0.6], wet: 0.3, loud: true });
    for (let k = 0; k < 26; k++) air({ at: p + 0.1 + k * 0.05 + rnd(0, 0.03), src: brown, f: [[0, rnd(160, 520)]], q: 1.5, drive: true, g: [[0.003, 0.2 * (1 - k / 26)], [0.05, 0.00005]], dur: 0.06, pan: k / 26 - 0.2, loud: true });
  },
  launch(pan = 0) {
    hit(240, 0.25, 0.05); air({ type: 'highpass', f: [[0, 3000]], g: [[0.001, 0.25], [0.02, 0.00005]], dur: 0.03, pan });
    air({ at: 0.03, src: brown, type: 'lowpass', f: [[0, 1500], [0.3, 300]], drive: true, g: [[0.01, 0.4], [0.35, 0.00005]], dur: 0.4, pan, loud: true });
    air({ at: 0.03, f: [[0, 900], [0.1, 3400], [0.75, 1300]], q: 0.9, g: [[0.03, 0.3], [0.4, 0.16], [0.8, 0.00005]], dur: 0.85, pan: [pan, -pan * 0.4], wet: 0.3 });
    osc({ at: 0.05, f: [[0, 2300], [0.7, 900]], g: [[0.1, 0.035], [0.65, 0.05], [0.72, 0.00005]], dur: 0.75, pan });
  },

  boom(pan = 0) {
    const k = rnd(0.88, 1.12);
    air({ type: 'highpass', f: [[0, 1800]], g: [[0.0008, 0.9], [0.03, 0.00005]], dur: 0.04, pan, loud: true, wet: 0.3 });
    air({ type: 'lowpass', f: [[0, 5200 * k], [0.12, 1400], [1.1, 90]], drive: true, g: [[0.003, 0.62], [0.25, 0.32], [1.3, 0.00005]], dur: 1.35, pan: pan * 0.6, loud: true, wet: 0.5 });
    air({ src: brown, type: 'lowpass', f: [[0, 420], [1.8, 70]], drive: true, g: [[0.01, 0.6], [0.5, 0.35], [2, 0.00005]], dur: 2.05, loud: true });
    osc({ f: [[0, 128 * k], [0.12, 58 * k], [1, 27]], g: [[0.003, 0.95], [0.3, 0.6], [1.15, 0.00005]], dur: 1.2, loud: true });
    for (let i = 0; i < 16; i++) { const at = 0.18 + rnd(0, 1) ** 1.6 * 1.3; air({ at, f: [[0, rnd(900, 5200)]], q: 5, g: [[0.001, rnd(0.03, 0.13)], [rnd(0.015, 0.06), 0.00005]], dur: 0.07, pan: rnd(-0.9, 0.9), wet: 0.2 }); }
    air({ at: 0.34, src: brown, type: 'lowpass', f: [[0, 480], [0.7, 120]], g: [[0.02, 0.35], [0.8, 0.00005]], dur: 0.85, pan: -pan, loud: true });
  },
  shatter(pan = 0) {
    for (const [f, v, d] of [[380, 0.6, 0.09], [820, 0.42, 0.07], [1490, 0.3, 0.05], [2710, 0.18, 0.04]]) hit(f * rnd(0.93, 1.07), v, d, { at: 0.03, pan, wet: 0.2, loud: true });
    for (let i = 0; i < 9; i++) { const f = rnd(700, 2600), at = 0.09 + i * rnd(0.025, 0.06); hit(f, 0.1 * (1 - i / 11), 0.035, { at, pan: pan + rnd(-0.4, 0.4) }); air({ at, type: 'highpass', f: [[0, 2400]], g: [[0.001, 0.08], [0.01, 0.00005]], dur: 0.015, pan }); }
    osc({ at: 0.05, f: [[0, 520], [0.75, 1500]], g: [[0.05, 0.05], [0.8, 0.00005]], dur: 0.85, pan, wet: 0.3 });
  },
  splat() {
    osc({ f: [[0, 210], [0.16, 62]], g: [[0.002, 0.8], [0.22, 0.00005]], dur: 0.24, loud: true });
    air({ type: 'lowpass', f: [[0, 2600], [0.14, 240]], g: [[0.003, 0.6], [0.2, 0.00005]], dur: 0.22, loud: true });
    for (const [f, d] of [[1980, 0.5], [3170, 0.35], [4720, 0.2]]) hit(f, 0.045, d, { wet: 0.3 });
  },
  slide() {
    for (let k = 0; k < 9; k++) osc({ at: k * 0.062, wave: 'triangle', f: [[0, 1250 - k * 75], [0.045, 1480 - k * 85]], g: [[0.012, 0.13], [0.052, 0.00005]], dur: 0.055 });
  },
};
export const play = Object.fromEntries(Object.entries(effects).map(([k, fn]) => [k, (...a) => { if (ready()) fn(...a); }]));

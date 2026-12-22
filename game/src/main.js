// TURBO TIDE KARTS — Sunset Cove Grand Prix.
// An original top-down kart racer on Canvas 2D: eight karts on a starting grid, seven AI
// rivals, item crates (comet boost / bubble shield / peel trap), boost pads, drift boost,
// lap counter, live position, minimap, countdown and a finish you can cross first.
// No libraries, no assets, no network: every pixel and sound is procedural.
'use strict';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
let W = 1280, H = 720, DPR = 1;
function resize() {
  DPR = Math.min(2, window.devicePixelRatio || 1);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
}
window.addEventListener('resize', resize); resize();

const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
function angDiff(a, b) { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; }
function mulberry(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const rng = mulberry(20261222);
const fmtTime = (s) => { if (!isFinite(s)) return '--:--.-'; const m = Math.floor(s / 60), ss = s - m * 60; return m + ':' + (ss < 10 ? '0' : '') + ss.toFixed(1); };
const ordinal = (n) => n + (['th', 'st', 'nd', 'rd'][((n % 100) > 10 && (n % 100) < 14) ? 0 : Math.min(n % 10, 4)] || 'th');

// ---------------------------------------------------------------- track spline
const CTRL = [
  [350, 1240], [950, 1300], [1550, 1240], [2080, 1340], [2420, 1130], [2340, 790],
  [2560, 470], [2240, 230], [1760, 350], [1400, 170], [950, 330], [590, 175],
  [300, 360], [470, 660], [260, 920],
];
const N = 720, TRACK_W = 196;
const pts = [], tang = [], norm = [];
(function buildTrack() {
  const per = N / CTRL.length;
  for (let i = 0; i < CTRL.length; i++) {
    const p0 = CTRL[(i - 1 + CTRL.length) % CTRL.length], p1 = CTRL[i];
    const p2 = CTRL[(i + 1) % CTRL.length], p3 = CTRL[(i + 2) % CTRL.length];
    for (let j = 0; j < per; j++) {
      const t = j / per, t2 = t * t, t3 = t2 * t;
      pts.push({
        x: 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
        y: 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
      });
    }
  }
  for (let i = 0; i < N; i++) {
    const a = pts[(i - 1 + N) % N], b = pts[(i + 1) % N];
    const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1;
    tang.push({ x: dx / l, y: dy / l }); norm.push({ x: -dy / l, y: dx / l });
  }
})();
const START_IDX = 64; // on the bottom straight, heading east
const at = (idx, lateral = 0) => {
  const i = ((Math.round(idx) % N) + N) % N;
  return { x: pts[i].x + norm[i].x * lateral, y: pts[i].y + norm[i].y * lateral, i };
};
function nearestIdx(x, y, around) {
  let best = around, bd = Infinity;
  const span = around == null ? N : 90;
  const base = around == null ? 0 : around - 45;
  for (let k = 0; k < span; k++) {
    const i = ((base + k) % N + N) % N;
    const dx = pts[i].x - x, dy = pts[i].y - y, d = dx * dx + dy * dy;
    if (d < bd) { bd = d; best = i; }
  }
  return { idx: best, dist: Math.sqrt(bd) };
}

// ---------------------------------------------------------------- scenery (seeded, off-track)
const decor = [];
(function buildDecor() {
  const r = mulberry(777);
  for (let tries = 0; tries < 2600 && decor.length < 240; tries++) {
    const x = 60 + r() * 2680, y = 60 + r() * 1420;
    if (nearestIdx(x, y, null).dist < TRACK_W / 2 + 46) continue;
    const kind = r();
    decor.push({ x, y, s: 0.75 + r() * 0.7, kind: kind < 0.52 ? 'tree' : kind < 0.68 ? 'palm' : kind < 0.8 ? 'rock' : kind < 0.9 ? 'bush' : 'flower', hue: r() });
  }
  // tire stacks + cones hugging a few corners
  for (const f of [0.24, 0.42, 0.63, 0.86]) {
    for (let k = -2; k <= 2; k++) {
      const p = at(f * N + k * 7, TRACK_W / 2 + 26);
      decor.push({ x: p.x, y: p.y, s: 1, kind: 'tires', hue: (k + 2) / 4 });
      const q = at(f * N + k * 7 + 3, -TRACK_W / 2 - 20);
      decor.push({ x: q.x, y: q.y, s: 1, kind: 'cone', hue: 0 });
    }
  }
})();

// ---------------------------------------------------------------- racers & items
const RACERS = [
  { name: 'YOU', color: '#e63b2e', dark: '#8f1d14', suit: '#ffd23e' },
  { name: 'MIO', color: '#2e9be6', dark: '#14507c', suit: '#ffffff' },
  { name: 'ZARA', color: '#9b3de6', dark: '#55187f', suit: '#ffd7f2' },
  { name: 'PICO', color: '#31c453', dark: '#166b2c', suit: '#fff3b0' },
  { name: 'LUNA', color: '#f2f2f2', dark: '#8a93a3', suit: '#3b4a8f' },
  { name: 'BRUNO', color: '#f07f13', dark: '#8a4305', suit: '#263238' },
  { name: 'IVY', color: '#12b5a5', dark: '#065f57', suit: '#ffe9a8' },
  { name: 'OTTO', color: '#e63b8f', dark: '#7f1450', suit: '#d9f7ff' },
];
const ITEMS = {
  comet: { label: 'COMET BOOST', icon: '★', color: '#ffb020' },
  bubble: { label: 'BUBBLE SHIELD', icon: '◎', color: '#4dd8ff' },
  peel: { label: 'PEEL TRAP', icon: '◠', color: '#ffe23e' },
};
let difficulty = 1; // 0 cruise, 1 grand prix, 2 turbo
let totalLaps = 3;
let state = 'menu'; // menu | countdown | race | finished | shot
let shotMode = new URLSearchParams(location.search).get('shot');
let karts = [], crates = [], pads = [], peels = [], particles = [], skids = [];
let raceTime = 0, countdownT = 0, banner = null, cam = { x: 1400, y: 760, zoom: 0.42 };
let shake = 0, lastPos = 8, muted = false, finishInfo = null;

function makeKart(i, gridPos) {
  const row = Math.floor(gridPos / 2), col = gridPos % 2;
  const idx = START_IDX - 16 - row * 13;
  const p = at(idx, col === 0 ? -42 : 42);
  const t = tang[p.i];
  return {
    i, name: RACERS[i].name, color: RACERS[i].color, dark: RACERS[i].dark, suit: RACERS[i].suit,
    x: p.x, y: p.y, vx: 0, vy: 0, heading: Math.atan2(t.y, t.x), steerVis: 0,
    idx: p.i, total: idx, startTotal: idx, lapStart: 0, bestLap: Infinity, lastLap: Infinity,
    item: null, itemTimer: 0, boost: 0, shield: 0, spin: 0, padCool: 0, finished: false, finishTime: 0,
    skill: 0.93 + rng() * 0.09, lane: (rng() - 0.5) * 90, lanePhase: rng() * TAU, offTrack: false,
    driftCharge: 0, wheel: 0,
  };
}
function resetRace() {
  // grid order: rivals shuffled, player starts 5th so there is a race to win
  const order = [1, 2, 3, 4, 0, 5, 6, 7];
  karts = order.map((ri, gp) => makeKart(ri, gp));
  crates = [];
  for (const f of [0.17, 0.36, 0.57, 0.80]) for (const lat of [-56, 0, 56]) {
    const p = at(f * N, lat); crates.push({ x: p.x, y: p.y, idx: p.i, active: true, timer: 0, phase: rng() * TAU });
  }
  pads = [0.10, 0.29, 0.49, 0.70, 0.93].map((f) => { const p = at(f * N, 0); return { x: p.x, y: p.y, idx: p.i }; });
  peels = []; particles = []; skids = [];
  raceTime = 0; banner = null; finishInfo = null; lastPos = 5;
}
const player = () => karts.find((k) => k.i === 0);
const progressOf = (k) => (k.total - START_IDX) / N; // laps past the start line
const lapOf = (k) => clamp(Math.floor(progressOf(k)) + 1, 1, totalLaps);
function standings() { return [...karts].sort((a, b) => (b.finished - a.finished) || (progressOf(b) - progressOf(a))); }
const posOf = (k) => standings().indexOf(k) + 1;

// ---------------------------------------------------------------- input
const keys = {};
let mouse = { x: 0, y: 0, down: false };
addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  keys[e.code] = true; ensureAudio();
  if (e.code === 'KeyM') muted = !muted;
  if (state === 'menu' && (e.code === 'Enter' || e.code === 'Space')) startCountdown();
  else if ((state === 'race' || state === 'countdown') && e.code === 'KeyR') startCountdown();
  else if (state === 'finished' && (e.code === 'Enter' || e.code === 'KeyR')) startCountdown();
  if (state === 'race' && (e.code === 'Space' || e.code === 'KeyE')) useItem(player());
  if (e.code === 'KeyP' && (state === 'race')) { state = 'paused'; }
  else if (e.code === 'KeyP' && state === 'paused') { state = 'race'; }
});
addEventListener('keyup', (e) => { keys[e.code] = false; });
canvas.addEventListener('pointermove', (e) => { mouse.x = e.clientX; mouse.y = e.clientY; });
canvas.addEventListener('pointerdown', (e) => {
  mouse.down = true; mouse.x = e.clientX; mouse.y = e.clientY; ensureAudio();
  if (e.button === 2 && state === 'race') useItem(player());
  handleClick(e.clientX, e.clientY);
});
addEventListener('pointerup', () => { mouse.down = false; });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

const buttons = [];
function handleClick(x, y) {
  for (const b of buttons) if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) { b.fn(); return; }
}
function startCountdown() {
  resetRace(); state = 'countdown'; countdownT = 3.6; lastPos = 5;
  statusEl.textContent = 'Countdown started. Good luck!';
}

// ---------------------------------------------------------------- audio (procedural)
let AC = null, engineOsc = null, engineGain = null;
function ensureAudio() {
  if (AC || shotMode) return;
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    engineOsc = AC.createOscillator(); engineOsc.type = 'sawtooth'; engineOsc.frequency.value = 60;
    const f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 700;
    engineGain = AC.createGain(); engineGain.gain.value = 0;
    engineOsc.connect(f).connect(engineGain).connect(AC.destination); engineOsc.start();
  } catch { AC = null; }
}
function beep(freq, dur, type = 'square', vol = 0.12, when = 0) {
  if (!AC || muted) return;
  const o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime + when;
  o.type = type; o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(AC.destination); o.start(t); o.stop(t + dur + 0.02);
}
const sfx = {
  count: () => beep(440, 0.16), go: () => { beep(880, 0.45, 'square', 0.16); beep(1320, 0.45, 'square', 0.08, 0.02); },
  pickup: () => { beep(740, 0.09, 'sine', 0.16); beep(1180, 0.14, 'sine', 0.16, 0.07); },
  boost: () => beep(300, 0.35, 'sawtooth', 0.1),
  spin: () => { beep(900, 0.3, 'triangle', 0.14); beep(500, 0.35, 'triangle', 0.12, 0.12); },
  lap: () => { beep(660, 0.12, 'sine', 0.15); beep(990, 0.2, 'sine', 0.15, 0.1); },
  fanfare: () => [523, 659, 784, 1046].forEach((f, i) => beep(f, 0.32, 'triangle', 0.16, i * 0.14)),
};

// ---------------------------------------------------------------- race logic
function grantItem(k) {
  const pos = posOf(k), r = rng();
  k.item = pos <= 2 ? (r < 0.55 ? 'peel' : r < 0.85 ? 'bubble' : 'comet')
    : pos >= 6 ? (r < 0.6 ? 'comet' : r < 0.85 ? 'bubble' : 'peel')
    : (r < 0.42 ? 'comet' : r < 0.72 ? 'bubble' : 'peel');
  k.itemTimer = 0.8 + rng() * 2.2;
  if (k.i === 0) { sfx.pickup(); showBanner(ITEMS[k.item].icon + ' ' + ITEMS[k.item].label, 'SPACE / right-click to use', 1.4, ITEMS[k.item].color); }
}
function useItem(k) {
  if (!k || !k.item || k.spin > 0) return;
  const it = k.item; k.item = null;
  if (it === 'comet') { k.boost = Math.max(k.boost, 2.1); if (k.i === 0) sfx.boost(); burst(k.x, k.y, '#ffb020', 18, 160); }
  if (it === 'bubble') { k.shield = 6; burst(k.x, k.y, '#4dd8ff', 14, 120); }
  if (it === 'peel') {
    const bx = k.x - Math.cos(k.heading) * 44, by = k.y - Math.sin(k.heading) * 44;
    peels.push({ x: bx, y: by, owner: k.i, age: 0 }); burst(bx, by, '#ffe23e', 8, 80);
  }
}
function burst(x, y, color, n, spd) {
  for (let i = 0; i < n; i++) {
    const a = rng() * TAU, v = spd * (0.3 + rng() * 0.7);
    particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.5 + rng() * 0.6, t: 0, color, size: 2 + rng() * 4, grav: 0 });
  }
}
function confetti(x, y) {
  const cols = ['#e63b2e', '#ffb020', '#31c453', '#2e9be6', '#e63b8f', '#ffe23e'];
  for (let i = 0; i < 130; i++) particles.push({
    x: x + (rng() - 0.5) * 560, y: y - 130 + rng() * 240, vx: (rng() - 0.5) * 90, vy: 40 + rng() * 110,
    life: 1.6 + rng() * 1.4, t: 0, color: cols[i % cols.length], size: 3 + rng() * 4, grav: 55, rect: true, rot: rng() * TAU,
  });
}
function showBanner(main, sub, dur, color = '#ffffff') { banner = { main, sub, t: 0, dur, color }; }

function stepKart(k, dt, input) {
  const near = nearestIdx(k.x, k.y, k.idx);
  let dIdx = near.idx - k.idx;
  if (dIdx > N / 2) dIdx -= N; if (dIdx < -N / 2) dIdx += N;
  k.idx = near.idx; k.total += dIdx;
  k.offTrack = near.dist > TRACK_W / 2 - 6;

  const fx = Math.cos(k.heading), fy = Math.sin(k.heading);
  let fSpeed = k.vx * fx + k.vy * fy;
  const latX = k.vx - fx * fSpeed, latY = k.vy - fy * fSpeed;
  const drifting = input.drift && Math.abs(fSpeed) > 170 && input.steer !== 0;
  const grip = drifting ? 2.2 : 9;
  k.vx -= latX * Math.min(1, grip * dt); k.vy -= latY * Math.min(1, grip * dt);

  const baseMax = k.i === 0 ? 438 : (398 + difficulty * 26) * k.skill;
  let maxSpeed = baseMax;
  if (k.boost > 0) maxSpeed = 585;
  if (k.offTrack && k.boost <= 0) maxSpeed = Math.min(maxSpeed, 205);
  if (k.spin > 0) { k.heading += dt * 11; maxSpeed = 60; }
  const steerRate = (drifting ? 3.1 : 2.35) * clamp(Math.abs(fSpeed) / 190, 0, 1) * (fSpeed < 0 ? -1 : 1);
  if (k.spin <= 0) k.heading += input.steer * steerRate * dt;
  k.steerVis = lerp(k.steerVis, input.steer, Math.min(1, dt * 10));

  if (input.throttle > 0 && fSpeed < maxSpeed) { k.vx += fx * 360 * input.throttle * dt; k.vy += fy * 360 * input.throttle * dt; }
  if (input.throttle < 0) {
    if (fSpeed > 30) { k.vx -= fx * 520 * dt; k.vy -= fy * 520 * dt; }
    else if (fSpeed > -130) { k.vx -= fx * 240 * dt; k.vy -= fy * 240 * dt; }
  }
  if (k.boost > 0) { k.vx += fx * 430 * dt; k.vy += fy * 430 * dt; }
  const drag = k.offTrack ? 1.15 : 0.32;
  const sp = Math.hypot(k.vx, k.vy);
  if (sp > 0) { const ns = Math.max(0, sp - (drag * sp + 14) * dt); k.vx *= ns / sp; k.vy *= ns / sp; }
  k.x += k.vx * dt; k.y += k.vy * dt;
  k.x = clamp(k.x, 30, 2770); k.y = clamp(k.y, 30, 1490);
  k.wheel += fSpeed * dt * 0.09;
  k.boost = Math.max(0, k.boost - dt); k.shield = Math.max(0, k.shield - dt);
  k.spin = Math.max(0, k.spin - dt); k.padCool = Math.max(0, k.padCool - dt);

  // drift charge -> release boost
  if (drifting) { k.driftCharge = Math.min(1.4, k.driftCharge + dt); if (rng() < 0.75) particles.push({ x: k.x - fx * 22, y: k.y - fy * 22, vx: -k.vx * 0.12 + (rng() - 0.5) * 50, vy: -k.vy * 0.12 + (rng() - 0.5) * 50, life: 0.45, t: 0, color: k.driftCharge > 0.75 ? '#4dd8ff' : '#ffffff', size: 3 + rng() * 4, grav: 0 }); }
  else { if (k.driftCharge > 0.75) { k.boost = Math.max(k.boost, 0.85); if (k.i === 0) { sfx.boost(); showBanner('DRIFT BOOST!', '', 0.9, '#4dd8ff'); } } k.driftCharge = 0; }
  if (Math.abs(fSpeed) > 240 && rng() < 0.5) skids.push({ x: k.x - fx * 20, y: k.y - fy * 20, a: k.heading, life: 2.4 });
  if (k.boost > 0 && rng() < 0.9) particles.push({ x: k.x - fx * 30, y: k.y - fy * 30, vx: -fx * 190 + (rng() - 0.5) * 60, vy: -fy * 190 + (rng() - 0.5) * 60, life: 0.32, t: 0, color: rng() < 0.5 ? '#ff8a1e' : '#ffd23e', size: 5 + rng() * 6, grav: 0 });
  if (k.offTrack && sp > 120 && rng() < 0.6) particles.push({ x: k.x, y: k.y + 8, vx: (rng() - 0.5) * 90, vy: (rng() - 0.5) * 90, life: 0.5, t: 0, color: '#7fae56', size: 3 + rng() * 4, grav: 0 });

  // boost pads
  if (k.padCool <= 0) for (const p of pads) {
    if (Math.hypot(p.x - k.x, p.y - k.y) < 52) { k.boost = Math.max(k.boost, 1.35); k.padCool = 2; if (k.i === 0) sfx.boost(); burst(k.x, k.y, '#37e0ff', 12, 130); break; }
  }
  // item crates
  if (!k.item) for (const c of crates) {
    if (c.active && Math.hypot(c.x - k.x, c.y - k.y) < 38) { c.active = false; c.timer = 6; grantItem(k); burst(c.x, c.y, '#ffe23e', 16, 150); break; }
  }
  // peel traps
  for (let i = peels.length - 1; i >= 0; i--) {
    const p = peels[i];
    if (p.age > 0.7 && Math.hypot(p.x - k.x, p.y - k.y) < 30) {
      peels.splice(i, 1);
      if (k.shield > 0) { k.shield = 0; burst(k.x, k.y, '#4dd8ff', 18, 170); if (k.i === 0) showBanner('SHIELD SAVED YOU!', '', 1.2, '#4dd8ff'); }
      else { k.spin = 1.15; k.vx *= 0.35; k.vy *= 0.35; burst(k.x, k.y, '#ffe23e', 18, 170); if (k.i === 0) { sfx.spin(); shake = 7; showBanner('PEELED OUT!', '', 1.2, '#ffe23e'); } }
    }
  }
  // AI uses its item after a beat
  if (k.i !== 0 && k.item) { k.itemTimer -= dt; if (k.itemTimer <= 0) useItem(k); }

  // lap / finish bookkeeping
  const prog = progressOf(k);
  if (!k.finished && prog >= totalLaps) {
    k.finished = true; k.finishTime = raceTime;
    if (k.i === 0) finishRace();
  }
}

function aiInput(k, dt) {
  const lookAhead = 26 + Math.hypot(k.vx, k.vy) * 0.055;
  const lane = clamp(k.lane + Math.sin(raceTime * 0.35 + k.lanePhase) * 34, -68, 68);
  const tp = at(k.idx + lookAhead, lane);
  const want = Math.atan2(tp.y - k.y, tp.x - k.x);
  const diff = angDiff(want, k.heading);
  // slow for curvature ahead
  const t1 = tang[k.idx], t2 = tang[((k.idx + 42) % N + N) % N];
  const curve = Math.abs(angDiff(Math.atan2(t2.y, t2.x), Math.atan2(t1.y, t1.x)));
  let throttle = curve > 0.85 ? 0.25 : curve > 0.5 ? 0.62 : 1;
  // gentle rubber-banding keeps the pack honest but beatable
  const gap = progressOf(k) - progressOf(player());
  if (gap > 0.16) throttle *= 0.82; else if (gap < -0.22) throttle = Math.min(1.12, throttle * 1.1);
  if (k.finished) throttle = 0.55;
  return { steer: clamp(diff * 2.4, -1, 1), throttle, drift: Math.abs(diff) > 0.62 && Math.hypot(k.vx, k.vy) > 300 };
}
function playerInput() {
  let steer = 0, throttle = 0;
  if (keys.ArrowLeft || keys.KeyA) steer -= 1;
  if (keys.ArrowRight || keys.KeyD) steer += 1;
  if (keys.ArrowUp || keys.KeyW) throttle = 1;
  if (keys.ArrowDown || keys.KeyS) throttle = -1;
  if (mouse.down && state === 'race') {
    // hold mouse: drive toward the pointer
    const wx = cam.x + (mouse.x - W / 2) / cam.zoom, wy = cam.y + (mouse.y - H / 2) / cam.zoom;
    const p = player(), want = Math.atan2(wy - p.y, wx - p.x);
    steer = clamp(angDiff(want, p.heading) * 2.2, -1, 1); throttle = 1;
  }
  return { steer, throttle, drift: !!(keys.ShiftLeft || keys.ShiftRight) };
}

function finishRace() {
  const pos = posOf(player());
  finishInfo = { pos, time: raceTime, bestLap: player().bestLap };
  state = 'finished'; confetti(player().x, player().y);
  if (pos === 1) sfx.fanfare(); else sfx.lap();
  statusEl.textContent = 'Finished ' + ordinal(pos) + ' of 8 in ' + fmtTime(raceTime);
}

let prevLap = 1, prevCount = 4;
function update(dt) {
  for (const c of crates) if (!c.active) { c.timer -= dt; if (c.timer <= 0) c.active = true; }
  for (const p of peels) p.age += dt;
  particles = particles.filter((p) => (p.t += dt) < p.life);
  for (const p of particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += (p.grav || 0) * dt; if (p.rot != null) p.rot += dt * 6; }
  skids = skids.filter((s) => (s.life -= dt) > 0);
  if (banner) { banner.t += dt; if (banner.t > banner.dur) banner = null; }
  shake = Math.max(0, shake - dt * 22);

  if (state === 'countdown') {
    countdownT -= dt;
    const c = Math.ceil(countdownT - 0.6);
    if (c !== prevCount && c >= 1 && c <= 3) { sfx.count(); }
    prevCount = c;
    if (countdownT <= 0.6) { state = 'race'; raceTime = 0; prevLap = 1; sfx.go(); showBanner('GO!', '', 0.9, '#5dff7a'); }
    // revving wobble on the grid
    for (const k of karts) if (rng() < 0.25) particles.push({ x: k.x - Math.cos(k.heading) * 28, y: k.y - Math.sin(k.heading) * 28, vx: -Math.cos(k.heading) * 70, vy: -Math.sin(k.heading) * 70, life: 0.4, t: 0, color: 'rgba(255,255,255,0.8)', size: 3 + rng() * 3, grav: 0 });
  } else if (state === 'race' || state === 'finished') {
    if (state === 'race') raceTime += dt;
    for (const k of karts) stepKart(k, dt, k.i === 0 ? (state === 'race' ? playerInput() : { steer: 0, throttle: 0.4, drift: false }) : aiInput(k, dt));
    // kart-vs-kart bumps
    for (let a = 0; a < karts.length; a++) for (let b = a + 1; b < karts.length; b++) {
      const A = karts[a], B = karts[b], dx = B.x - A.x, dy = B.y - A.y, d = Math.hypot(dx, dy);
      if (d > 0.01 && d < 46) {
        const push = (46 - d) / 2, ux = dx / d, uy = dy / d;
        A.x -= ux * push; A.y -= uy * push; B.x += ux * push; B.y += uy * push;
        const rel = (B.vx - A.vx) * ux + (B.vy - A.vy) * uy;
        if (rel < 0) { A.vx += ux * rel * 0.55; A.vy += uy * rel * 0.55; B.vx -= ux * rel * 0.55; B.vy -= uy * rel * 0.55; if (A.i === 0 || B.i === 0) shake = Math.max(shake, 3); }
      }
    }
    const p = player(), lap = lapOf(p);
    if (state === 'race' && lap !== prevLap) {
      const lt = raceTime - p.lapStart; p.lastLap = lt; p.bestLap = Math.min(p.bestLap, lt); p.lapStart = raceTime;
      sfx.lap();
      showBanner(lap === totalLaps ? 'FINAL LAP!' : 'LAP ' + lap + ' / ' + totalLaps, 'last lap ' + fmtTime(lt), 1.8, lap === totalLaps ? '#ffb020' : '#ffffff');
      prevLap = lap;
    }
    const pos = posOf(p);
    if (state === 'race' && pos !== lastPos && raceTime > 2) {
      if (pos < lastPos) showBanner(ordinal(pos).toUpperCase() + ' PLACE!', pos === 1 ? 'you lead the Grand Prix' : '', 1.1, '#5dff7a');
      lastPos = pos;
    }
  }
  // engine sound follows speed
  if (AC && engineGain) {
    const p = player(), sp = p ? Math.hypot(p.vx, p.vy) : 0;
    engineOsc.frequency.value = 55 + sp * 0.42 + (p && p.boost > 0 ? 40 : 0);
    engineGain.gain.value = muted || state === 'menu' ? 0 : 0.028 + Math.min(0.05, sp * 0.00012);
  }
  // camera
  const p = player();
  let tx = 1400, ty = 760, tz = Math.min(W / 2900, H / 1650);
  if (state !== 'menu' && p) {
    tx = p.x + p.vx * 0.32; ty = p.y + p.vy * 0.32;
    tz = clamp(Math.min(W, H * 1.6) / 1180, 0.62, 1.12) * (p.boost > 0 ? 0.94 : 1);
    if (state === 'countdown') { const g = at(START_IDX - 26, 0); tx = g.x + 120; ty = g.y; tz = clamp(Math.min(W, H * 1.6) / 1250, 0.6, 1.05); }
  }
  if (shotCam) { tx = shotCam.x; ty = shotCam.y; tz = shotCam.zoom; }
  const ease = state === 'menu' ? 0.04 : 0.09;
  cam.x = lerp(cam.x, tx, ease); cam.y = lerp(cam.y, ty, ease); cam.zoom = lerp(cam.zoom, tz, 0.06);
}

// ---------------------------------------------------------------- drawing helpers
function rr(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
function text(str, x, y, size, color = '#fff', align = 'center', weight = 800, shadow = true) {
  ctx.font = weight + ' ' + size + 'px "Trebuchet MS", "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  if (shadow) { ctx.fillStyle = 'rgba(10,20,30,0.55)'; ctx.fillText(str, x + 2, y + 3); }
  ctx.fillStyle = color; ctx.fillText(str, x, y);
}
const w2s = (x, y) => ({ x: (x - cam.x) * cam.zoom + W / 2, y: (y - cam.y) * cam.zoom + H / 2 });

function drawWorld(now) {
  // grass with mow stripes
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#4da653'); g.addColorStop(0.55, '#3f9a4c'); g.addColorStop(1, '#358544');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.translate(W / 2, H / 2); ctx.scale(cam.zoom, cam.zoom); ctx.translate(-cam.x, -cam.y);
  const vx0 = cam.x - W / 2 / cam.zoom - 120, vx1 = cam.x + W / 2 / cam.zoom + 120;
  const vy0 = cam.y - H / 2 / cam.zoom - 120, vy1 = cam.y + H / 2 / cam.zoom + 120;
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  for (let x = Math.floor(vx0 / 180) * 180; x < vx1; x += 360) ctx.fillRect(x, vy0, 180, vy1 - vy0);
  // pond inside the loop + sandy beach
  ctx.fillStyle = '#e8d29a'; ctx.beginPath(); ctx.ellipse(1400, 760, 430, 250, -0.15, 0, TAU); ctx.fill();
  const wg = ctx.createRadialGradient(1320, 700, 60, 1400, 760, 430);
  wg.addColorStop(0, '#57c8e8'); wg.addColorStop(1, '#1e7fb8');
  ctx.fillStyle = wg; ctx.beginPath(); ctx.ellipse(1400, 760, 392, 218, -0.15, 0, TAU); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 3;
  for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.ellipse(1400, 760, 120 + i * 62 + Math.sin(now * 1.4 + i) * 6, 62 + i * 34, -0.15, 0.3, 2.4); ctx.stroke(); }
  // beach umbrellas
  for (const [ux, uy, uc] of [[1080, 560, '#e63b2e'], [1720, 920, '#ffb020'], [1180, 950, '#2e9be6']]) {
    ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.beginPath(); ctx.ellipse(ux + 8, uy + 12, 34, 12, 0, 0, TAU); ctx.fill();
    for (let s = 0; s < 6; s++) { ctx.fillStyle = s % 2 ? '#ffffff' : uc; ctx.beginPath(); ctx.moveTo(ux, uy); ctx.arc(ux, uy, 36, s * TAU / 6, (s + 1) * TAU / 6); ctx.closePath(); ctx.fill(); }
  }

  const inView = (x, y, m = 160) => x > vx0 - m && x < vx1 + m && y > vy0 - m && y < vy1 + m;
  // track shadow, kerbs, asphalt
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (let i = 0; i < N; i++) {
    const a = pts[i], b = pts[(i + 1) % N];
    if (!inView(a.x, a.y)) continue;
    ctx.strokeStyle = 'rgba(20,50,30,0.35)'; ctx.lineWidth = TRACK_W + 34;
    ctx.beginPath(); ctx.moveTo(a.x, a.y + 10); ctx.lineTo(b.x, b.y + 10); ctx.stroke();
  }
  for (let i = 0; i < N; i++) {
    const a = pts[i], b = pts[(i + 1) % N];
    if (!inView(a.x, a.y)) continue;
    ctx.strokeStyle = Math.floor(i / 6) % 2 ? '#e63b2e' : '#f5f5f5'; ctx.lineWidth = TRACK_W + 26;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
  for (let i = 0; i < N; i++) {
    const a = pts[i], b = pts[(i + 1) % N];
    if (!inView(a.x, a.y)) continue;
    ctx.strokeStyle = i % 2 ? '#454b57' : '#4a505c'; ctx.lineWidth = TRACK_W;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
  // edge lines + centre dashes
  for (const side of [-1, 1]) {
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 5; ctx.beginPath();
    let pen = false;
    for (let i = 0; i <= N; i++) { const p = at(i % N, side * (TRACK_W / 2 - 9)); if (!inView(p.x, p.y)) { pen = false; continue; } if (!pen) { ctx.moveTo(p.x, p.y); pen = true; } else ctx.lineTo(p.x, p.y); }
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(255,214,64,0.75)'; ctx.lineWidth = 6; ctx.setLineDash([26, 30]); ctx.beginPath();
  let pen = false;
  for (let i = 0; i <= N; i++) { const p = pts[i % N]; if (!inView(p.x, p.y)) { pen = false; continue; } if (!pen) { ctx.moveTo(p.x, p.y); pen = true; } else ctx.lineTo(p.x, p.y); }
  ctx.stroke(); ctx.setLineDash([]);
  // skid marks
  ctx.strokeStyle = 'rgba(20,20,24,0.4)'; ctx.lineWidth = 7; ctx.lineCap = 'round';
  for (const s of skids) { ctx.globalAlpha = Math.min(0.5, s.life * 0.3); ctx.beginPath(); ctx.moveTo(s.x - Math.cos(s.a) * 8, s.y - Math.sin(s.a) * 8); ctx.lineTo(s.x + Math.cos(s.a) * 8, s.y + Math.sin(s.a) * 8); ctx.stroke(); }
  ctx.globalAlpha = 1;
  // start/finish checkered line
  drawChecker(START_IDX);
  // boost pads
  for (const p of pads) if (inView(p.x, p.y)) drawPad(p, now);
  // grid slots
  if (state === 'countdown' || state === 'menu' || shotMode === 'grid') {
    ctx.strokeStyle = 'rgba(255,255,255,0.65)'; ctx.lineWidth = 4;
    for (let gp = 0; gp < 8; gp++) {
      const row = Math.floor(gp / 2), col = gp % 2, p = at(START_IDX - 16 - row * 13, col === 0 ? -42 : 42);
      const t = tang[p.i], a = Math.atan2(t.y, t.x);
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(a); ctx.strokeRect(-30, -22, 60, 44); ctx.restore();
    }
  }
  // grandstand + flags near the start (outside, south)
  drawGrandstand(now);
  // scenery + karts sorted by y
  const drawables = [];
  for (const d of decor) if (inView(d.x, d.y, 90)) drawables.push({ y: d.y, fn: () => drawDecor(d, now) });
  for (const c of crates) if (c.active && inView(c.x, c.y)) drawables.push({ y: c.y + 14, fn: () => drawCrate(c, now) });
  for (const p of peels) if (inView(p.x, p.y)) drawables.push({ y: p.y, fn: () => drawPeel(p) });
  for (const k of karts) drawables.push({ y: k.y + 16, fn: () => drawKart(k, now) });
  drawables.sort((a, b) => a.y - b.y);
  for (const d of drawables) d.fn();
  drawGantry(now);
  // particles
  for (const p of particles) {
    ctx.globalAlpha = clamp(1 - p.t / p.life, 0, 1); ctx.fillStyle = p.color;
    if (p.rect) { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot || 0); ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2); ctx.restore(); }
    else { ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, TAU); ctx.fill(); }
  }
  ctx.globalAlpha = 1;
  ctx.restore();
  // warm sunset wash + vignette
  const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.42, W / 2, H / 2, Math.max(W, H) * 0.78);
  vg.addColorStop(0, 'rgba(255,170,60,0.05)'); vg.addColorStop(1, 'rgba(24,10,40,0.30)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
}
function drawChecker(idx) {
  const c = pts[idx], t = tang[idx], n = norm[idx], a = Math.atan2(t.y, t.x);
  ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(a);
  const rows = 8, cell = TRACK_W / rows;
  for (let rI = 0; rI < rows; rI++) for (let cI = 0; cI < 2; cI++) {
    ctx.fillStyle = (rI + cI) % 2 ? '#14161c' : '#ffffff';
    ctx.fillRect(-cell / 1.4 + cI * cell / 1.4, -TRACK_W / 2 + rI * cell, cell / 1.4, cell);
  }
  ctx.restore();
  void n;
}
function drawPad(p, now) {
  const t = tang[p.idx], a = Math.atan2(t.y, t.x);
  ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(a);
  ctx.fillStyle = 'rgba(18,60,90,0.85)'; rr(-46, -40, 92, 80, 12); ctx.fill();
  ctx.strokeStyle = '#37e0ff'; ctx.lineWidth = 3; rr(-46, -40, 92, 80, 12); ctx.stroke();
  for (let i = 0; i < 3; i++) {
    const off = -26 + i * 26 + Math.sin(now * 7 - i) * 3;
    ctx.strokeStyle = i === 1 ? '#bffcff' : '#37e0ff'; ctx.lineWidth = 9; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(off - 10, -24); ctx.lineTo(off + 8, 0); ctx.lineTo(off - 10, 24); ctx.stroke();
  }
  ctx.restore();
}
function drawCrate(c, now) {
  const bob = Math.sin(now * 3.2 + c.phase) * 5, s = 21 + Math.sin(now * 4 + c.phase) * 1.6;
  ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(c.x, c.y + 20, 20, 7, 0, 0, TAU); ctx.fill();
  const glow = ctx.createRadialGradient(c.x, c.y + bob, 4, c.x, c.y + bob, 52);
  glow.addColorStop(0, 'rgba(255,226,62,0.55)'); glow.addColorStop(1, 'rgba(255,226,62,0)');
  ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(c.x, c.y + bob, 52, 0, TAU); ctx.fill();
  ctx.save(); ctx.translate(c.x, c.y + bob); ctx.rotate(Math.sin(now * 2 + c.phase) * 0.18);
  const grad = ctx.createLinearGradient(-s, -s, s, s);
  grad.addColorStop(0, '#7df0ff'); grad.addColorStop(0.5, '#2e9be6'); grad.addColorStop(1, '#7a3de6');
  ctx.fillStyle = grad; rr(-s, -s, s * 2, s * 2, 8); ctx.fill();
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3.5; rr(-s, -s, s * 2, s * 2, 8); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.65)'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(-s, 0); ctx.lineTo(s, 0); ctx.moveTo(0, -s); ctx.lineTo(0, s); ctx.stroke();
  text('?', 0, 1, 30, '#ffe23e');
  ctx.restore();
}
function drawPeel(p) {
  ctx.save(); ctx.translate(p.x, p.y);
  ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.beginPath(); ctx.ellipse(2, 6, 16, 6, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#f7c948'; ctx.lineWidth = 7; ctx.lineCap = 'round';
  for (const a of [-0.9, -0.3, 0.35, 0.95]) { ctx.beginPath(); ctx.moveTo(0, 2); ctx.quadraticCurveTo(Math.sin(a) * 14, -12, Math.sin(a) * 20, 4 - Math.cos(a) * 4); ctx.stroke(); }
  ctx.fillStyle = '#8a5a12'; ctx.beginPath(); ctx.arc(0, 2, 4.5, 0, TAU); ctx.fill();
  ctx.restore();
}
function drawDecor(d, now) {
  ctx.save(); ctx.translate(d.x, d.y); ctx.scale(d.s, d.s);
  if (d.kind === 'tree') {
    ctx.fillStyle = 'rgba(0,0,0,0.2)'; ctx.beginPath(); ctx.ellipse(10, 16, 34, 12, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#6b4423'; ctx.fillRect(-4, -2, 8, 20);
    const greens = ['#1e6b34', '#278544', '#35a653'];
    for (let i = 0; i < 3; i++) { ctx.fillStyle = greens[i]; ctx.beginPath(); ctx.arc((i - 1) * 13, -16 - i * 9 + Math.sin(now + d.x) * 1.2, 27 - i * 5, 0, TAU); ctx.fill(); }
    ctx.fillStyle = 'rgba(255,120,120,0.9)';
    for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.arc(Math.sin(d.x * i + i * 2.4) * 18, -22 + Math.cos(d.y * i) * 14, 3.2, 0, TAU); ctx.fill(); }
  } else if (d.kind === 'palm') {
    ctx.fillStyle = 'rgba(0,0,0,0.2)'; ctx.beginPath(); ctx.ellipse(12, 14, 30, 10, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#8a6238'; ctx.lineWidth = 7; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, 16); ctx.quadraticCurveTo(6, -8, 14, -26); ctx.stroke();
    ctx.strokeStyle = '#2f9e57'; ctx.lineWidth = 6;
    for (let i = 0; i < 7; i++) { const a = i / 7 * TAU + Math.sin(now * 1.3 + d.x) * 0.05; ctx.beginPath(); ctx.moveTo(14, -26); ctx.quadraticCurveTo(14 + Math.cos(a) * 24, -26 + Math.sin(a) * 16 - 8, 14 + Math.cos(a) * 38, -26 + Math.sin(a) * 24 + 8); ctx.stroke(); }
  } else if (d.kind === 'rock') {
    ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.beginPath(); ctx.ellipse(4, 10, 24, 8, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#8d97a5'; ctx.beginPath(); ctx.moveTo(-22, 10); ctx.lineTo(-12, -12); ctx.lineTo(8, -18); ctx.lineTo(24, 4); ctx.lineTo(16, 12); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#aeb9c6'; ctx.beginPath(); ctx.moveTo(-12, -12); ctx.lineTo(8, -18); ctx.lineTo(10, 2); ctx.lineTo(-6, 4); ctx.closePath(); ctx.fill();
  } else if (d.kind === 'bush') {
    ctx.fillStyle = '#2c7a3e'; ctx.beginPath(); ctx.arc(-10, 2, 15, 0, TAU); ctx.arc(10, 0, 17, 0, TAU); ctx.arc(0, -10, 15, 0, TAU); ctx.fill();
    ctx.fillStyle = d.hue < 0.5 ? '#ff7eb6' : '#ffd23e';
    for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.arc(Math.sin(i * 2.7 + d.x) * 14, -6 + Math.cos(i * 3.1) * 9, 3, 0, TAU); ctx.fill(); }
  } else if (d.kind === 'flower') {
    const cols = ['#ffffff', '#ffd23e', '#ff7eb6', '#b18cff'];
    for (let i = 0; i < 7; i++) { ctx.fillStyle = cols[(i + Math.floor(d.hue * 4)) % 4]; ctx.beginPath(); ctx.arc(Math.sin(i * 2.4 + d.x) * 20, Math.cos(i * 1.9 + d.y) * 13, 3.4, 0, TAU); ctx.fill(); }
  } else if (d.kind === 'tires') {
    ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.beginPath(); ctx.ellipse(3, 8, 22, 8, 0, 0, TAU); ctx.fill();
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i % 2 ? '#f5f5f5' : '#e63b2e'; ctx.beginPath(); ctx.arc(0, -i * 9, 19 - i * 2, 0, TAU); ctx.fill();
      ctx.fillStyle = '#2b2f36'; ctx.beginPath(); ctx.arc(0, -i * 9, 9 - i, 0, TAU); ctx.fill();
    }
  } else if (d.kind === 'cone') {
    ctx.fillStyle = 'rgba(0,0,0,0.2)'; ctx.beginPath(); ctx.ellipse(3, 8, 13, 5, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#f07f13'; ctx.beginPath(); ctx.moveTo(0, -18); ctx.lineTo(11, 8); ctx.lineTo(-11, 8); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.fillRect(-6.5, -4, 13, 6);
  }
  ctx.restore();
}
function drawGrandstand(now) {
  const p = at(START_IDX - 30, TRACK_W / 2 + 150), t = tang[p.i], a = Math.atan2(t.y, t.x);
  if (p.x < cam.x - W / cam.zoom || p.x > cam.x + W / cam.zoom) return;
  ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(a);
  ctx.fillStyle = 'rgba(0,0,0,0.22)'; rr(-210, -58, 440, 150, 14); ctx.fill();
  ctx.fillStyle = '#274b73'; rr(-220, -70, 440, 150, 14); ctx.fill();
  const cols = ['#e63b2e', '#ffb020', '#31c453', '#2e9be6', '#e63b8f', '#ffffff', '#ffe23e'];
  const r = mulberry(42);
  for (let row = 0; row < 5; row++) for (let i = 0; i < 34; i++) {
    const bob = Math.sin(now * 5 + i * 1.7 + row) * 2.2;
    ctx.fillStyle = cols[Math.floor(r() * cols.length)];
    ctx.beginPath(); ctx.arc(-200 + i * 12, -48 + row * 24 + bob, 5.2, 0, TAU); ctx.fill();
    ctx.fillStyle = '#f2c79b'; ctx.beginPath(); ctx.arc(-200 + i * 12, -53 + row * 24 + bob, 3.4, 0, TAU); ctx.fill();
  }
  ctx.fillStyle = '#f5f5f5'; rr(-220, -96, 440, 30, 8); ctx.fill();
  text('SUNSET COVE GRAND PRIX', 0, -80, 21, '#173a5e');
  ctx.restore();
}
function drawGantry(now) {
  const gi = (START_IDX + 10) % N, c = pts[gi], t = tang[gi], a = Math.atan2(t.y, t.x);
  ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(a);
  // posts either side of the track
  for (const side of [-1, 1]) {
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(6, side * (TRACK_W / 2 + 26) + 8, 20, 9, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#274b73'; ctx.beginPath(); ctx.arc(0, side * (TRACK_W / 2 + 26), 17, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffb020'; ctx.beginPath(); ctx.arc(0, side * (TRACK_W / 2 + 26), 10, 0, TAU); ctx.fill();
  }
  // banner across the track (drawn flat, top-down)
  const bw = 46, bh = TRACK_W + 52;
  ctx.fillStyle = 'rgba(0,0,0,0.28)'; rr(-bw / 2 + 7, -bh / 2 + 9, bw, bh, 10); ctx.fill();
  const grad = ctx.createLinearGradient(0, -bh / 2, 0, bh / 2);
  grad.addColorStop(0, '#e63b2e'); grad.addColorStop(0.5, '#f07f13'); grad.addColorStop(1, '#e63b8f');
  ctx.fillStyle = grad; rr(-bw / 2, -bh / 2, bw, bh, 10); ctx.fill();
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3.5; rr(-bw / 2, -bh / 2, bw, bh, 10); ctx.stroke();
  // checker trim
  for (let i = 0; i < 12; i++) { ctx.fillStyle = i % 2 ? '#14161c' : '#fff'; ctx.fillRect(-bw / 2 + 3, -bh / 2 + 4 + i * (bh - 8) / 12, 7, (bh - 8) / 12); ctx.fillStyle = i % 2 ? '#fff' : '#14161c'; ctx.fillRect(bw / 2 - 10, -bh / 2 + 4 + i * (bh - 8) / 12, 7, (bh - 8) / 12); }
  ctx.save(); ctx.rotate(Math.PI / 2);
  text('★ TURBO TIDE KARTS ★', 0, 1, 27, '#ffffff');
  ctx.restore();
  // start lights
  const lit = state === 'countdown' ? clamp(3 - Math.floor(countdownT - 0.6), 0, 3) : 3;
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = '#14161c'; ctx.beginPath(); ctx.arc(bw / 2 + 20, -34 + i * 34, 14, 0, TAU); ctx.fill();
    ctx.fillStyle = state === 'countdown' ? (i < lit ? '#ff3b30' : '#4a2020') : '#2ee66b';
    ctx.beginPath(); ctx.arc(bw / 2 + 20, -34 + i * 34, 9.5, 0, TAU); ctx.fill();
  }
  void now;
  ctx.restore();
}
function drawKart(k, now) {
  const isP = k.i === 0;
  ctx.save(); ctx.translate(k.x, k.y);
  // shadow
  ctx.fillStyle = 'rgba(10,25,18,0.35)'; ctx.beginPath(); ctx.ellipse(5, 12, 34, 17, k.heading, 0, TAU); ctx.fill();
  if (k.shield > 0) {
    ctx.strokeStyle = 'rgba(77,216,255,0.9)'; ctx.lineWidth = 3.5;
    ctx.fillStyle = 'rgba(77,216,255,0.16)';
    ctx.beginPath(); ctx.arc(0, 0, 44 + Math.sin(now * 6) * 3, 0, TAU); ctx.fill(); ctx.stroke();
  }
  ctx.rotate(k.heading);
  // boost flames
  if (k.boost > 0) {
    for (const s of [-1, 1]) {
      const fl = 30 + Math.sin(now * 42 + s) * 11;
      const fg = ctx.createLinearGradient(-28, 0, -28 - fl, 0);
      fg.addColorStop(0, '#fff3b0'); fg.addColorStop(0.45, '#ff8a1e'); fg.addColorStop(1, 'rgba(230,59,46,0)');
      ctx.fillStyle = fg; ctx.beginPath(); ctx.moveTo(-27, s * 10 - 6); ctx.lineTo(-27 - fl, s * 10); ctx.lineTo(-27, s * 10 + 6); ctx.closePath(); ctx.fill();
    }
  }
  // wheels
  const wheel = (x, y, steer) => {
    ctx.save(); ctx.translate(x, y); ctx.rotate(steer);
    ctx.fillStyle = '#17191f'; rr(-11, -6.5, 22, 13, 5); ctx.fill();
    ctx.fillStyle = '#c8d2de'; ctx.beginPath(); ctx.arc(0, 0, 4.6, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#5a6572'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(Math.cos(k.wheel) * 4, Math.sin(k.wheel) * 4); ctx.lineTo(-Math.cos(k.wheel) * 4, -Math.sin(k.wheel) * 4); ctx.stroke();
    ctx.restore();
  };
  wheel(19, -21, k.steerVis * 0.45); wheel(19, 21, k.steerVis * 0.45);
  wheel(-19, -22, 0); wheel(-19, 22, 0);
  // body
  const bg = ctx.createLinearGradient(0, -24, 0, 24);
  bg.addColorStop(0, k.color); bg.addColorStop(1, k.dark);
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.moveTo(34, 0); ctx.quadraticCurveTo(32, -15, 14, -17); ctx.lineTo(-14, -20);
  ctx.quadraticCurveTo(-30, -20, -30, -8); ctx.lineTo(-30, 8);
  ctx.quadraticCurveTo(-30, 20, -14, 20); ctx.lineTo(14, 17); ctx.quadraticCurveTo(32, 15, 34, 0);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 2; ctx.stroke();
  // nose stripe + side pods
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath(); ctx.moveTo(34, 0); ctx.quadraticCurveTo(26, -7, 12, -6); ctx.lineTo(12, 6); ctx.quadraticCurveTo(26, 7, 34, 0); ctx.fill();
  ctx.fillStyle = k.dark; rr(-16, -24, 26, 8, 4); ctx.fill(); rr(-16, 16, 26, 8, 4); ctx.fill();
  // spoiler
  ctx.fillStyle = k.dark; rr(-38, -24, 9, 48, 4); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)'; rr(-38, -24, 9, 7, 3); ctx.fill(); rr(-38, 17, 9, 7, 3); ctx.fill();
  // seat + driver
  ctx.fillStyle = '#23272f'; ctx.beginPath(); ctx.ellipse(-6, 0, 15, 13, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = k.suit; ctx.beginPath(); ctx.ellipse(-4, 0, 10.5, 10, 0, 0, TAU); ctx.fill();
  // arms to wheel
  ctx.strokeStyle = k.suit; ctx.lineWidth = 6; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(11, -7); ctx.moveTo(0, 8); ctx.lineTo(11, 7); ctx.stroke();
  ctx.strokeStyle = '#23272f'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(13, 0, 7.5, -1.2, 1.2); ctx.stroke();
  // helmet
  const hg = ctx.createRadialGradient(-8, -4, 2, -5, 0, 13);
  hg.addColorStop(0, '#ffffff'); hg.addColorStop(0.35, k.color); hg.addColorStop(1, k.dark);
  ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(-5, 0, 11.5, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(20,30,50,0.92)';
  ctx.beginPath(); ctx.ellipse(2.5, 0, 5.5, 8.5, 0, -1.25, 1.25); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.95)'; ctx.fillRect(-14, -2.4, 12, 4.8);
  // number roundel
  ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(19, 0, 8.6, 0, TAU); ctx.fill();
  ctx.save(); ctx.rotate(-k.heading); text(String(k.i + 1), 19 * Math.cos(k.heading), 19 * Math.sin(k.heading), 13, k.dark); ctx.restore();
  ctx.restore();
  // name tag + player marker
  if (cam.zoom > 0.55) {
    const bounce = isP ? Math.sin(now * 5) * 3 : 0;
    if (isP) {
      ctx.fillStyle = '#ffd23e'; ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(k.x, k.y - 46 + bounce); ctx.lineTo(k.x - 11, k.y - 62 + bounce); ctx.lineTo(k.x + 11, k.y - 62 + bounce); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    ctx.font = '800 13px "Trebuchet MS", sans-serif';
    const wdt = ctx.measureText(k.name).width + 16;
    ctx.fillStyle = isP ? 'rgba(230,59,46,0.92)' : 'rgba(16,28,42,0.78)';
    rr(k.x - wdt / 2, k.y - (isP ? 92 : 62) + bounce, wdt, 20, 10); ctx.fill();
    text(k.name, k.x, k.y - (isP ? 81 : 51) + bounce, 13, '#ffffff');
  }
  if (k.spin > 0) text('✦ ✦ ✦', k.x, k.y - 40, 17, '#ffe23e');
}

// ---------------------------------------------------------------- HUD
function panel(x, y, w, h, fill = 'rgba(13,26,40,0.78)') {
  ctx.fillStyle = fill; rr(x, y, w, h, 14); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.28)'; ctx.lineWidth = 2; rr(x, y, w, h, 14); ctx.stroke();
}
function drawMinimap(x, y, w, h) {
  panel(x, y, w, h, 'rgba(13,26,40,0.72)');
  const sx = (wx) => x + 14 + (wx / 2800) * (w - 28), sy = (wy) => y + 12 + (wy / 1550) * (h - 24);
  ctx.strokeStyle = '#e8f2ff'; ctx.lineWidth = 7; ctx.lineJoin = 'round'; ctx.beginPath();
  for (let i = 0; i <= N; i += 6) { const p = pts[i % N]; if (i === 0) ctx.moveTo(sx(p.x), sy(p.y)); else ctx.lineTo(sx(p.x), sy(p.y)); }
  ctx.closePath(); ctx.stroke();
  ctx.strokeStyle = '#454b57'; ctx.lineWidth = 4; ctx.stroke();
  const s0 = pts[START_IDX];
  ctx.fillStyle = '#ffffff'; ctx.fillRect(sx(s0.x) - 2, sy(s0.y) - 7, 4, 14);
  for (const k of karts) {
    ctx.fillStyle = k.color; ctx.strokeStyle = k.i === 0 ? '#ffffff' : 'rgba(0,0,0,0.5)'; ctx.lineWidth = k.i === 0 ? 2.6 : 1.4;
    ctx.beginPath(); ctx.arc(sx(k.x), sy(k.y), k.i === 0 ? 6.5 : 5, 0, TAU); ctx.fill(); ctx.stroke();
  }
  text('SUNSET COVE', x + w / 2, y + 16, 12, 'rgba(255,255,255,0.85)');
}
function drawHUD(now) {
  const p = player(); if (!p) return;
  buttons.length = 0;
  // lap + times (top-left)
  panel(16, 16, 218, 96);
  text('LAP', 38, 42, 17, '#ffd23e', 'left');
  text(lapOf(p) + ' / ' + totalLaps, 92, 44, 40, '#ffffff', 'left');
  text('TIME  ' + fmtTime(state === 'countdown' ? 0 : raceTime), 34, 78, 17, '#cfe8ff', 'left', 700);
  text('BEST  ' + fmtTime(p.bestLap), 34, 98, 15, 'rgba(207,232,255,0.75)', 'left', 700);
  // position (top-right)
  const pos = posOf(p);
  panel(W - 196, 16, 180, 96);
  text('POSITION', W - 106, 38, 15, '#ffd23e');
  text(ordinal(pos), W - 128, 74, 46, pos === 1 ? '#5dff7a' : '#ffffff');
  text('/ 8', W - 62, 80, 24, 'rgba(255,255,255,0.75)');
  // title strip (top-centre)
  if (W > 900) { panel(W / 2 - 190, 16, 380, 44, 'rgba(13,26,40,0.62)'); text('★ TURBO TIDE KARTS ★', W / 2, 39, 22, '#ffffff'); }
  // minimap (bottom-left)
  drawMinimap(16, H - 158, 238, 142);
  // speedometer (bottom-right)
  const sp = Math.hypot(p.vx, p.vy), kmh = Math.round(sp * 0.36);
  panel(W - 196, H - 158, 180, 142);
  ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 11; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(W - 106, H - 78, 58, Math.PI * 0.85, Math.PI * 2.15); ctx.stroke();
  ctx.strokeStyle = p.boost > 0 ? '#ffb020' : '#37e0ff';
  ctx.beginPath(); ctx.arc(W - 106, H - 78, 58, Math.PI * 0.85, Math.PI * (0.85 + 1.3 * clamp(kmh / 220, 0, 1))); ctx.stroke();
  text(String(kmh), W - 106, H - 84, 44, '#ffffff');
  text('km/h', W - 106, H - 52, 15, '#cfe8ff');
  if (p.driftCharge > 0.08) {
    ctx.fillStyle = 'rgba(255,255,255,0.25)'; rr(W - 168, H - 34, 124, 10, 5); ctx.fill();
    ctx.fillStyle = p.driftCharge > 0.75 ? '#4dd8ff' : '#ffd23e'; rr(W - 168, H - 34, 124 * clamp(p.driftCharge / 0.75, 0, 1), 10, 5); ctx.fill();
    text('DRIFT', W - 106, H - 40, 11, '#cfe8ff');
  }
  // item slot (bottom-centre)
  const ix = W / 2 - 105, iy = H - 92;
  panel(ix, iy, 210, 76, p.item ? 'rgba(70,44,8,0.88)' : 'rgba(13,26,40,0.72)');
  if (p.item) {
    const it = ITEMS[p.item], pulse = 1 + Math.sin(now * 6) * 0.07;
    ctx.save(); ctx.translate(ix + 40, iy + 38); ctx.scale(pulse, pulse);
    ctx.fillStyle = it.color; ctx.beginPath(); ctx.arc(0, 0, 26, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.stroke();
    text(it.icon, 0, 2, 30, '#173a2e'); ctx.restore();
    text(it.label, ix + 128, iy + 30, 17, '#ffffff');
    text('SPACE to use', ix + 128, iy + 54, 13, '#ffd23e', 'center', 700);
  } else {
    text('ITEM', ix + 105, iy + 28, 16, 'rgba(255,255,255,0.6)');
    text('grab a ? crate', ix + 105, iy + 52, 14, 'rgba(255,255,255,0.75)', 'center', 700);
  }
  // wrong way
  if (state === 'race') {
    const t = tang[p.idx], dot = Math.cos(p.heading) * t.x + Math.sin(p.heading) * t.y;
    if (dot < -0.35 && sp > 90) text('⚠ WRONG WAY ⚠', W / 2, 110, 30, '#ff5a4e');
    if (p.offTrack && sp > 60) text('OFF TRACK — grass is slow!', W / 2, H - 118, 16, 'rgba(255,255,255,0.9)');
  }
  // banner
  if (banner) {
    const a = clamp(Math.min(banner.t * 5, (banner.dur - banner.t) * 4), 0, 1);
    ctx.globalAlpha = a;
    const scale = 1 + Math.max(0, 0.35 - banner.t) * 0.9;
    ctx.save(); ctx.translate(W / 2, H * 0.3); ctx.scale(scale, scale);
    text(banner.main, 0, 0, 58, banner.color);
    if (banner.sub) text(banner.sub, 0, 44, 21, '#ffffff');
    ctx.restore(); ctx.globalAlpha = 1;
  }
  // countdown numbers
  if (state === 'countdown') {
    const c = Math.ceil(countdownT - 0.6);
    if (c >= 1 && c <= 3) {
      const frac = (countdownT - 0.6) - Math.floor(countdownT - 0.6);
      ctx.save(); ctx.translate(W / 2, H * 0.38); ctx.scale(1.25 - frac * 0.25, 1.25 - frac * 0.25);
      ctx.fillStyle = 'rgba(13,26,40,0.72)'; ctx.beginPath(); ctx.arc(0, 0, 74, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#ffd23e'; ctx.lineWidth = 5; ctx.stroke();
      text(String(c), 0, 4, 92, '#ffffff'); ctx.restore();
    }
    text('W / ↑ accelerate · A D steer · SHIFT drift · SPACE item', W / 2, H - 118, 17, '#ffffff');
  }
}
function drawMenu(now) {
  buttons.length = 0;
  ctx.fillStyle = 'rgba(10,24,38,0.45)'; ctx.fillRect(0, 0, W, H);
  const cx = W / 2;
  text('TURBO TIDE', cx, H * 0.17, Math.min(88, W * 0.085), '#ffd23e');
  text('K A R T S', cx, H * 0.17 + Math.min(74, W * 0.07), Math.min(76, W * 0.075), '#ffffff');
  text('★  Sunset Cove Grand Prix  ·  8 racers  ·  items  ·  drift boost  ★', cx, H * 0.17 + Math.min(128, W * 0.12), 20, '#cfe8ff');
  // start button
  const bw = 320, bh = 68, bx = cx - bw / 2, by = H * 0.56;
  const hover = mouse.x >= bx && mouse.x <= bx + bw && mouse.y >= by && mouse.y <= by + bh;
  const grad = ctx.createLinearGradient(bx, by, bx, by + bh);
  grad.addColorStop(0, hover ? '#ff6a3d' : '#e63b2e'); grad.addColorStop(1, '#c2185b');
  ctx.fillStyle = grad; rr(bx, by, bw, bh, 18); ctx.fill();
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3.5; rr(bx, by, bw, bh, 18); ctx.stroke();
  text('▶  START RACE', cx, by + bh / 2 + 2, 32, '#ffffff');
  buttons.push({ x: bx, y: by, w: bw, h: bh, fn: startCountdown });
  // difficulty + laps selectors
  const labels = ['CRUISE', 'GRAND PRIX', 'TURBO'];
  labels.forEach((lab, i) => {
    const w2 = 150, x = cx - 235 + i * 160, y = by + 92;
    ctx.fillStyle = difficulty === i ? '#ffb020' : 'rgba(13,26,40,0.8)'; rr(x, y, w2, 42, 12); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 2; rr(x, y, w2, 42, 12); ctx.stroke();
    text(lab, x + w2 / 2, y + 22, 17, difficulty === i ? '#173a2e' : '#ffffff');
    buttons.push({ x, y, w: w2, h: 42, fn: () => { difficulty = i; } });
  });
  const lx = cx - 235, ly = by + 148;
  ctx.fillStyle = 'rgba(13,26,40,0.8)'; rr(lx, ly, 470, 42, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 2; rr(lx, ly, 470, 42, 12); ctx.stroke();
  text('LAPS:  ' + totalLaps + '   (click to change)', cx, ly + 22, 18, '#ffffff');
  buttons.push({ x: lx, y: ly, w: 470, h: 42, fn: () => { totalLaps = totalLaps === 3 ? 5 : 3; } });
  text('W A S D / arrows drive · SHIFT drift (release for boost) · SPACE use item', cx, H - 64, 18, '#ffffff');
  text('hold mouse to steer toward pointer · right-click item · P pause · R restart · M mute', cx, H - 36, 16, 'rgba(207,232,255,0.9)', 'center', 700);
  void now;
}
function drawResults() {
  buttons.length = 0;
  const cx = W / 2, cy = H / 2;
  ctx.fillStyle = 'rgba(10,24,38,0.42)'; ctx.fillRect(0, 0, W, H);
  panel(cx - 300, cy - 215, 600, 430, 'rgba(13,26,40,0.92)');
  const pos = finishInfo ? finishInfo.pos : posOf(player());
  text(pos === 1 ? '🏆 YOU WIN!' : 'FINISH — ' + ordinal(pos).toUpperCase(), cx, cy - 168, 52, pos === 1 ? '#ffd23e' : '#ffffff');
  text(pos === 1 ? 'You crossed the line first at Sunset Cove!' : 'The chequered flag falls — rematch?', cx, cy - 122, 19, '#cfe8ff', 'center', 700);
  const rows = standings();
  rows.forEach((k, i) => {
    const y = cy - 78 + i * 34;
    if (k.i === 0) { ctx.fillStyle = 'rgba(255,210,62,0.22)'; rr(cx - 262, y - 15, 524, 30, 9); ctx.fill(); }
    ctx.fillStyle = k.color; ctx.beginPath(); ctx.arc(cx - 232, y, 10, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
    text(ordinal(i + 1), cx - 196, y, 19, '#ffd23e', 'left');
    text(k.name, cx - 140, y, 19, '#ffffff', 'left');
    text(k.finished ? fmtTime(k.finishTime) : (k.i === 0 && finishInfo ? fmtTime(finishInfo.time) : 'on track · lap ' + lapOf(k)), cx + 250, y, 17, '#cfe8ff', 'right', 700);
  });
  text('your best lap  ' + fmtTime(player().bestLap), cx, cy + 122, 17, '#cfe8ff', 'center', 700);
  const bw = 300, bh = 58, bx = cx - bw / 2, by = cy + 142;
  const grad = ctx.createLinearGradient(bx, by, bx, by + bh);
  grad.addColorStop(0, '#e63b2e'); grad.addColorStop(1, '#c2185b');
  ctx.fillStyle = grad; rr(bx, by, bw, bh, 16); ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; rr(bx, by, bw, bh, 16); ctx.stroke();
  text('↻  RACE AGAIN', cx, by + bh / 2 + 2, 27, '#ffffff');
  buttons.push({ x: bx, y: by, w: bw, h: bh, fn: startCountdown });
}

// ---------------------------------------------------------------- screenshot poses
let shotCam = null;
function placeKart(k, idx, lateral, speed) {
  const p = at(idx, lateral), t = tang[p.i];
  k.x = p.x; k.y = p.y; k.idx = p.i; k.total = idx;
  k.heading = Math.atan2(t.y, t.x);
  k.vx = t.x * speed; k.vy = t.y * speed;
}
function setupShot(name) {
  resetRace(); state = 'shot';
  const p = player();
  const others = karts.filter((k) => k.i !== 0);
  if (name === 'grid') {
    state = 'countdown'; countdownT = 3.1; raceTime = 0;
    const g = at(START_IDX - 18, 0);
    shotCam = { x: g.x + 170, y: g.y - 40, zoom: Math.min(W, H * 1.6) / 1320 };
    cam = { ...shotCam };
  } else if (name === 'items') {
    raceTime = 38.4; p.item = 'comet'; p.bestLap = 41.2;
    const base = 0.17 * N;
    placeKart(p, base - 34, -18, 372); p.total = base - 34; p.boost = 0;
    placeKart(others[0], base - 12, 44, 380); placeKart(others[1], base - 52, 38, 365);
    placeKart(others[2], base + 16, -46, 388); placeKart(others[3], base - 78, -44, 350);
    placeKart(others[4], base + 44, 30, 390); placeKart(others[5], base - 104, 10, 340);
    placeKart(others[6], base - 130, -30, 330);
    for (const k of karts) k.startTotal = k.total - (base - 34 - START_IDX);
    showBanner('ITEM CRATES AHEAD!', 'grab one — comet boost ready', 99, '#ffe23e');
    shotCam = { x: p.x + 130, y: p.y - 10, zoom: Math.min(W, H * 1.6) / 1080 };
    cam = { ...shotCam };
  } else if (name === 'lap') {
    raceTime = 84.7; p.bestLap = 40.8; p.item = 'bubble'; p.boost = 1.2;
    placeKart(p, START_IDX + 34, -24, 512); p.total = START_IDX + N + 34; p.lapStart = 43.9;
    placeKart(others[0], START_IDX + 82, 36, 430); others[0].total = START_IDX + N + 82;
    placeKart(others[1], START_IDX + 22, 44, 415); others[1].total = START_IDX + N + 22;
    placeKart(others[2], START_IDX - 30, -40, 400); others[2].total = START_IDX + N - 30;
    placeKart(others[3], 0.86 * N, 20, 390); others[3].total = 0.86 * N;
    placeKart(others[4], 0.8 * N, -30, 380); others[4].total = 0.8 * N;
    placeKart(others[5], 0.74 * N, 34, 370); others[5].total = 0.74 * N;
    placeKart(others[6], 0.68 * N, -14, 360); others[6].total = 0.68 * N;
    showBanner('LAP 2 / 3', 'last lap 0:40.8 · bubble shield ready', 99, '#ffffff');
    shotCam = { x: p.x + 40, y: p.y, zoom: Math.min(W, H * 1.6) / 1100 };
    cam = { ...shotCam };
    for (let i = 0; i < 26; i++) skids.push({ x: p.x - i * 13, y: p.y + Math.sin(i * 0.5) * 7, a: p.heading, life: 3 });
  } else if (name === 'finish') {
    raceTime = 122.3; p.bestLap = 39.6; p.boost = 0.9; p.item = null;
    placeKart(p, START_IDX + 17, -16, 470); p.total = START_IDX + 3 * N + 17; p.finished = true; p.finishTime = 122.3;
    placeKart(others[0], START_IDX - 15, 38, 425); others[0].total = START_IDX + 3 * N - 15;
    placeKart(others[1], START_IDX - 25, -42, 412); others[1].total = START_IDX + 3 * N - 25;
    placeKart(others[2], START_IDX - 37, 24, 398); others[2].total = START_IDX + 3 * N - 37;
    placeKart(others[3], 0.9 * N, -28, 385); others[3].total = 2 * N + 0.9 * N;
    placeKart(others[4], 0.83 * N, 30, 375); others[4].total = 2 * N + 0.83 * N;
    placeKart(others[5], 0.77 * N, -18, 365); others[5].total = 2 * N + 0.77 * N;
    placeKart(others[6], 0.7 * N, 40, 355); others[6].total = 2 * N + 0.7 * N;
    finishInfo = { pos: 1, time: 122.3, bestLap: 39.6 };
    showBanner('🏁 FINISH — 1st!', 'you crossed the line first · 2:02.3', 99, '#ffd23e');
    confetti(p.x + 60, p.y - 40);
    for (const pt of particles) pt.t = rng() * 0.5;
    shotCam = { x: p.x + 60, y: p.y - 16, zoom: Math.min(W, H * 1.6) / 1180 };
    cam = { ...shotCam };
  }
}

// ---------------------------------------------------------------- main loop
resetRace();
if (shotMode) setupShot(shotMode);
let last = performance.now();
function frame(nowMs) {
  const now = nowMs / 1000;
  let dt = Math.min(0.033, (nowMs - last) / 1000); last = nowMs;
  if (state !== 'paused' && !shotMode) update(dt);
  else if (shotMode) { // keep crates bobbing / confetti alive, hold the pose
    for (const pt of particles) { pt.t += dt * 0.35; pt.x += pt.vx * dt * 0.35; pt.y += pt.vy * dt * 0.35; pt.vy += (pt.grav || 0) * dt * 0.35; if (pt.rot != null) pt.rot += dt * 2; }
    if (banner) banner.t = 0.4;
  }
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  if (shake > 0) ctx.translate((rng() - 0.5) * shake, (rng() - 0.5) * shake);
  drawWorld(now);
  if (state === 'menu') drawMenu(now);
  else {
    drawHUD(now);
    if (state === 'finished') drawResults();
    if (state === 'paused') { ctx.fillStyle = 'rgba(10,24,38,0.5)'; ctx.fillRect(0, 0, W, H); text('PAUSED', W / 2, H / 2 - 20, 54, '#fff'); text('P to resume · R to restart', W / 2, H / 2 + 30, 20, '#cfe8ff'); }
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

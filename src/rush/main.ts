// Turn Ball Rush (page /rush/): 5v5 attack, real time, one gesture. Your teammates cut and relocate on their own,
// the defense chases them a beat late. Tap a teammate who lights up GREEN (open) and the ball goes to him at once;
// tap a GOLD one (open under the rim) and he dunks it. Quick passes build the combo, the dunk is worth 2 x combo.
// Tap a covered man and they steal it. Two minutes, as many points as you can.
import '@fontsource/press-start-2p/400.css';
import '../duel/style.css';
import './style.css';
import { sfx, unlockAudio } from '../audio';
import { pxsfx } from '../pixel/pxsfx';
import { loadAtlas, releaseIndex } from '../pixel/sprites';
import {
  AWAY, H, HOME, HOOP, W, anim, ball, cheer, dribble, ent, face, jump, layoutFans, move, players, proj, say, setFullCourt, setSize, shake,
  startScene, swishNet, throwBall, view, wait, type Ent,
} from '../duel/scene';

// ---------------------------------------------------------------- tuning
const GAME = 120;
const SHOT = 12;
/** After a catch, pass within this many seconds to keep the combo going. */
const HOT = 2.2;
const RUN = 7.6, DEF_SPEED = 5.6;
/** A man is open when his defender is this far from him (meters). */
const OPEN_R = 1.45;
const LANE_R = 0.75;

// ---------------------------------------------------------------- page
setSize(320, 234);
view.mode = 'top';
setFullCourt();
layoutFans();
view.goal = 24;
const app = document.getElementById('app')!;
app.innerHTML = `
  <div class="stage">
    <canvas width="${W}" height="${H}" aria-label="The half court seen from above: tap an open teammate to pass"></canvas>
    <div class="word" aria-live="polite"></div>
    <div class="rh-top"><span class="rh-sc"><small>SCORE</small><b id="score">0</b></span><span class="rh-clock" id="clock">2:00</span><span class="rh-shot" id="shot">12</span></div>
    <div class="rh-combo" id="combo"></div>
    <a class="modes" href="../menu/">&#9776; MODES</a>
    <div class="rh-screen show" id="screen">
      <div class="rh-title">TURN BALL <b>RUSH</b></div>
      <div class="rh-how">
        <div><i class="dot g"></i>GREEN = open. <b>Tap him</b>: pass.</div>
        <div><i class="dot y"></i>GOLD = open at the rim. <b>Tap him</b>: DUNK!</div>
        <div><i class="dot r"></i>Covered man: they steal it.</div>
        <div>Pass fast to build the combo. Dunk = <b>2 &times; COMBO</b>.</div>
      </div>
      <div class="rh-res" id="res"></div>
      <button class="rh-go" id="go">PLAY</button>
    </div>
  </div>
  <div class="rh-hint" id="hint">Tap the <b class="g">green</b> men to pass, a <b class="y">gold</b> one to dunk.</div>`;
const canvas = app.querySelector('canvas')!;
const $ = (id: string) => document.getElementById(id)!;
function fit() {
  const k = Math.max(1, Math.min((innerWidth - 32) / W, (innerHeight - 80) / H));
  const kk = k >= 2 ? Math.floor(k) : k;
  canvas.style.width = `${Math.round(W * kk)}px`;
  canvas.style.height = `${Math.round(H * kk)}px`;
}
addEventListener('resize', fit);
fit();

// ---------------------------------------------------------------- players (half-court meters: x to the baseline at 14)
interface P { x: number; z: number }
const WX = (x: number) => 14 + x;
const HOOP_H = { x: HOOP.x - 14, z: HOOP.z };
const NUMS = [3, 11, 7, 21, 55];
const LOOKS = [
  { skin: '#c98a5a', hair: '#2e222f', hairStyle: 1 }, { skin: '#e0b090', hair: '#6b3a2a', hairStyle: 4 }, { skin: '#8d5a3b', hair: '#1b1029', hairStyle: 0 },
  { skin: '#f0c6a0', hair: '#d9a441', hairStyle: 2 }, { skin: '#5a3825', hair: '#1b1029', hairStyle: -1 },
];
const DLOOKS = [
  { skin: '#7a4a32', hair: '#1b1029', hairStyle: 3 }, { skin: '#f0c6a0', hair: '#b23a48', hairStyle: 2 }, { skin: '#a86b4a', hair: '#2e222f', hairStyle: 1 },
  { skin: '#e0b090', hair: '#1b1029', hairStyle: 4 }, { skin: '#6b4430', hair: '#3a2a55', hairStyle: 0 },
];
const OFF = LOOKS.map((l, i) => ent({ ...l, kit: HOME }, WX(5 + i), 3 + i * 2, 'Idle'));
const DEF = DLOOKS.map((l, i) => ent({ ...l, kit: AWAY }, WX(5.5 + i), 3.5 + i * 2, 'Idle_2'));
players.length = 0;
players.push(...OFF, ...DEF);

/** Perimeter spots and the rim spots cutters run to. */
const SPOTS: P[] = [
  { x: 5.0, z: 7.5 }, { x: 6.6, z: 3.0 }, { x: 6.6, z: 12.0 }, { x: 11.9, z: 1.3 }, { x: 11.9, z: 13.7 }, { x: 8.6, z: 5.0 }, { x: 8.6, z: 10.0 },
];
const RIMS: P[] = [{ x: 11.4, z: 6.4 }, { x: 11.4, z: 8.6 }, { x: 10.8, z: 7.5 }];
const inDunk = (p: P) => p.x >= 10.2 && Math.abs(p.z - 7.5) <= 2.1;

interface Mover {
  /** Where he is going (null: standing). */
  to: P | null;
  /** Then where (a cutter heads back out after a beat at the rim). */
  then: P | null;
  pause: number;
  /** Positions of the last second, for the defender who reads him a beat late. */
  trail: { t: number; x: number; z: number }[];
  spot: number;
}
const mv: Mover[] = OFF.map(() => ({ to: null, then: null, pause: 0, trail: [], spot: 0 }));
/** How late each defender reads his man (s). */
const lag = [0.45, 0.6, 0.65, 0.55, 0.7];
const pos = (e: Ent): P => ({ x: e.x - 14, z: e.z });

// ---------------------------------------------------------------- state
let holder = 0;
let flying = false;
let live = false;
let combo = 0;
let hot = 0;
let shot = SHOT;
let clock = GAME;
let score = 0;
let now = 0;
let nextMove = 0;
let ended: (() => void) | null = null;

function give(i: number | null, def = false) {
  ball.free = false; ball.flight = null; ball.bounce = null;
  for (const p of players) p.ball = false;
  if (i === null) return;
  const e = def ? DEF[i] : OFF[i];
  e.ball = true;
  if (!def) { holder = i; mv[i].to = null; mv[i].then = null; dribble(e); face(e, true); }
}

/** Is attacker i open for a pass from the holder (his defender off him, nobody in the lane)? */
function openness(i: number): 'open' | 'dunk' | 'covered' {
  const a = pos(OFF[i]);
  const d = pos(DEF[i]);
  if (i === holder) return Math.hypot(a.x - d.x, a.z - d.z) > OPEN_R && inDunk(a) ? 'dunk' : 'covered';
  if (Math.hypot(a.x - d.x, a.z - d.z) < OPEN_R) return 'covered';
  const h = pos(OFF[holder]);
  const L = Math.hypot(a.x - h.x, a.z - h.z) || 1;
  for (let k = 0; k < 5; k++) {
    const q = pos(DEF[k]);
    const t = ((q.x - h.x) * (a.x - h.x) + (q.z - h.z) * (a.z - h.z)) / L;
    if (t < 1.0 || t > L - 1.0) continue;
    const px = h.x + ((a.x - h.x) * t) / L, pz = h.z + ((a.z - h.z) * t) / L;
    if (Math.hypot(q.x - px, q.z - pz) < LANE_R) return 'covered';
  }
  return inDunk(a) ? 'dunk' : 'open';
}

// ---------------------------------------------------------------- the AI: cuts and chases
function freeSpot(except: number): number {
  const taken = new Set(mv.map((m, i) => (i === except ? -1 : m.spot)));
  const free = SPOTS.map((_, k) => k).filter((k) => !taken.has(k));
  return free[Math.floor(Math.random() * free.length)] ?? 0;
}
function plan() {
  // Every so often one teammate without the ball makes a move: mostly a cut to the rim, sometimes a relocation.
  if (now < nextMove) return;
  const idle = [0, 1, 2, 3, 4].filter((i) => i !== holder && !mv[i].to && mv[i].pause <= 0);
  const busyN = [0, 1, 2, 3, 4].filter((i) => mv[i].to).length;
  if (!idle.length || busyN >= 2) return;
  const i = idle[Math.floor(Math.random() * idle.length)];
  const m = mv[i];
  const out = freeSpot(i);
  if (Math.random() < 0.7) {
    const r = RIMS.slice().sort(() => Math.random() - 0.5).find((p) => OFF.every((e, k) => k === i || Math.hypot(e.x - 14 - p.x, e.z - p.z) > 1.2)) ?? RIMS[2];
    m.to = r; m.then = SPOTS[out];
  } else { m.to = SPOTS[out]; m.then = null; }
  m.spot = out;
  pxsfx.squeak();
  nextMove = now + 0.9 + Math.random() * 0.9;
}
function step(e: Ent, tx: number, tz: number, speed: number, dt: number, def: boolean) {
  const dx = tx - e.x, dz = tz - e.z, d = Math.hypot(dx, dz);
  e.mv = null;
  if (d < 0.08) {
    const idle = def ? 'Idle_2' : e.ball ? null : 'Idle';
    if (idle && e.tag !== idle) anim(e, idle, 110, true);
    if (def) face(e, false);
    return false;
  }
  const k = Math.min(1, (speed * dt) / d);
  e.x += dx * k; e.z += dz * k;
  if (Math.abs(dx) > 0.15) face(e, dx > 0);
  const tag = e.ball ? null : def ? (speed * 1 < 4.5 || d < 1.2 ? 'Slide' : 'Sprint') : 'Sprint';
  if (tag && e.tag !== tag) anim(e, tag, 70, true);
  return true;
}
function tick(dt: number) {
  now += dt;
  // Attackers.
  OFF.forEach((e, i) => {
    const m = mv[i];
    m.trail.push({ t: now, x: e.x, z: e.z });
    while (m.trail.length && m.trail[0].t < now - 1) m.trail.shift();
    if (m.pause > 0) { m.pause -= dt; return; }
    if (!m.to || i === holder) return;
    if (!step(e, WX(m.to.x), m.to.z, RUN, dt, false)) {
      if (m.then) { m.to = m.then; m.then = null; m.pause = 0.9; } else { m.to = null; m.pause = 0.8; if (!e.ball) anim(e, 'Idle', 120, true); face(e, true); }
    }
  });
  plan();
  // Defenders: on their man, between him and the rim, reading him a beat late.
  DEF.forEach((e, d) => {
    const m = mv[d];
    const old = m.trail.find((s) => s.t >= now - (d === holder ? 0.1 : lag[d])) ?? m.trail[0];
    const a = { x: old.x - 14, z: old.z };
    const dx = HOOP_H.x - a.x, dz = HOOP_H.z - a.z, l = Math.hypot(dx, dz) || 1;
    const gap = Math.min(0.85, l * 0.5);
    step(e, WX(a.x + (dx / l) * gap), a.z + (dz / l) * gap, d === holder ? DEF_SPEED + 2 : DEF_SPEED, dt, true);
  });
  if (live && !flying) {
    shot -= dt; clock = Math.max(0, clock - dt);
    if (hot > 0) { hot -= dt; if (hot <= 0 && combo > 0) { combo = 0; hud(); } }
    if (shot <= 0) end('SHOT CLOCK!', 0);
    else if (clock <= 0) end('TIME!', 0);
  } else if (live) clock = Math.max(0, clock - dt);
  hud();
}

// ---------------------------------------------------------------- your taps
function tap(i: number) {
  if (!live || flying) return;
  const o = openness(i);
  if (i === holder) { if (o === 'dunk') slam(i, false); return; }
  const from = OFF[holder], to = OFF[i];
  const m = mv[i];
  const tp = pos(to);
  if (o === 'covered') {
    // Picked off.
    flying = true;
    const d = DEF[i];
    face(from, d.x > from.x);
    anim(from, 'Jab', 60);
    throwBall(from, d.x, d.z, 1.3, 0.25, 0.3, () => { give(i, true); anim(d, 'Steal', 70); end('STOLEN!', 0, true); });
    return;
  }
  flying = true;
  combo += 1;
  // Lead it: where he will be when it lands.
  const target = m.to && !m.pause ? (() => { const dx = WX(m.to!.x) - to.x, dz = m.to!.z - to.z, l = Math.hypot(dx, dz) || 1, k = Math.min(l, RUN * 0.3); return { x: to.x + (dx / l) * k, z: to.z + (dz / l) * k }; })() : { x: to.x, z: to.z };
  if (o === 'dunk') { slam(i, true); return; }
  face(from, target.x > from.x);
  anim(from, 'Jab', 60);
  const dur = Math.max(0.22, Math.hypot(target.x - from.x, target.z - from.z) / 20);
  // He stops to catch it.
  m.to = null; m.then = null;
  move(to, target.x, target.z, dur);
  throwBall(from, target.x, target.z, 1.3, 0.2, dur, () => {
    give(i);
    flying = false;
    hot = HOT;
    if (combo >= 2) { say(`x${combo}`); sfx.coin(); } else sfx.tap();
    hud();
  });
  void tp;
}
/** The finish: an alley-oop to a gold man (or the holder takes it in himself). */
async function slam(i: number, oop: boolean) {
  flying = true;
  live = false;
  const e = OFF[i];
  mv[i].to = null; mv[i].then = null;
  if (oop) {
    const from = OFF[holder];
    face(from, e.x > from.x);
    anim(from, 'Free_Throw', 60);
    const dur = Math.max(0.3, Math.hypot(e.x - from.x, e.z - from.z) / 12);
    await new Promise<void>((res) => throwBall(from, e.x, e.z, 2.6, 1.6, dur, () => { give(i); res(); }));
  } else combo += 1;
  const mult = Math.max(1, combo);
  const pts = 2 * mult;
  const tag = mult >= 3 ? 'Dunk_1' : 'Dunk_3';
  face(e, true);
  anim(e, tag, 70);
  const rel = Math.max(1, releaseIndex(tag)) * 70 / 1000;
  move(e, HOOP.x - 0.5, HOOP.z, rel);
  jump(e, 1.2, rel + 0.4);
  await wait(rel);
  e.ball = false; ball.free = true;
  ball.flight = { fx: HOOP.x, fz: HOOP.z, fh: 3.3, tx: HOOP.x, tz: HOOP.z, th: 0.15, apex: 0, t: 0, dur: 0.4, done: () => { ball.bounce = { vx: -1.2, vz: 0.3, vh: 2.5 }; } };
  pxsfx.slam(); sfx.swish(); shake(mult >= 3 ? 0.5 : 0.3); swishNet();
  cheer();
  score += pts;
  hud();
  say(mult >= 4 ? `MEGA SLAM +${pts}` : mult >= 2 ? `SLAM x${mult} +${pts}` : `SLAM +${pts}`);
  if (mult >= 3) sfx.levelUp(); else sfx.good();
  await wait(1.3);
  ended?.();
}
function end(word: string, _pts: number, steal = false) {
  live = false;
  say(word);
  if (steal) { sfx.bad(); shake(0.2); } else sfx.buzzer();
  setTimeout(() => ended?.(), 1100);
}

// Pointer: the nearest teammate to the tap (generous, for thumbs).
function nearest(e: { clientX: number; clientY: number }): number | null {
  const r = canvas.getBoundingClientRect();
  const cx = (e.clientX - r.left) * (W / r.width), cy = (e.clientY - r.top) * (H / r.height);
  let best: number | null = null, bd = 26;
  OFF.forEach((p, i) => {
    const q = proj(p.x, p.z, 0);
    const d = Math.hypot(q.x - cx, q.y - 12 - cy);
    if (d < bd) { bd = d; best = i; }
  });
  return best;
}
canvas.addEventListener('pointerdown', (e) => { unlockAudio(); const i = nearest(e); if (i !== null) tap(i); });
canvas.addEventListener('pointermove', (e) => { const i = nearest(e); canvas.style.cursor = i !== null && live && openness(i) !== 'covered' ? 'pointer' : ''; });
addEventListener('keydown', (e) => { const k = '12345'.indexOf(e.key); if (k >= 0) tap(k); });

// ---------------------------------------------------------------- drawing: who is open
const INK = '#1b1029';
const C_OPEN = '#3ddc97', C_DUNK = '#ffd166', C_BALL = '#ff9f1c';
function px(g: CanvasRenderingContext2D, x: number, y: number, c: string, w = 1, h = 1) { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), w, h); }
function disk(g: CanvasRenderingContext2D, e: Ent, color: string, r: number) {
  const c = proj(e.x, e.z), k = proj(e.x + r, e.z);
  const rx = k.x - c.x;
  g.save(); g.globalAlpha = 0.4; g.fillStyle = color;
  g.beginPath(); g.ellipse(c.x, c.y, rx, rx * 0.95, 0, 0, Math.PI * 2); g.fill(); g.restore();
}
function ring(g: CanvasRenderingContext2D, e: Ent, color: string, r: number, frac = 1) {
  const n = 32;
  for (const [c, o] of [[INK, 1], [color, 0]] as const) for (let a = 0; a < n * frac; a++) {
    const t = -Math.PI / 2 + (a / n) * Math.PI * 2;
    const q = proj(e.x + Math.cos(t) * r, e.z + Math.sin(t) * r * 1.3);
    px(g, q.x, q.y + o, c, 2, 1);
  }
}
const GLYPH: Record<string, string> = { D: '110101101101110', U: '101101101101111', N: '110101101101101', K: '101101110101101' };
function word(g: CanvasRenderingContext2D, s: string, x: number, y: number, color: string) {
  g.fillStyle = color;
  {
    for (let i = 0; i < s.length; i++) { const m = GLYPH[s[i]]; for (let k = 0; k < 15; k++) if (m[k] === '1') g.fillRect(x + i * 4 + (k % 3), y + Math.floor(k / 3), 1, 1); }
  }
}
view.underlay = (g) => {
  if (!live) return;
  const t = performance.now() / 1000;
  const pulse = Math.sin(t * 10) > 0 ? 0.08 : 0;
  OFF.forEach((e, i) => {
    if (i === holder) {
      // The ball handler: orange, the ring empties as the combo window runs out.
      ring(g, e, C_BALL, 0.55);
      if (combo > 0 && hot > 0) ring(g, e, '#fff7ea', 0.75, hot / HOT);
      if (!flying && openness(i) === 'dunk') ring(g, e, C_DUNK, 0.95 + pulse);
      return;
    }
    if (flying) return;
    const o = openness(i);
    if (o === 'open') { disk(g, e, C_OPEN, 0.7); ring(g, e, C_OPEN, 0.7 + pulse); }
    else if (o === 'dunk') { disk(g, e, C_DUNK, 0.95); ring(g, e, C_DUNK, 0.95 + pulse); ring(g, e, C_DUNK, 0.6); }
  });
};
view.overlay = (g) => {
  OFF.forEach((e, i) => {
    const q = proj(e.x, e.z, e.h);
    const o = live && !flying ? openness(i) : 'covered';
    if (o === 'dunk') {
      const y = Math.round(q.y) - 50 - (Math.sin(performance.now() / 90) > 0 ? 1 : 0);
      g.fillStyle = C_DUNK; g.fillRect(Math.round(q.x) - 9, y - 2, 19, 9);
      word(g, 'DUNK', Math.round(q.x) - 7, y, INK);
    }
    // The jersey number.
    const n = String(NUMS[i]);
    g.fillStyle = INK; g.fillRect(Math.round(q.x) - n.length * 2 - 1, Math.round(q.y) - 40, n.length * 4 + 1, 7);
    g.fillStyle = o === 'open' ? C_OPEN : o === 'dunk' ? C_DUNK : i === holder ? C_BALL : '#fff7ea';
    g.font = '5px monospace';
    digits(g, n, Math.round(q.x) - n.length * 2, Math.round(q.y) - 39, g.fillStyle as string);
  });
};
const DIG: Record<string, string> = {
  0: '111101101101111', 1: '010110010010111', 2: '111001111100111', 3: '111001111001111', 5: '111100111001111', 7: '111001010010010',
};
function digits(g: CanvasRenderingContext2D, s: string, x: number, y: number, color: string) {
  g.fillStyle = color;
  for (let i = 0; i < s.length; i++) { const m = DIG[s[i]]; if (m) for (let k = 0; k < 15; k++) if (m[k] === '1') g.fillRect(x + i * 4 + (k % 3), y + Math.floor(k / 3), 1, 1); }
}

// ---------------------------------------------------------------- HUD and the game loop
const fmt = (t: number) => { const c = Math.max(0, Math.ceil(t)); return `${Math.floor(c / 60)}:${String(c % 60).padStart(2, '0')}`; };
function hud() {
  $('score').textContent = String(score);
  $('clock').textContent = fmt(clock);
  const sh = $('shot');
  sh.textContent = String(Math.max(0, Math.ceil(shot)));
  sh.classList.toggle('low', live && shot <= 4);
  $('combo').innerHTML = combo >= 1 ? `COMBO <b>x${combo}</b>` : '';
  $('combo').classList.toggle('hot', combo >= 3);
}
function setUp() {
  const order = [1, 2, 3, 4, 5, 6].sort(() => Math.random() - 0.5);
  OFF.forEach((e, i) => {
    const k = i === 0 ? 0 : order[i - 1];
    mv[i] = { to: null, then: null, pause: 0.6 + Math.random() * 0.8, trail: [], spot: k };
    e.x = WX(SPOTS[k].x); e.z = SPOTS[k].z; e.mv = null; e.h = 0;
    anim(e, 'Idle', 120, true); face(e, true);
  });
  DEF.forEach((e, d) => {
    const a = SPOTS[mv[d].spot];
    const dx = HOOP_H.x - a.x, dz = HOOP_H.z - a.z, l = Math.hypot(dx, dz);
    e.x = WX(a.x + (dx / l) * 0.85); e.z = a.z + (dz / l) * 0.85; e.mv = null; e.h = 0;
    anim(e, 'Idle_2', 110, true); face(e, false);
  });
  give(0);
  combo = 0; hot = 0; shot = SHOT; flying = false;
  nextMove = now + 0.4;
  hud();
}
async function possession() {
  setUp();
  await wait(0.5);
  say('GO!');
  sfx.whistle();
  live = true;
  await new Promise<void>((res) => { ended = res; });
  ended = null;
  live = false;
}
function best(): number { try { return Number(localStorage.getItem('rush-best') || 0); } catch { return 0; } }
function saveBest(v: number) { try { localStorage.setItem('rush-best', String(v)); } catch { /* private mode */ } }
async function game() {
  for (;;) {
    $('screen').classList.add('show');
    await new Promise<void>((res) => { $('go').onclick = () => { unlockAudio(); sfx.tap(); res(); }; });
    $('screen').classList.remove('show');
    score = 0; clock = GAME;
    while (clock > 0) await possession();
    const b = best();
    if (score > b) saveBest(score);
    $('res').innerHTML = `FINAL <b>${score}</b>${score > b ? ' &middot; <em>NEW BEST!</em>' : ` &middot; BEST ${b}`}`;
    $('go').textContent = 'PLAY AGAIN';
    sfx.buzzer();
  }
}

let last = performance.now();
function frame(t: number) {
  const dt = Math.min(0.05, (t - last) / 1000) * view.speed;
  last = t;
  tick(dt);
  requestAnimationFrame(frame);
}

// Hook for automated checks.
(window as unknown as { __rush: unknown }).__rush = {
  get state() { return { live, flying, holder, combo, score, clock, shot, open: [0, 1, 2, 3, 4].map(openness), gaps: DEF.map((d, i) => +Math.hypot(d.x - OFF[i].x, d.z - OFF[i].z).toFixed(2)), moving: mv.map((m) => !!m.to) }; },
  tap,
  start: () => $('go').click(),
  setSpeed: (k: number) => { view.speed = k; },
};

hud();
loadAtlas().then(() => {
  startScene(canvas, app.querySelector<HTMLElement>('.word')!);
  setUp();
  requestAnimationFrame(frame);
  game();
}).catch(() => { app.innerHTML = '<p style="padding:24px">Could not load the game art. Reload to try again.</p>'; });

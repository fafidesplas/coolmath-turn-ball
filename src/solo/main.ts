// Turn Ball Solo (page /solo/): the turn-by-turn moving court of Tactics, but you are ONE player, #7. The other four
// play on their own. Without the ball you pick where YOU go (cut, a spot on the floor, a screen, stay); the court shows
// before you pick whether that gets you the ball (green: they pass it, gold: alley-oop). With the ball you pass, drive,
// shoot or dribble somewhere. Same deterministic beat as Tactics: the preview is exactly what happens, the AI ball
// handler's answer included; only drives and shots roll their percentage.
import '@fontsource/press-start-2p/400.css';
import '../duel/style.css';
import '../rush/style.css';
import '../atb/style.css';
import './style.css';
import { sfx, unlockAudio } from '../audio';
import { pxsfx } from '../pixel/pxsfx';
import { loadAtlas, releaseIndex } from '../pixel/sprites';
import {
  AWAY, H, HOME, HOOP, W, anim, ball, cheer, dribble, ent, face, jump, layoutFans, move, players, proj, say, setFullCourt, setSize, shake,
  startScene, swishNet, throwBall, view, wait, type Ent,
} from '../duel/scene';

// ---------------------------------------------------------------- tuning
const POSSESSIONS = 10;
const TURNS = 8;
const BEAT = 1.0;
const STEP = 1 / 60;
const RUN = 7.6, DEF_SPEED = 5.6;
const OPEN_R = 1.95;
const GUARD = 1.3;
const LANE_R = 0.75;
/** Chance per turn that one defender leaves his man to sit in the paint (cuts get covered). */
const WALL_CHANCE = 0.35;

// ---------------------------------------------------------------- page
setSize(320, 234);
view.mode = 'top';
setFullCourt();
layoutFans();
view.goal = 24;
const app = document.getElementById('app')!;
app.innerHTML = `
  <div class="stage">
    <canvas width="${W}" height="${H}" aria-label="The half court seen from above: you are number 7"></canvas>
    <div class="word" aria-live="polite"></div>
    <div class="rh-top"><span class="rh-sc"><small>SCORE</small><b id="score">0</b></span><span class="rh-clock" id="clock">1/10</span><span class="rh-shot" id="shot">8</span></div>
    <div class="rh-combo" id="combo"></div>
    <div class="jr solo" id="menu" hidden></div>
    <a class="modes" href="../menu/">&#9776; MODES</a>
    <div class="rh-screen show" id="screen">
      <div class="rh-title">TURN BALL <b>SOLO</b></div>
      <div class="rh-how">
        <div>You are <b class="me">#7</b> (the white tag). The other four play on their own.</div>
        <div>Turn by turn: pick <b>where you go</b>. The court shows if you will get the ball.</div>
        <div><i class="dot g"></i>GREEN: they pass it to you.</div>
        <div><i class="dot y"></i>GOLD: open at the rim, <b>ALLEY-OOP</b>.</div>
        <div>With the ball: pass, drive, shoot or dribble somewhere.</div>
        <div>Dunk = <b>2 &times; COMBO</b> (passes in a row).</div>
      </div>
      <div class="rh-res" id="res"></div>
      <button class="rh-go" id="go">PLAY</button>
    </div>
  </div>
  <div class="rh-hint" id="hint"><b class="me">WHITE</b> = you (#7) &middot; <b class="tm">PINK</b> = teammates &middot; click a &#9670; to run there &middot; <b class="gr">green</b> = you get the ball &middot; <b class="go">gold</b> = alley-oop</div>`;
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
const POS = ['PG', 'SG', 'SF', 'PF', 'C'];
const N = (i: number) => (i === YOU ? 'YOU' : `#${NUMS[i]}`);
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
const PG = 0;
/** The one you play: #7. */
const YOU = 2;

/** Seven spots, all around the arc. z < 7.5 is the upper half of the screen. */
const SPOTS: P[] = [
  { x: 4.8, z: 7.5 }, { x: 6.2, z: 2.3 }, { x: 6.2, z: 12.7 }, { x: 12.3, z: 0.9 }, { x: 12.3, z: 14.1 }, { x: 9.3, z: 1.2 }, { x: 9.3, z: 13.8 },
];
const SPOT_NAME = ['TOP', '&#9650; WING', '&#9660; WING', '&#9650; CORNER', '&#9660; CORNER', '&#9650; LOW WING', '&#9660; LOW WING'];
const OUTSIDE = [0, 1, 2, 3, 4, 5, 6];
const RIMS: P[] = [{ x: 11.4, z: 6.4 }, { x: 11.4, z: 8.6 }, { x: 10.8, z: 7.5 }];
const WALL: P = { x: 10.6, z: 7.5 };
const inDunk = (p: P) => p.x >= 10.2 && Math.abs(p.z - 7.5) <= 2.1;
const nearPaint = (p: P) => p.x >= 8.2 && Math.abs(p.z - 7.5) <= 3.2;
const isThree = (p: P) => Math.hypot(p.x - HOOP_H.x, p.z - HOOP_H.z) > 6.0;
/** How late each defender reads his man (s). Yours is the best of them. */
const LAG = [0.45, 0.6, 0.55, 0.55, 0.7];
const dist = (a: P, b: P) => Math.hypot(a.x - b.x, a.z - b.z);

// ---------------------------------------------------------------- the simulation (pure data: it can be cloned to look ahead)
interface Mover { to: P | null; then: P | null; pause: number; speed: number; spot: number }
/** What the AI ball handler does at the end of the beat. */
type Dec = { k: 'hold' } | { k: 'pass'; to: number } | { k: 'oop'; to: number } | { k: 'dunk' } | { k: 'shoot' };
interface Sim {
  t: number;
  seed: number;
  off: P[];
  def: P[];
  mv: Mover[];
  trail: { t: number; x: number; z: number }[][];
  holder: number;
  frozen: number[];
  sag: number[];
  help: { d: number; until: number } | null;
  trap: { d: number; turns: number } | null;
  drive: { ok: boolean } | null;
  /** This turn, this defender leaves his man and sits in the paint. */
  wall: number | null;
  /** The ball arrived during this beat (the new handler does not decide yet). */
  fresh: boolean;
  motion: { cut: number | null; reloc: number | null };
  notes: string[];
}
function rnd(s: Sim) { s.seed = (Math.imul(s.seed, 1664525) + 1013904223) >>> 0; return s.seed / 4294967296; }
const clone = (s: Sim): Sim => structuredClone(s);
const nearestDef = (s: Sim, p: P) => Math.min(...s.def.map((d) => dist(d, p)));

function openness(s: Sim, i: number, lanes = true): 'open' | 'dunk' | 'covered' {
  const a = s.off[i];
  if (i === s.holder) return nearestDef(s, a) > OPEN_R && inDunk(a) ? 'dunk' : 'covered';
  if (nearestDef(s, a) < OPEN_R) return 'covered';
  if (lanes && laneBlocked(s, i)) return 'covered';
  return inDunk(a) ? 'dunk' : 'open';
}
function laneBlocked(s: Sim, i: number): boolean {
  const a = s.off[i], h = s.off[s.holder];
  const L = dist(a, h) || 1;
  for (const q of s.def) {
    const t = ((q.x - h.x) * (a.x - h.x) + (q.z - h.z) * (a.z - h.z)) / L;
    if (t < 1.0 || t > L - 1.0) continue;
    const px = h.x + ((a.x - h.x) * t) / L, pz = h.z + ((a.z - h.z) * t) / L;
    if (Math.hypot(q.x - px, q.z - pz) < LANE_R) return true;
  }
  return false;
}
const room = (s: Sim) => nearestDef(s, s.off[s.holder]);
function driveChance(s: Sim): number {
  if (s.frozen[s.holder] > s.t) return 1;
  const h = s.off[s.holder];
  const mid = { x: (h.x + HOOP_H.x) / 2, z: (h.z + HOOP_H.z) / 2 };
  const helpers = s.def.filter((d, k) => k !== s.holder && dist(d, mid) < 2.2).length;
  return Math.max(0.15, Math.min(0.9, 0.55 + (room(s) - GUARD) * 0.35 - helpers * 0.2 - (s.trap ? 0.15 : 0)));
}
function shotChance(s: Sim): number {
  const h = s.off[s.holder];
  const base = inDunk(h) ? 0.55 : isThree(h) ? 0.3 : 0.4;
  return Math.max(0.08, Math.min(0.85, base + (room(s) - GUARD) * 0.12));
}
function freeSpot(s: Sim, except: number, among = SPOTS.map((_, k) => k)): number {
  const taken = new Set(s.mv.map((m, i) => (i === except ? -1 : m.spot)));
  const free = among.filter((k) => !taken.has(k));
  return free[Math.floor(rnd(s) * free.length)] ?? among[0];
}
function cutToRim(s: Sim, i: number, speed = RUN) {
  const m = s.mv[i];
  const order = RIMS.map((p) => ({ p, r: rnd(s) })).sort((a, b) => a.r - b.r).map((x) => x.p);
  const r = order.find((p) => s.off.every((o, k) => k === i || dist(o, p) > 1.2)) ?? RIMS[2];
  m.spot = freeSpot(s, i);
  m.to = r; m.then = SPOTS[m.spot]; m.pause = 0; m.speed = speed;
}
function goTo(s: Sim, i: number, spot: number, speed = RUN) {
  const m = s.mv[i];
  m.spot = spot; m.to = SPOTS[spot]; m.then = null; m.pause = 0; m.speed = speed;
}
function stepP(p: P, to: P, speed: number, dt: number): boolean {
  const dx = to.x - p.x, dz = to.z - p.z, d = Math.hypot(dx, dz);
  if (d < 0.08) return false;
  const k = Math.min(1, (speed * dt) / d);
  p.x += dx * k; p.z += dz * k;
  return true;
}
function tick(s: Sim, dt: number) {
  s.t += dt;
  s.off.forEach((p, i) => {
    const tr = s.trail[i];
    tr.push({ t: s.t, x: p.x, z: p.z });
    while (tr.length && tr[0].t < s.t - 1.5) tr.shift();
    const m = s.mv[i];
    if (m.pause > 0) { m.pause -= dt; return; }
    if (!m.to) return;
    if (!stepP(p, m.to, m.speed, dt)) {
      if (m.then) { m.to = m.then; m.then = null; m.pause = 0.6; m.speed = RUN; } else m.to = null;
    }
  });
  s.def.forEach((p, d) => {
    if (s.frozen[d] > s.t) return;
    const h = s.off[s.holder];
    if (s.trap && s.trap.d === d) { stepP(p, { x: h.x - 0.5, z: h.z + (h.z < 7.5 ? -0.5 : 0.5) }, DEF_SPEED + 0.8, dt); return; }
    if (s.help && s.help.d === d && s.help.until > s.t) { stepP(p, { x: HOOP_H.x - 1.2, z: HOOP_H.z }, DEF_SPEED + 1, dt); return; }
    if (s.wall === d && !nearPaint(s.off[d])) { stepP(p, WALL, DEF_SPEED, dt); return; }
    const onBall = d === s.holder && !s.drive;
    const late = onBall ? 0.1 : LAG[d];
    const old = s.trail[d].find((q) => q.t >= s.t - late) ?? s.trail[d][0] ?? { x: s.off[d].x, z: s.off[d].z };
    const dx = HOOP_H.x - old.x, dz = HOOP_H.z - old.z, l = Math.hypot(dx, dz) || 1;
    const gap = s.sag[d] > s.t ? Math.min(2.4, l * 0.6) : Math.min(GUARD, l * 0.5);
    stepP(p, { x: old.x + (dx / l) * gap, z: old.z + (dz / l) * gap }, onBall ? DEF_SPEED + 2 : DEF_SPEED, dt);
  });
}
function runBeat(s: Sim) { for (let k = 0; k < Math.round(BEAT / STEP); k++) tick(s, STEP); }

// ---------------------------------------------------------------- the other four
/** This turn's motion of your teammates (picked once per turn, so every preview agrees). */
function pickMotion(s: Sim) {
  const idle = [0, 1, 2, 3, 4].filter((i) => i !== s.holder && i !== YOU && !s.mv[i].to && !nearPaint(s.off[i]));
  const paintBusy = [0, 1, 2, 3, 4].some((i) => i !== s.holder && i !== YOU && (nearPaint(s.off[i]) || RIMS.includes(s.mv[i].to as P)));
  const cut = idle.length && !paintBusy && rnd(s) < 0.6 ? idle[Math.floor(rnd(s) * idle.length)] : null;
  const rest = idle.filter((i) => i !== cut);
  const reloc = rest.length && rnd(s) < 0.5 ? rest[Math.floor(rnd(s) * rest.length)] : null;
  s.motion = { cut, reloc };
}
/** The teammates' own motion. skip: who your play already uses; noCut: you are the cutter (one at a time). */
function motion(s: Sim, skip: number[], noCut = false) {
  const { cut, reloc } = s.motion;
  for (let i = 0; i < 5; i++) {
    if (i === YOU || skip.includes(i) || !s.mv[i].to) continue;
    if (i === s.holder) continue;
    s.notes.push(`${N(i)} ${RIMS.some((r) => r.x === s.mv[i].to!.x && r.z === s.mv[i].to!.z) ? 'keeps cutting' : 'heads back out'}`);
  }
  // A ball handler stuck in the paint dribbles back out.
  const h = s.holder;
  if (h !== YOU && !skip.includes(h) && !s.mv[h].to && nearPaint(s.off[h]) && openness(s, h) !== 'dunk') { goTo(s, h, freeSpot(s, h, OUTSIDE), RUN - 1.6); s.notes.push(`${N(h)} dribbles back out`); }
  if (!noCut && cut !== null && cut !== s.holder && !skip.includes(cut) && !s.mv[cut].to) { cutToRim(s, cut); s.notes.push(`${N(cut)} cuts`); }
  if (reloc !== null && reloc !== s.holder && !skip.includes(reloc) && !s.mv[reloc].to) { goTo(s, reloc, freeSpot(s, reloc)); s.notes.push(`${N(reloc)} moves`); }
}
function spacing(s: Sim, skip: number[], half = false): number[] {
  const moved: number[] = [];
  for (let i = 0; i < 5; i++) {
    if (i === s.holder || i === YOU || skip.includes(i) || !nearPaint(s.off[i])) continue;
    goTo(s, i, freeSpot(s, i, OUTSIDE));
    const m = s.mv[i];
    if (half && m.to) m.to = { x: (s.off[i].x + m.to.x) / 2, z: (s.off[i].z + m.to.z) / 2 };
    s.notes.push(`${N(i)} ${half ? 'starts to clear out' : 'clears out'}`);
    moved.push(i);
  }
  return moved;
}

// ---------------------------------------------------------------- your plays
type Act =
  | { k: 'move'; spot: number }
  | { k: 'cut' }
  | { k: 'screen' }
  | { k: 'stay' }
  | { k: 'pass'; to: number }
  | { k: 'oop'; to: number }
  | { k: 'drive'; ok?: boolean }
  | { k: 'fake' }
  | { k: 'shoot' }
  | { k: 'dunk' };
function applyAct(s: Sim, a: Act) {
  s.notes = [];
  if (s.wall !== null && s.wall !== s.holder) s.notes.push(`${N(s.wall)}'s man guards the paint`);
  const h = s.holder;
  const me = s.mv[YOU];
  if (a.k === 'move') {
    goTo(s, YOU, a.spot, h === YOU ? RUN - 1.6 : RUN);
    motion(s, []);
  } else if (a.k === 'cut') {
    cutToRim(s, YOU, RUN + 0.5);
    me.then = null;
    motion(s, [], true);
  } else if (a.k === 'screen') {
    // You set a pick on his man, he drives off it, you roll to the rim.
    const d = s.def[h];
    me.to = { x: d.x + 0.2, z: d.z + (d.z < 7.5 ? 0.7 : -0.7) }; me.then = RIMS[2]; me.speed = RUN + 2; me.pause = 0;
    const p = s.off[h], m = s.mv[h];
    m.to = { x: 10.9, z: 7.5 + Math.max(-1, Math.min(1, (p.z - 7.5) * 0.3)) }; m.then = null; m.speed = RUN + 0.8; m.pause = 0.3;
    s.frozen[h] = s.t + 1.5;
    if (s.trap) { s.frozen[s.trap.d] = s.t + 1.5; s.trap = null; }
    s.drive = { ok: true };
    s.notes.push(`${N(h)} drives off your screen`);
    const cands = [0, 1, 2, 3, 4].filter((d2) => d2 !== h && s.frozen[d2] <= s.t);
    const hd = cands.sort((x, y) => dist(s.def[x], HOOP_H) - dist(s.def[y], HOOP_H))[0];
    if (hd !== undefined && rnd(s) < 0.6) { s.help = { d: hd, until: s.t + 2.2 }; s.notes.push(`${hd === YOU ? 'your' : `${N(hd)}'s`} man helps`); }
    spacing(s, [YOU]);
  } else if (a.k === 'stay') {
    motion(s, []);
  } else if (a.k === 'pass') {
    const m = s.mv[a.to];
    m.to = null; m.then = null; m.pause = 0.2;
    s.trap = null;
    s.holder = a.to;
    s.fresh = true;
    motion(s, [a.to]);
  } else if (a.k === 'drive') {
    const p = s.off[h];
    const ok = a.ok ?? true;
    me.to = ok ? { x: 10.9, z: 7.5 + Math.max(-1, Math.min(1, (p.z - 7.5) * 0.3)) } : { x: p.x + (HOOP_H.x - p.x) * 0.3, z: p.z + (HOOP_H.z - p.z) * 0.3 };
    me.then = null; me.speed = RUN + 0.8; me.pause = 0;
    s.drive = { ok };
    if (ok) {
      s.frozen[h] = s.t + 0.9;
      const cands = [0, 1, 2, 3, 4].filter((d) => d !== h && s.frozen[d] <= s.t);
      const hd = cands.sort((x, y) => dist(s.def[x], HOOP_H) - dist(s.def[y], HOOP_H))[0];
      if (hd !== undefined && rnd(s) < 0.7) { s.help = { d: hd, until: s.t + 2.2 }; s.notes.push(`help leaves ${N(hd)} open`); }
      s.trap = null;
    }
    spacing(s, []);
  } else if (a.k === 'fake') {
    s.sag[YOU] = s.t + BEAT;
    s.notes.push('your man backs off');
    motion(s, spacing(s, [], true), true);
  }
}
/** The AI ball handler, at the end of the beat: he looks for YOU first. */
function decide(s: Sim, last: boolean): Dec | null {
  const h = s.holder;
  if (h === YOU || s.fresh) return null;
  if (openness(s, h) === 'dunk') return { k: 'dunk' };
  const me = openness(s, YOU);
  if (me === 'dunk') return { k: 'oop', to: YOU };
  if (me === 'open') return { k: 'pass', to: YOU };
  if (s.trap) {
    const o = [0, 1, 2, 3, 4].find((i) => i !== h && i !== YOU && openness(s, i) !== 'covered');
    if (o !== undefined) return { k: 'pass', to: o };
  }
  if (last) return { k: 'shoot' };
  return { k: 'hold' };
}

// ---------------------------------------------------------------- game state
let sim: Sim;
let live = false;
let busy = false;
let combo = 0;
let turns = TURNS;
let poss = 0;
let score = 0;
let ended: (() => void) | null = null;

function give(i: number | null, def = false) {
  ball.free = false; ball.flight = null; ball.bounce = null;
  for (const p of players) p.ball = false;
  if (i === null) return;
  const e = def ? DEF[i] : OFF[i];
  e.ball = true;
  if (!def) { dribble(e); face(e, true); }
}
function sync(dt: number) {
  const put = (e: Ent, p: P, def: boolean) => {
    const nx = WX(p.x), nz = p.z;
    const v = dt > 0 ? Math.hypot(nx - e.x, nz - e.z) / dt : 0;
    if (Math.abs(nx - e.x) > 0.01) face(e, nx > e.x);
    e.x = nx; e.z = nz; e.mv = null;
    const tag = v > 1 ? (e.ball ? 'Sprint_Ball' : def && v < 4.5 ? 'Slide' : 'Sprint') : null;
    if (tag) { if (e.tag !== tag) anim(e, tag, 70, true); } else settle(e, def);
  };
  sim.off.forEach((p, i) => put(OFF[i], p, false));
  sim.def.forEach((p, d) => put(DEF[d], p, true));
}
function settle(e: Ent, def: boolean) {
  if (def) { if (e.tag !== 'Idle_2') { anim(e, 'Idle_2', 110, true); face(e, false); } return; }
  if (e.ball) { if (!e.tag.startsWith('Dribble')) { dribble(e); face(e, true); } return; }
  if (e.tag !== 'Idle') { anim(e, 'Idle', 120, true); face(e, true); }
}
function beat(): Promise<void> {
  return new Promise((res) => {
    let n = Math.round(BEAT / STEP);
    let last = performance.now(), acc = 0;
    const f = (now: number) => {
      acc += Math.min(0.05, (now - last) / 1000) * view.speed;
      last = now;
      let k = 0;
      while (acc >= STEP && n > 0) { tick(sim, STEP); acc -= STEP; n--; k++; }
      sync(k * STEP);
      if (n > 0) requestAnimationFrame(f); else { sync(0); res(); }
    };
    requestAnimationFrame(f);
  });
}

// ---------------------------------------------------------------- look-ahead: what each option leads to
interface Ghost { s: Sim; dec: Dec | null }
function look(a: Act): Ghost | null {
  if (a.k === 'shoot' || a.k === 'dunk' || a.k === 'oop') return null;
  const g = clone(sim);
  applyAct(g, a);
  runBeat(g);
  return { s: g, dec: decide(g, turns <= 1) };
}
/** The outcome of an option in two words (and its colour), from its look-ahead. */
function outcome(gh: Ghost | null): { note: string; cls: string } {
  if (!gh) return { note: '', cls: '' };
  const d = gh.dec, s = gh.s;
  if (!d) return s.holder === YOU ? { note: inDunk(s.off[YOU]) && openness(s, YOU) === 'dunk' ? 'DUNK NEXT' : `SHOT ${Math.round(shotChance(s) * 100)}%`, cls: openness(s, YOU) === 'dunk' ? 'gold' : '' } : { note: 'NO BALL', cls: '' };
  if (d.k === 'oop' && d.to === YOU) return { note: 'ALLEY-OOP!', cls: 'gold' };
  if (d.k === 'pass' && d.to === YOU) return { note: 'BALL TO YOU', cls: 'green' };
  if (d.k === 'dunk') return { note: `${N(s.holder)} DUNKS`, cls: 'gold' };
  if (d.k === 'shoot') return { note: `${N(s.holder)} SHOOTS`, cls: '' };
  if (d.k === 'pass') return { note: `SWING ${N(d.to)}`, cls: '' };
  return { note: 'NO BALL', cls: '' };
}
function decLine(gh: Ghost | null): string {
  if (!gh?.dec) return '';
  const d = gh.dec, h = N(gh.s.holder);
  if (d.k === 'oop') return `<b>THEN:</b> ${h} lobs it to you: ALLEY-OOP.`;
  if (d.k === 'pass' && d.to === YOU) return `<b>THEN:</b> you are open, ${h} passes it to you.`;
  if (d.k === 'dunk') return `<b>THEN:</b> ${h} is free at the rim and dunks.`;
  if (d.k === 'shoot') return `<b>THEN:</b> last turn, ${h} has to shoot.`;
  if (d.k === 'pass') return `<b>THEN:</b> ${h} is trapped and swings it to ${N(d.to)}.`;
  return `<b>THEN:</b> you are covered, ${h} keeps it.`;
}

// ---------------------------------------------------------------- the menu
type Sub = 'root' | 'pass' | 'move';
let sub: Sub = 'root';
let cur = 0;
interface Item { label: string; note?: string; cls?: string; ok: boolean; act?: Act; open?: Sub; back?: boolean; who?: number; spot?: number; why?: string; gh?: Ghost | null }
/** Spots you can run to: not where you are, nobody there or going there. */
function freeSpots(s: Sim): number[] {
  return SPOTS.map((_, k) => k).filter((k) => dist(s.off[YOU], SPOTS[k]) > 1.5
    && [0, 1, 2, 3, 4].every((i) => i === YOU || (dist(s.off[i], SPOTS[k]) > 1.8 && !(s.mv[i].to && s.mv[i].spot === k))));
}
function withLook(it: Item): Item {
  if (!it.act) return it;
  const gh = look(it.act);
  const o = outcome(gh);
  return { ...it, gh, note: it.note ?? o.note, cls: it.cls ?? o.cls };
}
function passItem(s: Sim, i: number): Item | null {
  const o = openness(s, i);
  if (o === 'dunk') return { label: `LOB ${N(i)}`, note: 'ALLEY-OOP!', cls: 'gold', ok: true, act: { k: 'oop', to: i }, who: i, why: `${N(i)} is open at the rim: he catches it in the air and slams.` };
  if (o === 'open') return withLook({ label: `TO ${N(i)} ${POS[i]}`, note: 'OPEN', cls: 'green', ok: true, act: { k: 'pass', to: i }, who: i, why: 'Safe pass: COMBO +1. Then you are free to cut.' });
  return null;
}
function spotItem(k: number, mine: boolean): Item {
  return withLook({ label: SPOT_NAME[k], ok: true, act: { k: 'move', spot: k }, spot: k, why: mine ? `Dribble to the ${SPOT_NAME[k].replace(/&#\d+; /, '').toLowerCase()}. Your man stays on you.` : `Run to the ${SPOT_NAME[k].replace(/&#\d+; /, '').toLowerCase()}. Your man follows, a step late.` });
}
function items(): Item[] {
  const s = sim;
  const out: Item[] = [];
  const back: Item = { label: '&#9664; BACK', ok: true, back: true };
  const mine = s.holder === YOU;
  if (sub === 'root' && mine) {
    if (openness(s, YOU) === 'dunk') out.push({ label: 'DUNK!', cls: 'gold', ok: true, act: { k: 'dunk' }, why: 'Nobody between you and the rim.' });
    const passes = [0, 1, 2, 3, 4].filter((i) => i !== YOU).map((i) => passItem(s, i)).filter((x): x is Item => !!x);
    const gold = passes.some((p) => p.cls === 'gold');
    out.push({ label: 'PASS', note: gold ? 'ALLEY-OOP!' : passes.length ? `${passes.length} OPEN` : 'NOBODY OPEN', cls: gold ? 'gold' : passes.length ? 'green' : '', ok: passes.length > 0, open: 'pass' });
    const canDrive = !inDunk(s.off[YOU]);
    out.push(withLook({ label: 'DRIVE', note: canDrive ? `${Math.round(driveChance(s) * 100)}%` : 'AT THE RIM', cls: '', ok: canDrive, act: { k: 'drive' }, why: 'Beat your man to the rim. A helper may leave his own man open.' }));
    const p = s.off[YOU];
    out.push({ label: inDunk(p) ? 'LAYUP' : isThree(p) ? 'SHOOT 3' : 'SHOOT 2', note: `${Math.round(shotChance(s) * 100)}%`, ok: true, act: { k: 'shoot' }, why: `${Math.round(shotChance(s) * 100)}% for ${isThree(p) ? 3 : 2}. More room, better odds.` });
    out.push(withLook({ label: 'FAKE DRIVE', note: 'MAKES ROOM', cls: '', ok: true, act: { k: 'fake' }, why: 'Show the drive: your man backs off (room to shoot next turn).' }));
    out.push({ label: 'DRIBBLE TO', note: 'PICK A SPOT', ok: true, open: 'move' });
  } else if (sub === 'root') {
    out.push(withLook({ label: 'CUT TO THE RIM', ok: true, act: { k: 'cut' }, why: 'Sprint to the basket. Free when you get there: alley-oop.' }));
    out.push({ label: 'RUN TO', note: 'PICK A SPOT', ok: true, open: 'move' });
    const h = s.holder;
    const canScreen = !nearPaint(s.off[h]);
    if (canScreen) out.push(withLook({ label: `SCREEN FOR ${N(h)}`, ok: true, act: { k: 'screen' }, who: h, why: `Block ${N(h)}'s man: he drives, you roll to the rim.` }));
    out.push(withLook({ label: 'STAY', ok: true, act: { k: 'stay' }, why: 'Stand still and let the play come to you.' }));
    // The spot submenu's note: the best spot there is.
    const best = freeSpots(s).map((k) => outcome(look({ k: 'move', spot: k })));
    const run = out[1];
    if (best.some((o) => o.cls === 'gold')) { run.note = 'ALLEY-OOP!'; run.cls = 'gold'; } else if (best.some((o) => o.cls === 'green')) { run.note = 'BALL TO YOU'; run.cls = 'green'; }
  } else if (sub === 'pass') {
    for (const i of [0, 1, 2, 3, 4]) { const it = i !== YOU ? passItem(s, i) : null; if (it) out.push(it); }
    out.push(back);
  } else {
    if (mine) out.push(withLook({ label: 'STAY HERE', ok: true, act: { k: 'stay' }, why: 'Keep the ball one beat.' }));
    for (const k of freeSpots(s)) out.push(spotItem(k, mine));
    out.push(back);
  }
  return out;
}
let shown: Item[] = [];
let ghost: Ghost | null = null;
let focus: number | null = null;
let focusSpot: number | null = null;
let courtHover: Item | null = null;
function lineFor(it: Item | undefined): string {
  if (!it) return '';
  if (it.open === 'move') return sim.holder === YOU ? 'Dribble to another spot. Click a &#9670; on the court.' : 'Run to a spot on the floor. Click a &#9670; on the court, or pick it here.';
  if (it.open === 'pass') return 'Move the ball. Then you are free to move.';
  const team = it.gh && it.gh.s.notes.length ? `<b>TEAM:</b> ${it.gh.s.notes.join(' &middot; ')}` : '';
  return [it.why ?? '', decLine(it.gh ?? null), team].filter(Boolean).join('<br>');
}
function show(it: Item | undefined) {
  focus = it?.who ?? null;
  focusSpot = it?.spot ?? null;
  ghost = it?.gh ?? null;
}
function setCur(k: number) {
  cur = Math.max(0, Math.min(shown.length - 1, k));
  const el = $('menu');
  el.querySelectorAll<HTMLElement>('.jr-i').forEach((b, j) => b.classList.toggle('cur', j === cur));
  const it = shown[cur];
  if (!courtHover) show(it);
  el.querySelector('.jr-line')!.innerHTML = lineFor(courtHover ?? it);
}
function renderMenu() {
  const el = $('menu');
  if (!live || busy) { el.hidden = true; ghost = null; focus = null; focusSpot = null; courtHover = null; return; }
  shown = items();
  if (cur >= shown.length) cur = shown.length - 1;
  const title = sub === 'root' ? `${sim.holder === YOU ? 'YOUR BALL' : `BALL: ${N(sim.holder)}`} &middot; TURN ${TURNS - turns + 1}/${TURNS}` : sub === 'move' ? (sim.holder === YOU ? 'DRIBBLE TO' : 'RUN TO') : 'PASS';
  el.innerHTML = `<div class="jr-t">${title}</div>${shown.map((x, k) => `<button class="jr-i ${x.cls ?? ''}" data-i="${k}" ${x.ok ? '' : 'disabled'}><span class="hand">&#9654;</span>${x.label}${x.note ? `<em>${x.note}</em>` : ''}</button>`).join('')}<div class="jr-line"></div>`;
  el.hidden = false;
  setCur(cur);
}
async function choose(k: number) {
  const it = shown[k];
  if (!live || busy || !it || !it.ok) return;
  sfx.tap();
  if (it.back) { sub = 'root'; cur = 0; renderMenu(); return; }
  if (it.open) { sub = it.open; cur = 0; renderMenu(); return; }
  if (it.act) await play(it.act);
}
$('menu').addEventListener('pointerdown', (e) => { unlockAudio(); const b = (e.target as HTMLElement).closest<HTMLElement>('[data-i]'); if (b) { e.preventDefault(); choose(+b.dataset.i!); } });
$('menu').addEventListener('pointerover', (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-i]'); if (b && +b.dataset.i! !== cur) { sfx.tick(); setCur(+b.dataset.i!); } });
addEventListener('keydown', (e) => {
  if (!live || busy) return;
  if (e.key === 'ArrowDown') { sfx.tick(); setCur((cur + 1) % shown.length); e.preventDefault(); }
  else if (e.key === 'ArrowUp') { sfx.tick(); setCur((cur - 1 + shown.length) % shown.length); e.preventDefault(); }
  else if (e.key === 'Enter' || e.key === ' ') { choose(cur); e.preventDefault(); }
  else if (e.key === 'Escape' || e.key === 'Backspace') { if (sub !== 'root') { sub = 'root'; cur = 0; renderMenu(); } e.preventDefault(); }
});

// ---------------------------------------------------------------- playing a turn
const toss = (fr: Ent, to: Ent, lob = false) => new Promise<void>((res) => {
  face(fr, to.x > fr.x);
  anim(fr, lob ? 'Free_Throw' : 'Jab', 60);
  const d = Math.hypot(to.x - fr.x, to.z - fr.z);
  throwBall(fr, to.x, to.z, lob ? 2.6 : 1.3, lob ? 1.6 : 0.2, lob ? Math.max(0.3, d / 12) : Math.max(0.25, d / 18), res);
});
async function play(a: Act) {
  busy = true;
  renderMenu();
  const s = sim;
  if (a.k === 'shoot') { await shoot(); return; }
  if (a.k === 'dunk') { await slam(YOU, false); return; }
  if (a.k === 'oop') { combo += 1; await slam(a.to, true); return; }
  if (a.k === 'drive') { a = { ...a, ok: rnd(s) < driveChance(s) }; pxsfx.squeak(); }
  if (a.k === 'cut') pxsfx.squeak();
  if (a.k === 'screen') { say('SCREEN!'); sfx.clash(); }
  if (a.k === 'fake') { say('FAKE!'); anim(OFF[YOU], 'Jab', 60); }
  const from = s.holder;
  applyAct(s, a);
  if (a.k === 'pass') {
    combo += 1;
    const to = a.to;
    toss(OFF[from], OFF[to]).then(() => { give(to); if (combo >= 2) { say(`x${combo}`); sfx.coin(); } });
  }
  await beat();
  if (a.k === 'pass' && !OFF[a.to].ball) give(a.to);
  if (s.drive) {
    if (a.k === 'drive') { say(s.drive.ok ? (s.help ? 'HELP COMES!' : 'BLOW BY!') : 'STOPPED!'); if (!s.drive.ok) sfx.bad(); }
    s.drive = null;
  }
  // The AI ball handler answers (exactly as the preview said).
  const d = decide(s, turns <= 1);
  s.fresh = false;
  if (d?.k === 'dunk') { await slam(s.holder, false); return; }
  if (d?.k === 'oop') { combo += 1; say('ALLEY-OOP!'); await slam(YOU, true); return; }
  if (d?.k === 'shoot') { await shoot(); return; }
  if (d?.k === 'pass') {
    combo += 1;
    await toss(OFF[s.holder], OFF[d.to]);
    give(d.to);
    s.holder = d.to;
    s.mv[d.to].to = null; s.mv[d.to].then = null;
    s.trap = null;
    say(d.to === YOU ? (combo >= 2 ? `YOUR BALL x${combo}` : 'YOUR BALL') : `x${combo}`);
    if (combo >= 2) sfx.coin(); else sfx.tick();
  }
  if (s.trap) {
    s.trap.turns -= 1;
    if (s.trap.turns <= 0) {
      if (dist(s.def[s.trap.d], s.off[s.holder]) < 1.6) { const t = s.trap.d; s.trap = null; await stolen(t); return; }
      s.trap = null;
    }
  }
  turns -= 1;
  if (turns <= 0) { end('SHOT CLOCK!'); return; }
  newTurn();
  busy = false;
  sub = 'root'; cur = 0;
  hud();
  renderMenu();
}
function newTurn() {
  const s = sim;
  s.help = null;
  // You decide where you go every turn: your last run stops here.
  const me = s.mv[YOU]; me.to = null; me.then = null; me.pause = 0;
  if (!s.trap && turns < TURNS && rnd(s) < 0.28) {
    const cands = [0, 1, 2, 3, 4].filter((d) => d !== s.holder && s.frozen[d] <= s.t && dist(s.def[d], s.off[s.holder]) < 7);
    if (cands.length) { s.trap = { d: cands[Math.floor(rnd(s) * cands.length)], turns: 2 }; sfx.whistle(); say('TRAP!'); }
  }
  s.wall = null;
  if (rnd(s) < WALL_CHANCE) {
    const c = [0, 1, 2, 3, 4].filter((d) => d !== s.holder && d !== YOU && d !== s.trap?.d && !nearPaint(s.off[d]));
    if (c.length) s.wall = c[Math.floor(rnd(s) * c.length)];
  }
  pickMotion(s);
}
async function stolen(d: number) {
  give(d, true);
  anim(DEF[d], 'Steal', 70);
  end('STOLEN!', true);
}
async function shoot() {
  const s = sim;
  const e = OFF[s.holder];
  const h = s.off[s.holder];
  const three = isThree(h);
  const made = rnd(s) < shotChance(s);
  const tag = inDunk(h) ? 'Layup' : 'Jumpshot_2';
  face(e, true);
  anim(e, tag, 70);
  const rel = Math.max(1, releaseIndex(tag)) * 70 / 1000;
  jump(e, 0.5, 0.65);
  await wait(rel);
  const HX = HOOP.x, HZ = HOOP.z;
  const d = Math.hypot(HX - e.x, HZ - e.z);
  await new Promise<void>((res) => throwBall(e, HX, HZ, 3.2, 1 + d * 0.15, 0.6 + d * 0.06, () => {
    if (made) { sfx.swish(); swishNet(); ball.flight = { fx: HX, fz: HZ, fh: 3.2, tx: HX - 0.2, tz: HZ, th: 0.15, apex: 0, t: 0, dur: 0.4, done: () => { ball.bounce = { vx: -0.8, vz: 0.3, vh: 2 }; } }; }
    else { sfx.rim(); ball.flight = { fx: HX, fz: HZ, fh: 3.2, tx: HX - 2, tz: HZ + (Math.random() - 0.5) * 3, th: 0.3, apex: 0.8, t: 0, dur: 0.6, done: () => { ball.bounce = { vx: -1, vz: 0, vh: 1.5 }; } }; }
    res();
  }));
  const pts = three ? 3 : 2;
  if (made) { score += pts; hud(); say(`+${pts}`); sfx.good(); cheer(); } else { say('MISS'); sfx.bad(); }
  await wait(1.2);
  finishPoss();
}
/** A dunk: the holder's own, or an alley-oop thrown now by the holder. */
async function slam(i: number, oop: boolean) {
  const e = OFF[i];
  if (oop) { await toss(OFF[sim.holder], e, true); give(i); }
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
  finishPoss();
}
function end(w: string, steal = false) {
  say(w);
  if (steal) { sfx.bad(); shake(0.2); } else sfx.buzzer();
  setTimeout(finishPoss, 1100);
}
function finishPoss() { live = false; busy = false; renderMenu(); ended?.(); }

// ---------------------------------------------------------------- the court: click a ◆ to run there, a teammate to pass to him
function toCanvas(e: { clientX: number; clientY: number }) {
  const r = canvas.getBoundingClientRect();
  return { cx: (e.clientX - r.left) * (W / r.width), cy: (e.clientY - r.top) * (H / r.height) };
}
function courtItem(e: { clientX: number; clientY: number }): Item | null {
  const { cx, cy } = toCanvas(e);
  for (const k of freeSpots(sim)) {
    const q = proj(WX(SPOTS[k].x), SPOTS[k].z);
    if (Math.hypot(q.x - cx, q.y - cy) < 12) return spotItem(k, sim.holder === YOU);
  }
  if (sim.holder !== YOU) return null;
  let best: number | null = null, bd = 26;
  OFF.forEach((p, i) => {
    if (i === YOU) return;
    const q = proj(p.x, p.z, 0);
    const d = Math.hypot(q.x - cx, q.y - 12 - cy);
    if (d < bd) { bd = d; best = i; }
  });
  return best === null ? null : passItem(sim, best);
}
canvas.addEventListener('pointerdown', (e) => {
  unlockAudio();
  if (!live || busy) return;
  const it = courtItem(e);
  if (it?.act) { sfx.tap(); play(it.act); }
});
canvas.addEventListener('pointermove', (e) => {
  if (!live || busy) return;
  const it = courtItem(e);
  canvas.style.cursor = it ? 'pointer' : '';
  const same = (a: Item | null, b: Item | null) => a?.label === b?.label;
  if (same(it, courtHover)) return;
  courtHover = it;
  if (!it) { setCur(cur); return; }
  show(it);
  $('menu').querySelector('.jr-line')!.innerHTML = `<b>${it.label}</b> ${it.note ?? ''}<br>${lineFor(it)}`;
});
canvas.addEventListener('pointerleave', () => { if (courtHover) { courtHover = null; if (live && !busy) setCur(cur); } });

// ---------------------------------------------------------------- drawing
const INK = '#1b1029';
const C_TEAM = '#f72585', C_OPEN = '#3ddc97', C_DUNK = '#ffd166', C_BALL = '#ff9f1c', C_BAD = '#ff5c7a', C_DEF = '#7ee0ff', C_YOU = '#fff7ea';
function px(g: CanvasRenderingContext2D, x: number, y: number, c: string, w = 1, h = 1) { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), w, h); }
function disk(g: CanvasRenderingContext2D, p: P, color: string, r: number, alpha = 0.4) {
  const c = proj(WX(p.x), p.z), k = proj(WX(p.x) + r, p.z);
  const rx = k.x - c.x;
  g.save(); g.globalAlpha = alpha; g.fillStyle = color;
  g.beginPath(); g.ellipse(c.x, c.y, rx, rx * 0.95, 0, 0, Math.PI * 2); g.fill(); g.restore();
}
function ring(g: CanvasRenderingContext2D, p: P, color: string, r: number, dashed = false) {
  const n = 32;
  for (const [c, o] of [[INK, 1], [color, 0]] as const) for (let a = 0; a < n; a++) {
    if (dashed && a % 4 >= 2) continue;
    const t = (a / n) * Math.PI * 2;
    const q = proj(WX(p.x) + Math.cos(t) * r, p.z + Math.sin(t) * r * 1.3);
    px(g, q.x, q.y + o, c, 2, 1);
  }
}
function arrow(g: CanvasRenderingContext2D, a: P, b: P, color: string, wide = false) {
  const A = proj(WX(a.x), a.z), B = proj(WX(b.x), b.z);
  const len = Math.hypot(B.x - A.x, B.y - A.y);
  if (len < 8) return;
  const ux = (B.x - A.x) / len, uy = (B.y - A.y) / len;
  const w = wide ? 3 : 2, hd = wide ? 5 : 4;
  g.save();
  g.lineCap = 'round';
  for (const [c, lw] of [[INK, w + 2], [color, w]] as const) {
    g.strokeStyle = c; g.lineWidth = lw;
    g.beginPath(); g.moveTo(A.x + ux * 5, A.y + uy * 5); g.lineTo(B.x - ux * 5, B.y - uy * 5); g.stroke();
  }
  for (const [c, o] of [[INK, 1.5], [color, 0]] as const) {
    g.fillStyle = c;
    g.beginPath();
    g.moveTo(B.x + ux * o, B.y + uy * o);
    g.lineTo(B.x - ux * (hd + 3 + o) - uy * (hd + o), B.y - uy * (hd + 3 + o) + ux * (hd + o));
    g.lineTo(B.x - ux * (hd + 3 + o) + uy * (hd + o), B.y - uy * (hd + 3 + o) - ux * (hd + o));
    g.closePath(); g.fill();
  }
  g.restore();
}
function ballArc(g: CanvasRenderingContext2D, a: P, b: P, lob: boolean) {
  for (let i = 1; i < 12; i++) {
    const t = i / 12;
    const q = proj(WX(a.x + (b.x - a.x) * t), a.z + (b.z - a.z) * t, 1.2 + Math.sin(Math.PI * t) * (lob ? 2.2 : 0.4));
    px(g, q.x - 1, q.y - 1, INK, 3, 3);
    px(g, q.x, q.y, C_BALL, 1, 1);
  }
}
/** A spot you can run to: a small diamond (bigger, in the outcome's colour, when it is the one under the cursor). */
function diamond(g: CanvasRenderingContext2D, p: P, color: string, r: number) {
  const c = proj(WX(p.x), p.z);
  const X = Math.round(c.x), Y = Math.round(c.y);
  for (const [col, rr] of [[INK, r + 1], [color, r]] as const) {
    g.fillStyle = col;
    for (let dy = -rr; dy <= rr; dy++) { const w = rr - Math.abs(dy); g.fillRect(X - w, Y + dy, w * 2 + 1, 1); }
  }
}
const GLYPH: Record<string, string> = {
  D: '110101101101110', U: '101101101101111', N: '110101101101101', K: '101101110101101', T: '111010010010010', R: '110101110101101', A: '010101111101101', P: '110101110100100',
  Y: '101101010010010', O: '111101101101111',
};
function word(g: CanvasRenderingContext2D, s: string, x: number, y: number, color: string) {
  g.fillStyle = color;
  for (let i = 0; i < s.length; i++) { const m = GLYPH[s[i]]; if (m) for (let k = 0; k < 15; k++) if (m[k] === '1') g.fillRect(x + i * 4 + (k % 3), y + Math.floor(k / 3), 1, 1); }
}
const DIG: Record<string, string> = {
  0: '111101101101111', 1: '010110010010111', 2: '111001111100111', 3: '111001111001111', 5: '111100111001111', 7: '111001010010010',
};
function digits(g: CanvasRenderingContext2D, s: string, x: number, y: number, color: string) {
  g.fillStyle = color;
  for (let i = 0; i < s.length; i++) { const m = DIG[s[i]]; if (m) for (let k = 0; k < 15; k++) if (m[k] === '1') g.fillRect(x + i * 4 + (k % 3), y + Math.floor(k / 3), 1, 1); }
}
/** A teammate's number tag, or YOUR tag (white, "YOU"). */
function tag(g: CanvasRenderingContext2D, x: number, y: number, i: number, bg: string) {
  const txt = i === YOU ? 'YOU' : String(NUMS[i]);
  const X = Math.round(x) - txt.length * 2 - 2, Y = Math.round(y);
  g.fillStyle = INK; g.fillRect(X - 1, Y - 1, txt.length * 4 + 5, 10);
  g.fillStyle = bg; g.fillRect(X, Y, txt.length * 4 + 3, 8);
  if (i === YOU) word(g, txt, X + 2, Y + 2, INK);
  else digits(g, txt, X + 2, Y + 2, bg === C_TEAM ? '#fff7ea' : INK);
}
const colorOf = (o: string) => (o === 'dunk' ? C_DUNK : o === 'open' ? C_OPEN : null);
/** Your colour after the look-ahead: gold = alley-oop, green = they pass to you. */
function youColor(gh: Ghost): string {
  if (gh.dec?.k === 'oop' && gh.dec.to === YOU) return C_DUNK;
  if (gh.dec?.k === 'pass' && gh.dec.to === YOU) return C_OPEN;
  if (gh.s.holder === YOU && openness(gh.s, YOU) === 'dunk') return C_DUNK;
  return C_YOU;
}
view.underlay = (g) => {
  if (!live || !sim) return;
  const s = sim;
  const thinking = !busy;
  const mine = s.holder === YOU;
  s.off.forEach((p, i) => {
    if (i === YOU) ring(g, p, C_YOU, 0.75);
    if (i === s.holder) { ring(g, p, C_BALL, 0.55); if (s.trap) ring(g, p, C_BAD, 0.95, true); }
    if (!thinking || !mine) return;
    const c = colorOf(openness(s, i));
    if (c && i !== YOU) { disk(g, p, c, 0.75); ring(g, p, c, 0.75); }
    if (i === YOU && c) disk(g, p, c, 0.95);
  });
  s.def.forEach((p, d) => { if (s.frozen[d] > s.t) ring(g, p, '#b9a8d8', 0.6, true); });
  if (s.wall !== null && thinking) ring(g, WALL, C_DEF, 1.1, true);
  if (!thinking) return;
  // Where you can run: a diamond on every free spot.
  if (sub !== 'pass') for (const k of freeSpots(s)) diamond(g, SPOTS[k], focusSpot === k && ghost ? youColor(ghost) : '#b9a8d8', focusSpot === k ? 4 : 2);
  if (ghost) {
    const G = ghost.s;
    const key = new Set([G.help?.d, G.trap?.d, G.wall].filter((d): d is number => d !== undefined && d !== null));
    G.def.forEach((p, d) => { if (key.has(d) && dist(p, s.def[d]) > 0.8) arrow(g, s.def[d], p, C_DEF); });
    // Teammates first (thin), you last (wide, on top).
    G.off.forEach((p, i) => { if (i !== YOU && dist(p, s.off[i]) > 0.8) arrow(g, s.off[i], p, i === s.holder ? C_BALL : C_TEAM); });
    const me = G.off[YOU];
    if (dist(me, s.off[YOU]) > 0.8) arrow(g, s.off[YOU], me, youColor(ghost), true);
    const yc = youColor(ghost);
    if (yc !== C_YOU) ring(g, me, yc, 0.85, true);
  }
};
view.overlay = (g) => {
  if (!sim) return;
  const s = sim;
  const thinking = live && !busy;
  // The ball's path: your pass under the cursor, or the AI handler's pass to you after the beat.
  if (thinking && ghost && focus !== null && s.holder === YOU) ballArc(g, s.off[YOU], s.off[focus], false);
  if (thinking && ghost?.dec && (ghost.dec.k === 'pass' || ghost.dec.k === 'oop')) ballArc(g, ghost.s.off[ghost.s.holder], ghost.s.off[ghost.dec.to], ghost.dec.k === 'oop');
  OFF.forEach((e, i) => {
    const q = proj(e.x, e.z, e.h);
    const o = thinking ? openness(s, i) : 'covered';
    if (o === 'dunk' && (s.holder === YOU || i === s.holder)) {
      const y = Math.round(q.y) - 56 - (Math.sin(performance.now() / 90) > 0 ? 1 : 0);
      g.fillStyle = C_DUNK; g.fillRect(Math.round(q.x) - 9, y - 2, 19, 9);
      word(g, 'DUNK', Math.round(q.x) - 7, y, INK);
    }
    const passTarget = s.holder === YOU && i !== YOU && thinking ? colorOf(o) : null;
    tag(g, q.x, q.y - 40, i, i === YOU ? C_YOU : passTarget ?? (i === s.holder ? C_BALL : C_TEAM));
  });
  if (thinking && ghost) ghost.s.off.forEach((p, i) => {
    if (dist(p, s.off[i]) < 0.8) return;
    const q = proj(WX(p.x), p.z);
    tag(g, q.x, q.y + 5, i, i === YOU ? youColor(ghost!) : C_TEAM);
  });
  if (s.trap && live) {
    const e = DEF[s.trap.d];
    const q = proj(e.x, e.z, e.h);
    const x = Math.round(q.x) - 12, y = Math.round(q.y) - 54;
    g.fillStyle = C_BAD; g.fillRect(x, y - 2, 25, 9);
    word(g, 'TRAP', x + 2, y, INK);
    digits(g, String(s.trap.turns), x + 19, y, '#fff7ea');
  }
};

// ---------------------------------------------------------------- HUD and the game
function hud() {
  $('score').textContent = String(score);
  $('clock').textContent = `${Math.min(poss, POSSESSIONS)}/${POSSESSIONS}`;
  const sh = $('shot');
  sh.textContent = String(Math.max(0, turns));
  sh.classList.toggle('low', live && turns <= 2);
  $('combo').innerHTML = combo >= 1 ? `COMBO <b>x${combo}</b>` : '';
  $('combo').classList.toggle('hot', combo >= 3);
}
function newSim(): Sim {
  const seed = (Math.random() * 4294967296) >>> 0;
  const s: Sim = {
    t: 0, seed, off: [], def: [], mv: [], trail: [[], [], [], [], []], holder: PG, frozen: [0, 0, 0, 0, 0], sag: [0, 0, 0, 0, 0],
    help: null, trap: null, drive: null, wall: null, fresh: false, motion: { cut: null, reloc: null }, notes: [],
  };
  const order = [1, 2, 3, 4, 5, 6].map((k) => ({ k, r: rnd(s) })).sort((a, b) => a.r - b.r).map((x) => x.k);
  for (let i = 0; i < 5; i++) {
    const k = i === 0 ? 0 : order[i - 1];
    s.off.push({ ...SPOTS[k] });
    s.mv.push({ to: null, then: null, pause: 0, speed: RUN, spot: k });
    const a = SPOTS[k];
    const dx = HOOP_H.x - a.x, dz = HOOP_H.z - a.z, l = Math.hypot(dx, dz);
    s.def.push({ x: a.x + (dx / l) * GUARD, z: a.z + (dz / l) * GUARD });
  }
  pickMotion(s);
  return s;
}
async function possession() {
  sim = newSim();
  OFF.forEach((e) => { e.h = 0; e.mv = null; anim(e, 'Idle', 120, true); });
  DEF.forEach((e) => { e.h = 0; e.mv = null; anim(e, 'Idle_2', 110, true); });
  sync(0);
  give(PG);
  combo = 0; turns = TURNS;
  poss += 1;
  hud();
  await wait(0.4);
  say(`BALL ${poss}`);
  sfx.whistle();
  live = true; busy = false; sub = 'root'; cur = 0;
  renderMenu();
  await new Promise<void>((res) => { ended = res; });
  ended = null;
}
function best(): number { try { return Number(localStorage.getItem('solo-best') || 0); } catch { return 0; } }
function saveBest(v: number) { try { localStorage.setItem('solo-best', String(v)); } catch { /* private mode */ } }
async function game() {
  for (;;) {
    $('screen').classList.add('show');
    await new Promise<void>((res) => { $('go').onclick = () => { unlockAudio(); sfx.tap(); res(); }; });
    $('screen').classList.remove('show');
    score = 0; poss = 0;
    while (poss < POSSESSIONS) await possession();
    const b = best();
    if (score > b) saveBest(score);
    $('res').innerHTML = `FINAL <b>${score}</b>${score > b ? ' &middot; <em>NEW BEST!</em>' : ` &middot; BEST ${b}`}`;
    $('go').textContent = 'PLAY AGAIN';
    sfx.buzzer();
  }
}

// Hook for automated checks.
(window as unknown as { __solo: unknown }).__solo = {
  get state() {
    return sim ? {
      live, busy, sub, holder: sim.holder, combo, turns, score, poss,
      items: live && !busy ? shown.map((x) => `${x.label}|${x.note ?? ''}`) : [], notes: ghost?.s.notes ?? [], dec: ghost?.dec ?? null,
    } : null;
  },
  choose: (label: string) => { const k = shown.findIndex((x) => x.label.startsWith(label)); if (k >= 0) { setCur(k); choose(k); } return k; },
  ghost: () => ghost && ghost.s.off.concat(ghost.s.def).map((p) => `${p.x.toFixed(3)},${p.z.toFixed(3)}`).join(' '),
  real: () => sim.off.concat(sim.def).map((p) => `${p.x.toFixed(3)},${p.z.toFixed(3)}`).join(' '),
  start: () => $('go').click(),
};

hud();
loadAtlas().then(() => {
  startScene(canvas, app.querySelector<HTMLElement>('.word')!);
  sim = newSim();
  sync(0);
  game();
}).catch(() => { app.innerHTML = '<p style="padding:24px">Could not load the game art. Reload to try again.</p>'; });

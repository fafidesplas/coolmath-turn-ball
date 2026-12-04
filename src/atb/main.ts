// Turn Ball Tactics (page /atb/): real turns on a moving court. You only ever decide what the ball handler does;
// every choice is a whole PLAY: his move plus how the other four react (who cuts, who spaces out, who screens),
// written under the option and drawn on the court before you pick (dotted runs, ghost numbers, dashed rings = who
// will be open). Then one BEAT plays: a second in which everybody moves at once.
// Four verbs: PASS, DRIVE, SHOOT, HOLD. Special moves (★) show up inside them when a player's gift and the court
// allow it: #3's no-look pass, #11's step-back three, #7's lead lob (thrown before he gets to the rim), #21's juke
// to get free for the catch, #55's pick and roll. The simulation is deterministic per turn (a seeded random), so the
// preview is exactly what will happen; only a drive and a shot roll their percentage.
import '@fontsource/press-start-2p/400.css';
import '../duel/style.css';
import '../rush/style.css';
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
/** One beat: how long everybody moves after a choice (s). */
const BEAT = 1.0;
const STEP = 1 / 60;
const RUN = 7.6, DEF_SPEED = 5.6;
const OPEN_R = 1.95;
/** How far a defender plays off his man (meters): enough to see both. */
const GUARD = 1.3;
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
    <canvas width="${W}" height="${H}" aria-label="The half court seen from above: your five against theirs"></canvas>
    <div class="word" aria-live="polite"></div>
    <div class="rh-top"><span class="rh-sc"><small>SCORE</small><b id="score">0</b></span><span class="rh-clock" id="clock">1/10</span><span class="rh-shot" id="shot">8</span></div>
    <div class="rh-combo" id="combo"></div>
    <div class="jr" id="menu" hidden></div>
    <a class="modes" href="../menu/">&#9776; MODES</a>
    <div class="rh-screen show" id="screen">
      <div class="rh-title">TURN BALL <b>TACTICS</b></div>
      <div class="rh-how">
        <div>Turn by turn: the court <b>waits</b> for you.</div>
        <div>You pick what the <b>ball handler</b> does. The other four react: the option tells how, the court shows it.</div>
        <div><i class="dot g"></i>Solid ring: open <b>now</b>. Dashed: open <b>after the play</b>.</div>
        <div><i class="dot y"></i>GOLD = open at the rim: <b>ALLEY-OOP</b>.</div>
        <div><b class="sp">&#9733;</b> Special moves show up when a player's gift fits the court.</div>
        <div>Dunk = <b>2 &times; COMBO</b> (passes in a row).</div>
      </div>
      <div class="rh-res" id="res"></div>
      <button class="rh-go" id="go">PLAY</button>
    </div>
  </div>
  <div class="rh-hint" id="hint"><b class="tm">PINK</b> = your five &middot; arrows = where they go &middot; <b class="sp">&#9733;</b> #3 NO-LOOK PASS &middot; #11 STEP-BACK 3 &middot; #7 LEAD LOB &middot; #21 JUKE &middot; #55 PICK &amp; ROLL</div>`;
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
const N = (i: number) => `#${NUMS[i]}`;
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
/** The players with a gift (their special move). */
const PG = 0, SG = 1, SF = 2, PF = 3, C = 4;

/** Seven spots, all around the arc (none in the middle: room to see and to cut). */
const SPOTS: P[] = [
  { x: 4.8, z: 7.5 }, { x: 6.2, z: 2.3 }, { x: 6.2, z: 12.7 }, { x: 12.3, z: 0.9 }, { x: 12.3, z: 14.1 }, { x: 9.3, z: 1.2 }, { x: 9.3, z: 13.8 },
];
const OUTSIDE = [0, 1, 2, 3, 4, 5, 6];
const RIMS: P[] = [{ x: 11.4, z: 6.4 }, { x: 11.4, z: 8.6 }, { x: 10.8, z: 7.5 }];
const inDunk = (p: P) => p.x >= 10.2 && Math.abs(p.z - 7.5) <= 2.1;
const nearPaint = (p: P) => p.x >= 8.2 && Math.abs(p.z - 7.5) <= 3.2;
const isThree = (p: P) => Math.hypot(p.x - HOOP_H.x, p.z - HOOP_H.z) > 6.0;
const LAG = [0.45, 0.6, 0.65, 0.55, 0.7];
const dist = (a: P, b: P) => Math.hypot(a.x - b.x, a.z - b.z);

// ---------------------------------------------------------------- the simulation (pure data: it can be cloned to look ahead)
interface Mover { to: P | null; then: P | null; pause: number; speed: number; spot: number }
interface Sim {
  t: number;
  seed: number;
  off: P[];
  def: P[];
  mv: Mover[];
  trail: { t: number; x: number; z: number }[][];
  holder: number;
  /** Defenders stuck (beaten, screened, juked) until this time. */
  frozen: number[];
  /** Defenders backing off (fooled by a fake) until this time. */
  sag: number[];
  help: { d: number; until: number } | null;
  trap: { d: number; turns: number } | null;
  drive: { ok: boolean } | null;
  /** A defender fooled by a fake pass: he jumps into the lane until this time. */
  deny: { d: number; until: number } | null;
  /** This turn's team motion when you do not call anything else: who cuts, who moves to another spot. */
  motion: { cut: number | null; reloc: number | null };
  /** What the other four do in the play being previewed / played (for the menu). */
  notes: string[];
}
function rnd(s: Sim) { s.seed = (Math.imul(s.seed, 1664525) + 1013904223) >>> 0; return s.seed / 4294967296; }
const clone = (s: Sim): Sim => structuredClone(s);
const nearestDef = (s: Sim, p: P) => Math.min(...s.def.map((d) => dist(d, p)));

/** Open for a pass: nobody on him and (unless the pass ignores it) nobody in the lane. */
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
function shotChance(s: Sim, stepBack = false): number {
  const h = s.off[s.holder];
  const base = inDunk(h) ? 0.55 : isThree(h) || stepBack ? 0.28 : 0.38;
  return Math.max(0.08, Math.min(0.85, base + (room(s) - GUARD) * 0.12 + (stepBack ? 0.2 : 0)));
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
function goTo(s: Sim, i: number, spot: number) {
  const m = s.mv[i];
  m.spot = spot; m.to = SPOTS[spot]; m.then = null; m.pause = 0; m.speed = RUN;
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
    if (s.deny && s.deny.d === d && s.deny.until > s.t) { const a = s.off[d]; stepP(p, { x: a.x + (h.x - a.x) * 0.45, z: a.z + (h.z - a.z) * 0.45 }, DEF_SPEED + 1.5, dt); return; }
    const onBall = d === s.holder && !s.drive;
    const late = onBall ? 0.1 : LAG[d];
    const old = s.trail[d].find((q) => q.t >= s.t - late) ?? s.trail[d][0] ?? { x: s.off[d].x, z: s.off[d].z };
    const dx = HOOP_H.x - old.x, dz = HOOP_H.z - old.z, l = Math.hypot(dx, dz) || 1;
    const gap = s.sag[d] > s.t ? Math.min(2.4, l * 0.6) : Math.min(GUARD, l * 0.5);
    stepP(p, { x: old.x + (dx / l) * gap, z: old.z + (dz / l) * gap }, onBall ? DEF_SPEED + 2 : DEF_SPEED, dt);
  });
}
function runBeat(s: Sim) { for (let k = 0; k < Math.round(BEAT / STEP); k++) tick(s, STEP); }

// ---------------------------------------------------------------- the team's reactions
/** This turn's motion (picked once per turn, so every preview agrees): one man cuts, maybe one relocates. */
function pickMotion(s: Sim) {
  const idle = [0, 1, 2, 3, 4].filter((i) => i !== s.holder && !s.mv[i].to && !nearPaint(s.off[i]));
  // One cutter at a time: nobody cuts while someone is still in the paint or on his way there.
  const paintBusy = [0, 1, 2, 3, 4].some((i) => i !== s.holder && (nearPaint(s.off[i]) || RIMS.includes(s.mv[i].to as P)));
  const cut = idle.length && !paintBusy ? idle[Math.floor(rnd(s) * idle.length)] : null;
  const rest = idle.filter((i) => i !== cut);
  const reloc = rest.length && rnd(s) < 0.5 ? rest[Math.floor(rnd(s) * rest.length)] : null;
  s.motion = { cut, reloc };
}
/**
 * The team's own motion (the same whatever the ball handler does, unless his move makes them react): the cutter
 * cuts, another man moves to a free spot. skip: who the play already uses; noCut: the play already sends a man to
 * the rim (one cutter at a time).
 */
function motion(s: Sim, skip: number[], noCut = false) {
  const { cut, reloc } = s.motion;
  // Runs already under way go on (say so: the arrow is theirs).
  for (let i = 0; i < 5; i++) if (i !== s.holder && !skip.includes(i) && s.mv[i].to) s.notes.push(`${N(i)} ${RIMS.some((r) => r.x === s.mv[i].to!.x && r.z === s.mv[i].to!.z) ? 'keeps cutting' : 'heads back out'}`);
  if (!noCut && cut !== null && cut !== s.holder && !skip.includes(cut) && !s.mv[cut].to) { cutToRim(s, cut); s.notes.push(`${N(cut)} cuts`); }
  if (reloc !== null && reloc !== s.holder && !skip.includes(reloc) && !s.mv[reloc].to) { goTo(s, reloc, freeSpot(s, -1)); s.notes.push(`${N(reloc)} to a new spot`); }
}
/** Spacing for a drive: whoever is near the paint gets out of the way (half way for a fake drive). */
function spacing(s: Sim, skip: number[], half = false): number[] {
  const moved: number[] = [];
  for (let i = 0; i < 5; i++) {
    if (i === s.holder || skip.includes(i) || !nearPaint(s.off[i])) continue;
    goTo(s, i, freeSpot(s, i, OUTSIDE));
    const m = s.mv[i];
    if (half && m.to) m.to = { x: (s.off[i].x + m.to.x) / 2, z: (s.off[i].z + m.to.z) / 2 };
    s.notes.push(`${N(i)} ${half ? 'starts to space out' : 'spaces out'}`);
    moved.push(i);
  }
  return moved;
}
/** The teammate a fake pass goes to: the nearest one out on the floor. */
function fakeTarget(s: Sim): number | null {
  const h = s.off[s.holder];
  const c = [0, 1, 2, 3, 4].filter((i) => i !== s.holder && !s.mv[i].to && !nearPaint(s.off[i])).sort((a, b) => dist(s.off[a], h) - dist(s.off[b], h));
  return c[0] ?? null;
}

// ---------------------------------------------------------------- the plays
type Act =
  | { k: 'pass'; to: number; how: 'plain' | 'noLook' | 'juke' | 'lead' }
  | { k: 'oop'; to: number }
  | { k: 'drive'; how: 'plain' | 'pnr'; ok?: boolean }
  | { k: 'shoot'; stepBack: boolean }
  | { k: 'dunk' }
  | { k: 'hold'; how: 'motion' | 'fake' | 'fakePass'; to?: number };
/** Put a play on the court (before its beat). */
function applyAct(s: Sim, a: Act) {
  s.notes = [];
  const h = s.holder;
  if (a.k === 'pass') {
    const m = s.mv[a.to];
    if (s.trap) s.trap = null;
    if (a.how === 'lead') {
      // He cuts, the lob is thrown to where he will take off: the dunk comes at the end of the beat.
      cutToRim(s, a.to, RUN + 1);
      s.notes.push(`${N(a.to)} cuts, the lob meets him`);
      motion(s, [a.to], true);
      return;
    }
    m.to = null; m.then = null; m.pause = 0.2;
    if (a.how === 'juke') {
      // A quick fake and he steps away from his man to the ball.
      s.frozen[a.to] = s.t + 0.8;
      const p = s.off[a.to], q = s.off[h], l = dist(p, q) || 1;
      m.to = { x: p.x + ((q.x - p.x) / l) * 1.5, z: p.z + ((q.z - p.z) / l) * 1.5 }; m.pause = 0; m.speed = RUN;
      s.notes.push(`${N(a.to)} jukes free`);
    }
    s.holder = a.to;
    // Give and go: the passer cuts.
    const go = !inDunk(s.off[h]);
    if (go) { cutToRim(s, h); s.notes.push(`${N(h)} give & go`); }
    motion(s, [h, a.to], go);
  } else if (a.k === 'drive') {
    const p = s.off[h];
    const m = s.mv[h];
    const ok = a.how === 'pnr' ? true : a.ok ?? true;
    m.to = ok ? { x: 10.9, z: 7.5 + Math.max(-1, Math.min(1, (p.z - 7.5) * 0.3)) } : { x: p.x + (HOOP_H.x - p.x) * 0.3, z: p.z + (HOOP_H.z - p.z) * 0.3 };
    m.then = null; m.speed = RUN + 0.8; m.pause = 0;
    s.drive = { ok };
    const skip: number[] = [];
    if (a.how === 'pnr') {
      const d = s.def[h];
      const c = s.mv[C];
      c.to = { x: d.x + 0.4, z: d.z + 0.6 }; c.then = RIMS[2]; c.speed = RUN + 3; c.pause = 0; c.spot = freeSpot(s, C);
      s.frozen[h] = s.t + 1.6;
      if (s.trap) { s.frozen[s.trap.d] = s.t + 1.6; }
      s.notes.push(`${N(C)} screens & rolls`);
      skip.push(C);
    }
    if (ok) {
      s.frozen[h] = Math.max(s.frozen[h], s.t + 0.9);
      const cands = [0, 1, 2, 3, 4].filter((d) => d !== h && !skip.includes(d) && s.frozen[d] <= s.t);
      const hd = cands.sort((x, y) => dist(s.def[x], HOOP_H) - dist(s.def[y], HOOP_H))[0];
      if (hd !== undefined && rnd(s) < 0.7) { s.help = { d: hd, until: s.t + 2.2 }; s.notes.push(`help leaves ${N(hd)} open`); }
      s.trap = null;
    }
    spacing(s, skip);
  } else if (a.k === 'hold') {
    if (a.how === 'fake') {
      // He shows the drive: his man backs off, and the teammates near the paint start to clear it, as for a drive.
      s.sag[h] = s.t + BEAT;
      s.notes.push('his man backs off');
      motion(s, spacing(s, [], true), true);
      return;
    }
    if (a.how === 'fakePass' && a.to !== undefined) {
      // He shows the pass: that man's defender jumps the lane, so he cuts behind him.
      s.deny = { d: a.to, until: s.t + BEAT };
      cutToRim(s, a.to, RUN + 1);
      s.notes.push(`${N(a.to)}'s man jumps the pass`, `${N(a.to)} cuts behind him`);
      motion(s, [a.to], true);
      return;
    }
    motion(s, []);
    if (!s.notes.length) s.notes.push('nobody moves');
  }
}
/** Would a lob to #7 meet him open at the rim after a cut? (looks one beat ahead) */
function leadLobOk(s: Sim): boolean {
  // A set play: it needs a pass before it (the defense has to be moving).
  if (combo < 1 || s.holder === SF || inDunk(s.off[SF])) return false;
  const g = clone(s);
  applyAct(g, { k: 'pass', to: SF, how: 'lead' });
  runBeat(g);
  return nearestDef(g, g.off[SF]) > OPEN_R && inDunk(g.off[SF]);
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
/** One-shot gestures (a fake, a pass) play out whole: the beat's run/idle animation waits for them. */
const gestureEnd = new Map<Ent, number>();
function gesture(e: Ent, tag: string, ms: number) {
  gestureEnd.set(e, performance.now() + (anim(e, tag, ms) * 1000) / view.speed);
}
function sync(dt: number) {
  const put = (e: Ent, p: P, def: boolean) => {
    const nx = WX(p.x), nz = p.z;
    const v = dt > 0 ? Math.hypot(nx - e.x, nz - e.z) / dt : 0;
    if (Math.abs(nx - e.x) > 0.01) face(e, nx > e.x);
    e.x = nx; e.z = nz; e.mv = null;
    if ((gestureEnd.get(e) ?? 0) > performance.now()) return;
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
/** Play one beat in real time, on the same fixed steps as the look-ahead (so it matches the ghosts). */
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

// ---------------------------------------------------------------- the menu: four verbs, each with its plays
type Sub = 'root' | 'pass' | 'drive' | 'shoot' | 'hold';
let sub: Sub = 'root';
let cur = 0;
interface Item { label: string; note?: string; cls?: string; ok: boolean; act?: Act; open?: Sub; back?: boolean; who?: number; why?: string }
const VERB_LINE: Record<Exclude<Sub, 'root'>, string> = {
  pass: 'Move the ball. The passer cuts after it (give and go).',
  drive: 'Attack the rim. The others space the floor.',
  shoot: 'Shoot: ends the possession.',
  hold: 'Keep the ball one beat and let the play develop.',
};
const SP = '&#9733; ';
/** The pass to one teammate, the best way there is (a special one when it fits). */
function passItem(s: Sim, i: number): Item | null {
  const o = openness(s, i);
  const who = `${N(i)} ${POS[i]}`;
  if (o === 'dunk') return { label: `LOB ${N(i)}`, note: 'ALLEY-OOP!', cls: 'gold', ok: true, act: { k: 'oop', to: i }, who: i, why: 'Open at the rim: he catches it in the air and slams.' };
  if (i === SF && leadLobOk(s)) return { label: `${SP}LEAD LOB ${N(i)}`, note: 'SLAM', cls: 'star', ok: true, act: { k: 'pass', to: i, how: 'lead' }, who: i, why: '#7 HOPS (after a pass): throw it now, he catches it at the rim.' };
  if (o === 'open') return { label: `TO ${who}`, note: 'OPEN', cls: 'green', ok: true, act: { k: 'pass', to: i, how: 'plain' }, who: i, why: 'Safe pass: COMBO +1.' };
  if (s.holder === PG && nearestDef(s, s.off[i]) >= OPEN_R && openness(s, i, false) !== 'covered') return { label: `${SP}NO-LOOK ${N(i)}`, note: 'OPEN', cls: 'star', ok: true, act: { k: 'pass', to: i, how: 'noLook' }, who: i, why: '#3 VISION: a no-look pass through the traffic.' };
  if (i === PF) return { label: `${SP}JUKE ${N(i)}`, note: 'GETS FREE', cls: 'star', ok: true, act: { k: 'pass', to: i, how: 'juke' }, who: i, why: '#21 JUKE: he fakes his man and comes to the ball.' };
  // Covered: no pass to him (it would only be stolen).
  return null;
}
function items(): Item[] {
  const s = sim;
  const out: Item[] = [];
  const h = s.holder;
  const back: Item = { label: '&#9664; BACK', ok: true, back: true };
  if (sub === 'root') {
    if (openness(s, h) === 'dunk') out.push({ label: 'DUNK!', cls: 'gold', ok: true, act: { k: 'dunk' }, why: 'Nobody between him and the rim.' });
    const passes = [0, 1, 2, 3, 4].filter((i) => i !== h).map((i) => passItem(s, i)).filter((x): x is Item => !!x);
    const gold = passes.some((p) => p.cls === 'gold');
    const star = passes.some((p) => p.cls === 'star');
    const open = passes.length;
    out.push({ label: 'PASS', note: gold ? 'ALLEY-OOP!' : open ? `${star ? SP : ''}${open} OPEN` : 'NOBODY OPEN', cls: gold ? 'gold' : star ? 'star' : open ? 'green' : '', ok: open > 0, open: 'pass' });
    const canDrive = !inDunk(s.off[h]);
    out.push({ label: 'DRIVE', note: canDrive ? `${h !== C ? SP : ''}${Math.round(driveChance(s) * 100)}%` : 'AT THE RIM', cls: canDrive && h !== C ? 'star' : '', ok: canDrive, open: 'drive' });
    out.push({ label: 'SHOOT', note: `${h === SG ? SP : ''}${Math.round(shotChance(s) * 100)}%`, cls: h === SG ? 'star' : '', ok: true, open: 'shoot' });
    out.push({ label: 'HOLD', note: 'LET IT DEVELOP', ok: true, open: 'hold' });
  } else if (sub === 'pass') {
    for (const i of [0, 1, 2, 3, 4]) { const it = i !== h ? passItem(s, i) : null; if (it) out.push(it); }
    out.push(back);
  } else if (sub === 'drive') {
    out.push({ label: 'DRIVE', note: `${Math.round(driveChance(s) * 100)}%`, ok: true, act: { k: 'drive', how: 'plain' }, why: 'Beat your man. A helper may leave his own man open.' });
    if (h !== C) out.push({ label: `${SP}PICK &amp; ROLL ${N(C)}`, note: '100%', cls: 'star', ok: true, act: { k: 'drive', how: 'pnr' }, why: '#55 SCREEN: he blocks your man, you get by, he rolls to the rim.' });
    out.push(back);
  } else if (sub === 'shoot') {
    const p = s.off[h];
    const kind = inDunk(p) ? 'LAYUP' : isThree(p) ? 'SHOOT 3' : 'SHOOT 2';
    out.push({ label: kind, note: `${Math.round(shotChance(s) * 100)}%`, ok: true, act: { k: 'shoot', stepBack: false }, why: `${Math.round(shotChance(s) * 100)}% for ${isThree(p) ? 3 : 2}. More room, better odds.` });
    if (h === SG && !inDunk(p)) out.push({ label: `${SP}STEP-BACK 3`, note: `${Math.round(shotChance(s, true) * 100)}%`, cls: 'star', ok: true, act: { k: 'shoot', stepBack: true }, why: '#11 SHOOTER: a step back behind the line, always a three.' });
    out.push(back);
  } else {
    out.push({ label: 'DRIBBLE', note: 'WAIT', ok: true, act: { k: 'hold', how: 'motion' }, why: 'Keep the ball one beat. The team keeps its own motion.' });
    out.push({ label: 'FAKE DRIVE', note: 'MAKES ROOM', ok: true, act: { k: 'hold', how: 'fake' }, why: 'Show the drive: his man backs off (room to shoot next turn) and the bigs start to clear the paint.' });
    const ft = fakeTarget(s);
    if (ft !== null) out.push({ label: `FAKE PASS ${N(ft)}`, note: 'BACKDOOR', ok: true, who: ft, act: { k: 'hold', how: 'fakePass', to: ft }, why: `Show the pass to ${N(ft)}: his man jumps the lane and ${N(ft)} cuts behind him.` });
    out.push(back);
  }
  return out;
}
let shown: Item[] = [];
let ghost: Sim | null = null;
let focus: number | null = null;
let courtHover: number | null = null;
/** The look-ahead for a play (the court after its beat), or none for a finish. */
function preview(a: Act | null) {
  if (!a || a.k === 'shoot' || a.k === 'dunk' || a.k === 'oop' || (a.k === 'pass' && a.how === 'plain' && openness(sim, a.to) === 'covered')) { ghost = null; return; }
  const g = clone(sim);
  applyAct(g, a);
  runBeat(g);
  ghost = g;
}
function lineFor(it: Item | undefined): string {
  if (!it) return '';
  const team = ghost && it.act ? `<b>TEAM:</b> ${ghost.notes.join(' &middot; ')}` : '';
  if (it.open && it.open !== 'root') return `${VERB_LINE[it.open]}${team ? `<br>${team}` : ''}`;
  return [it.why ?? '', team].filter(Boolean).join('<br>');
}
/** Move the cursor: only classes, the help line and the ghosts change (the menu never moves). */
function setCur(k: number) {
  cur = Math.max(0, Math.min(shown.length - 1, k));
  const el = $('menu');
  el.querySelectorAll<HTMLElement>('.jr-i').forEach((b, j) => b.classList.toggle('cur', j === cur));
  const it = shown[cur];
  focus = it?.who ?? null;
  if (courtHover === null) preview(it?.act ?? (it?.open ? { k: 'hold', how: 'motion' } : null));
  el.querySelector('.jr-line')!.innerHTML = lineFor(it);
}
function renderMenu() {
  const el = $('menu');
  if (!live || busy) { el.hidden = true; ghost = null; focus = null; courtHover = null; return; }
  shown = items();
  if (cur >= shown.length) cur = shown.length - 1;
  const title = sub === 'root' ? `${N(sim.holder)} ${POS[sim.holder]} &middot; TURN ${TURNS - turns + 1}/${TURNS}` : sub.toUpperCase();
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
async function play(a: Act) {
  busy = true;
  renderMenu();
  const s = sim;
  if (a.k === 'shoot') { await shoot(a.stepBack); return; }
  if (a.k === 'dunk') { await slam(s.holder, false); return; }
  if (a.k === 'oop') { combo += 1; await slam(a.to, true); return; }
  if (a.k === 'pass' && a.how === 'plain' && openness(s, a.to) === 'covered') { await stolenPass(a.to); return; }
  if (a.k === 'drive' && a.how === 'plain') { a = { ...a, ok: rnd(s) < driveChance(s) }; }
  if (a.k === 'drive') pxsfx.squeak();
  if (a.k === 'pass' && a.how !== 'plain') say(a.how === 'noLook' ? 'NO-LOOK!' : a.how === 'juke' ? 'JUKE!' : 'LEAD LOB!');
  if (a.k === 'drive' && a.how === 'pnr') { say('PICK & ROLL'); sfx.clash(); }
  if (a.k === 'hold' && a.how === 'fake') { say('FAKE!'); face(OFF[s.holder], true); gesture(OFF[s.holder], 'Crossover', 70); }
  if (a.k === 'hold' && a.how === 'fakePass' && a.to !== undefined) { say('PASS FAKE!'); const e = OFF[s.holder]; face(e, OFF[a.to].x > e.x); gesture(e, 'Jab', 70); }
  const from = s.holder;
  applyAct(s, a);
  if (a.k === 'pass' && a.how !== 'lead') {
    combo += 1;
    const to = OFF[a.to], fr = OFF[from];
    face(fr, to.x > fr.x);
    gesture(fr, 'Jab', 60);
    const dur = Math.max(0.25, Math.hypot(to.x - fr.x, to.z - fr.z) / 18) + (a.how === 'juke' ? 0.25 : 0);
    const tgt = a.how === 'juke' ? { x: WX(s.mv[a.to].to?.x ?? s.off[a.to].x), z: s.mv[a.to].to?.z ?? s.off[a.to].z } : { x: to.x, z: to.z };
    throwBall(fr, tgt.x, tgt.z, 1.3, 0.2, dur, () => { give(a.to); if (combo >= 2) { say(`x${combo}`); sfx.coin(); } });
  }
  if (a.k === 'pass' && a.how === 'lead') {
    // The lob leaves now and lands at the end of the beat.
    combo += 1;
    const fr = OFF[from];
    const g = clone(sim); runBeat(g);
    const land = g.off[a.to];
    face(fr, WX(land.x) > fr.x);
    gesture(fr, 'Free_Throw', 60);
    throwBall(fr, WX(land.x), land.z, 2.6, 1.8, BEAT * 0.95, () => { ball.flight = null; ball.free = false; });
  }
  await beat();
  if (a.k === 'pass' && a.how === 'lead') { await slam(a.to, false, true); return; }
  if (a.k === 'pass' && !OFF[a.to].ball) give(a.to);
  if (s.drive) {
    say(s.drive.ok ? (s.help ? 'HELP COMES!' : 'BLOW BY!') : 'STOPPED!');
    if (!s.drive.ok) sfx.bad();
    s.drive = null;
  }
  if (s.trap) {
    s.trap.turns -= 1;
    if (s.trap.turns <= 0) {
      if (dist(s.def[s.trap.d], s.off[s.holder]) < 1.6) { const d = s.trap.d; s.trap = null; await stolen(d); return; }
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
  if (!s.trap && turns < TURNS && rnd(s) < 0.28) {
    const cands = [0, 1, 2, 3, 4].filter((d) => d !== s.holder && s.frozen[d] <= s.t && dist(s.def[d], s.off[s.holder]) < 7);
    if (cands.length) { s.trap = { d: cands[Math.floor(rnd(s) * cands.length)], turns: 2 }; sfx.whistle(); say('TRAP!'); }
  }
  pickMotion(s);
}
async function stolenPass(to: number) {
  const s = sim;
  const d = [0, 1, 2, 3, 4].reduce((b, k) => (dist(s.def[k], s.off[to]) < dist(s.def[b], s.off[to]) ? k : b), 0);
  const fr = OFF[s.holder];
  face(fr, DEF[d].x > fr.x);
  anim(fr, 'Jab', 60);
  await new Promise<void>((res) => throwBall(fr, DEF[d].x, DEF[d].z, 1.3, 0.25, 0.3, res));
  await stolen(d);
}
async function stolen(d: number) {
  give(d, true);
  anim(DEF[d], 'Steal', 70);
  end('STOLEN!', true);
}
async function shoot(stepBack: boolean) {
  const s = sim;
  const e = OFF[s.holder];
  const h = s.off[s.holder];
  const three = isThree(h) || stepBack;
  const made = rnd(s) < shotChance(s, stepBack);
  if (stepBack) { say('STEP-BACK!'); move(e, e.x - 0.8, e.z, 0.2); await wait(0.25); }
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
/** A dunk: the holder's own, an alley-oop thrown now, or a lead lob already in the air (caught). */
async function slam(i: number, oop: boolean, caught = false) {
  const e = OFF[i];
  if (oop) {
    const from = OFF[sim.holder];
    face(from, e.x > from.x);
    anim(from, 'Free_Throw', 60);
    const dur = Math.max(0.3, Math.hypot(e.x - from.x, e.z - from.z) / 12);
    await new Promise<void>((res) => throwBall(from, e.x, e.z, 2.6, 1.6, dur, () => { give(i); res(); }));
  }
  if (caught) give(i);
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

// The court: hovering a teammate previews the pass to him, a click plays it.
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
canvas.addEventListener('pointerdown', (e) => {
  unlockAudio();
  if (!live || busy) return;
  const i = nearest(e);
  if (i === null) return;
  if (i === sim.holder) { if (openness(sim, i) === 'dunk') play({ k: 'dunk' }); return; }
  const it = passItem(sim, i);
  if (it?.act) play(it.act);
});
canvas.addEventListener('pointermove', (e) => {
  if (!live || busy) return;
  const i = nearest(e);
  // Only teammates you can pass to react (a covered man is not an option).
  const h = i !== null && i !== sim.holder && passItem(sim, i) ? i : null;
  canvas.style.cursor = h !== null ? 'pointer' : '';
  if (h === courtHover) return;
  courtHover = h;
  if (h === null) { setCur(cur); return; }
  focus = h;
  const it = passItem(sim, h)!;
  preview(it.act ?? null);
  $('menu').querySelector('.jr-line')!.innerHTML = `<b>${it.label}</b> ${it.note ?? ''}<br>${lineFor(it)}`;
});
canvas.addEventListener('pointerleave', () => { if (courtHover !== null) { courtHover = null; if (live && !busy) setCur(cur); } });

// ---------------------------------------------------------------- drawing: now (solid) and after the play (dashed ghosts)
const INK = '#1b1029';
const C_TEAM = '#f72585', C_OPEN = '#3ddc97', C_DUNK = '#ffd166', C_BALL = '#ff9f1c', C_BAD = '#ff5c7a', C_DEF = '#7ee0ff';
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
/** One clean arrow from now to after the play (outlined, with a head). */
function arrow(g: CanvasRenderingContext2D, a: P, b: P, color: string) {
  const A = proj(WX(a.x), a.z), B = proj(WX(b.x), b.z);
  const len = Math.hypot(B.x - A.x, B.y - A.y);
  if (len < 8) return;
  const ux = (B.x - A.x) / len, uy = (B.y - A.y) / len;
  g.save();
  g.lineCap = 'round';
  for (const [c, w] of [[INK, 4], [color, 2]] as const) {
    g.strokeStyle = c; g.lineWidth = w;
    g.beginPath(); g.moveTo(A.x + ux * 5, A.y + uy * 5); g.lineTo(B.x - ux * 5, B.y - uy * 5); g.stroke();
  }
  for (const [c, o] of [[INK, 1.5], [color, 0]] as const) {
    g.fillStyle = c;
    g.beginPath();
    g.moveTo(B.x + ux * o, B.y + uy * o);
    g.lineTo(B.x - ux * (7 + o) - uy * (4 + o), B.y - uy * (7 + o) + ux * (4 + o));
    g.lineTo(B.x - ux * (7 + o) + uy * (4 + o), B.y - uy * (7 + o) - ux * (4 + o));
    g.closePath(); g.fill();
  }
  g.restore();
}
/** The ball's path for a pass in the preview (a dotted arc). */
function ballArc(g: CanvasRenderingContext2D, a: P, b: P, lob: boolean) {
  for (let i = 1; i < 12; i++) {
    const t = i / 12;
    const q = proj(WX(a.x + (b.x - a.x) * t), a.z + (b.z - a.z) * t, 1.2 + Math.sin(Math.PI * t) * (lob ? 2.2 : 0.4));
    px(g, q.x - 1, q.y - 1, INK, 3, 3);
    px(g, q.x, q.y, C_BALL, 1, 1);
  }
}
const GLYPH: Record<string, string> = {
  D: '110101101101110', U: '101101101101111', N: '110101101101101', K: '101101110101101', T: '111010010010010', R: '110101110101101', A: '010101111101101', P: '110101110100100',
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
/** A number tag: coloured box, dark digits. */
function numTag(g: CanvasRenderingContext2D, x: number, y: number, i: number, bg: string) {
  const n = String(NUMS[i]);
  const X = Math.round(x) - n.length * 2 - 2, Y = Math.round(y);
  g.fillStyle = INK; g.fillRect(X - 1, Y - 1, n.length * 4 + 5, 10);
  g.fillStyle = bg; g.fillRect(X, Y, n.length * 4 + 3, 8);
  digits(g, n, X + 2, Y + 2 - 1 + 1, bg === C_TEAM ? '#fff7ea' : INK);
}
const colorOf = (o: string) => (o === 'dunk' ? C_DUNK : o === 'open' ? C_OPEN : null);
view.underlay = (g) => {
  if (!live || !sim) return;
  const s = sim;
  const thinking = !busy;
  s.off.forEach((p, i) => {
    if (i === s.holder) { ring(g, p, C_BALL, 0.55); if (s.trap) ring(g, p, C_BAD, 0.9, true); }
    if (!thinking) return;
    const c = colorOf(openness(s, i));
    if (c) { disk(g, p, c, i === s.holder ? 0.95 : 0.75); ring(g, p, c, i === s.holder ? 0.95 : 0.75); }
    else if (focus === i && i !== s.holder) ring(g, p, C_BAD, 0.7, true);
  });
  s.def.forEach((p, d) => { if (s.frozen[d] > s.t) ring(g, p, '#b9a8d8', 0.6, true); });
  if (thinking && ghost) {
    const G = ghost;
    // Only what matters: your men who move (white; the ball handler orange) and the defenders the play fools (blue).
    const key = new Set([G.help?.d, G.deny?.d, G.trap?.d].filter((d): d is number => d !== undefined));
    G.def.forEach((p, d) => { if (key.has(d) && dist(p, s.def[d]) > 0.8) arrow(g, s.def[d], p, C_DEF); });
    G.off.forEach((p, i) => {
      if (dist(p, s.off[i]) > 0.8) arrow(g, s.off[i], p, i === s.holder ? C_BALL : '#fff7ea');
      const c = colorOf(openness(G, i));
      if (c && dist(p, s.off[i]) > 0.8) ring(g, p, c, 0.8, true);
    });
  }
};
view.overlay = (g) => {
  if (!sim) return;
  const s = sim;
  // The pass under the cursor: the ball's path (a lead lob goes to where he will be).
  if (live && !busy && ghost && focus !== null && focus !== s.holder && ghost.holder !== s.holder) ballArc(g, s.off[s.holder], s.off[focus], false);
  if (live && !busy && ghost && focus === SF && ghost.holder === s.holder && ghost.notes[0]?.includes('lob')) ballArc(g, s.off[s.holder], ghost.off[SF], true);
  OFF.forEach((e, i) => {
    const q = proj(e.x, e.z, e.h);
    const o = live && !busy ? openness(s, i) : 'covered';
    if (o === 'dunk') {
      const y = Math.round(q.y) - 56 - (Math.sin(performance.now() / 90) > 0 ? 1 : 0);
      g.fillStyle = C_DUNK; g.fillRect(Math.round(q.x) - 9, y - 2, 19, 9);
      word(g, 'DUNK', Math.round(q.x) - 7, y, INK);
    }
    // Your men carry their number on a team-coloured tag (the defenders have none).
    numTag(g, q.x, q.y - 40, i, o === 'open' ? C_OPEN : o === 'dunk' ? C_DUNK : i === s.holder ? C_BALL : C_TEAM);
  });
  if (live && !busy && ghost) ghost.off.forEach((p, i) => {
    if (dist(p, s.off[i]) < 0.8) return;
    const q = proj(WX(p.x), p.z);
    numTag(g, q.x, q.y + 5, i, colorOf(openness(ghost!, i)) ?? C_TEAM);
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
    t: 0, seed, off: [], def: [], mv: [], trail: [[], [], [], [], []], holder: 0, frozen: [0, 0, 0, 0, 0], sag: [0, 0, 0, 0, 0],
    help: null, trap: null, drive: null, deny: null, motion: { cut: null, reloc: null }, notes: [],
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
  give(0);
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
function best(): number { try { return Number(localStorage.getItem('tactics-best') || 0); } catch { return 0; } }
function saveBest(v: number) { try { localStorage.setItem('tactics-best', String(v)); } catch { /* private mode */ } }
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
(window as unknown as { __tac: unknown }).__tac = {
  get state() {
    return sim ? {
      live, busy, sub, holder: sim.holder, combo, turns, score, poss, trap: sim.trap?.d ?? null,
      open: [0, 1, 2, 3, 4].map((i) => openness(sim, i)), items: live && !busy ? shown.map((x) => `${x.label}|${x.note ?? ''}`) : [], notes: ghost?.notes ?? [],
    } : null;
  },
  choose: (label: string) => { const k = shown.findIndex((x) => x.label.replace(SP, '').startsWith(label)); if (k >= 0) { setCur(k); choose(k); } return k; },
  /** The preview of the option under the cursor and the real court after the beat must match. */
  ghost: () => ghost && ghost.off.concat(ghost.def).map((p) => `${p.x.toFixed(3)},${p.z.toFixed(3)}`).join(' '),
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

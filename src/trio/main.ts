// Turn Ball 3v3 (page /3v3/): the 3x3 pixel edition's look (its renderer, court, HUD and command window), playing the
// turn system of Tactics (/atb/): you decide what the ball handler does; each option is a whole PLAY (his move plus
// how the other two react), told in the info box and drawn on the court before you pick (runs as arrowheads, the
// numbers where they will be, a ring on whoever will be open). Then one BEAT plays: everybody moves at once, on the
// same fixed steps as the look-ahead, so the preview is exactly what happens; only drives and shots roll.
// Gifts (special moves, inside their verb): #3 no-look pass, #11 step-back three and juke, #55 pick and roll and lead lob.
// Court meters as in the pixel edition: x 0..15 across, y 0..11 from the baseline, hoop at (7.5, 1.575).
import '@fontsource/press-start-2p/400.css';
import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/barlow-condensed/800-italic.css';
import '@fontsource/barlow-condensed/900-italic.css';
import '@fontsource/jersey-10/400.css';
import '../pixel/style.css';
import './style.css';
import { LineCurve3, Vector3, type Curve } from 'three';
import { sfx, unlockAudio } from '../audio';
import { RIVALS, USER_TEAM } from '../data';
import { ArcCurve, COURT_H, COURT_W, HOOP, w3 } from '../pixel/court';
import { icon as vic } from '../icons';
import { icon as pic, initIcons } from '../pixel/pxicons';
import { pxsfx } from '../pixel/pxsfx';
import { loadAtlas, mix, releaseIndex, tagLen, type Kit } from '../pixel/sprites';
import { ZONES } from '../rules';
import { PixelWorld, VIEW_W, project, type PixelLook, type ScenePt } from '../pixel/world';

// ---------------------------------------------------------------- tuning
/**
 * By default you only attack: a few balls to score as many points as you can. With ?defense it is a match against the
 * rival: we attack the odd balls, they attack the even ones and we defend.
 */
const VERSUS = new URLSearchParams(location.search).has('defense');
/** Balls in a game. */
const POSSESSIONS = VERSUS ? 12 : 6;
/** Only the court on screen: every choice is made on it (the panel beside it is the defense's, still in ?defense). */
const BARE = !VERSUS;
const TURNS = 8;
const BEAT = 1.0;
const STEP = 1 / 60;
const RUN = 7.6, DEF_SPEED = 5.6;
const OPEN_R = 1.95;
const GUARD = 1.3;
const LANE_R = 0.75;

// ---------------------------------------------------------------- the court and the players
interface P { x: number; y: number }
const H: P = { x: HOOP.x, y: HOOP.y };
const dist = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y);
/** The five spots around the arc of the pixel edition (its zones): corners, wings, top. */
const SPOTS: P[] = [{ x: 0.75, y: 1.3 }, { x: 2.2, y: 6.7 }, { x: 7.5, y: 9.0 }, { x: 12.8, y: 6.7 }, { x: 14.25, y: 1.3 }];
/** Its opening setups (spot of #3, #11, #55): the ball starts at the first one. */
const SETUPS = [[2, 1, 3], [2, 0, 3], [2, 1, 4], [1, 2, 4], [3, 2, 0]];
/** Where cutters finish: both blocks and the middle of the paint, far enough apart that two cutters never overlap on screen. */
const RIMS: P[] = [{ x: 5.9, y: 2.5 }, { x: 9.1, y: 2.5 }, { x: 7.5, y: 3.5 }];
const inDunk = (p: P) => Math.abs(p.x - H.x) <= 2.1 && p.y <= 3.8;
const nearPaint = (p: P) => Math.abs(p.x - H.x) <= 3.2 && p.y <= 6.2;
const isThree = (p: P) => dist(p, H) > 6.3;
const PG = 0, SG = 1, C = 2;
const TEAM = [PG, SG, C];
const NUMS = [3, 11, 55];
const FOE_NUMS = [4, 8, 33];
/** Who has the ball this possession: we attack ('us'), or the rival does and we defend ('them'). */
let side: 'us' | 'them' = 'us';
const flip = () => side === 'them';
/** An attacker's number (the rival's when we defend) and a defender's number (ours when we defend). */
const N = (i: number) => `#${(flip() ? FOE_NUMS : NUMS)[i]}`;
const DN = (d: number) => `#${(flip() ? NUMS : FOE_NUMS)[d]}`;
/** How late each defender reads his man (s). */
const LAG = [0.45, 0.6, 0.7];
/**
 * Room on screen. The camera looks along the court, so court y is screen x (PX_Y scene px per meter) and court x is
 * screen y (PX_X, shorter): sprites are narrow and tall, so two players read apart when their feet are SEP_W scene
 * px apart sideways or SEP_H up and down (an ellipse between both). A man 1.3 m from another across the court is only
 * 14 px above him: one sprite over the other.
 */
const PX_Y = Math.abs(project(0, 1).x - project(0, 0).x);
const PX_X = Math.abs(project(1, 0).y - project(0, 0).y);
const SEP_W = 17, SEP_H = 30;
/** Court y two players need between them to read apart, given how far apart they are across the court (0 = enough). */
function sideRoom(a: P, b: P): number {
  const v = ((b.x - a.x) * PX_X) / SEP_H;
  return Math.abs(v) >= 1 ? 0 : (Math.sqrt(1 - v * v) * SEP_W) / PX_Y;
}

// ---------------------------------------------------------------- the simulation (pure data: it can be cloned to look ahead)
interface Mover { to: P | null; then: P | null; pause: number; speed: number; spot: number; block: number }
interface Sim {
  t: number;
  seed: number;
  off: P[];
  def: P[];
  mv: Mover[];
  trail: { t: number; x: number; y: number }[][];
  holder: number;
  frozen: number[];
  sag: number[];
  help: { d: number; until: number } | null;
  trap: { d: number; turns: number } | null;
  /** A drive in this beat: did it get there, and does it attack the rim (his man trails) or go across (he follows)? */
  drive: { ok: boolean; hard: boolean } | null;
  deny: { d: number; until: number } | null;
  /** Our read (the ball handler's man): up on him, a step back, or in the lane to one man, until the end of the beat. */
  stance: { d: number; k: 'press' | 'space' | 'lane'; to: number; until: number } | null;
  /** The rival's defense: the man who will trap the ball next turn (announced a turn ahead). */
  trapNext: number | null;
  /** Our defense: their ball handler was stopped and picked up his dribble (no drive next turn). */
  dead: boolean;
  motion: { cut: number | null; reloc: number | null };
  notes: string[];
}
function rnd(s: Sim) { s.seed = (Math.imul(s.seed, 1664525) + 1013904223) >>> 0; return s.seed / 4294967296; }
const clone = (s: Sim): Sim => structuredClone(s);
const nearestDef = (s: Sim, p: P) => Math.min(...s.def.map((d) => dist(d, p)));

/** A defensive order still running (it ends with the beat it was given in). */
const on = (until: number, s: Sim) => until > s.t + 0.01;
function openness(s: Sim, i: number, lanes = true): 'open' | 'dunk' | 'covered' {
  const a = s.off[i];
  // A man whose defender traps the ball is left alone.
  const near = Math.min(...s.def.filter((_, d) => !(s.trap && s.trap.d === d && d === i)).map((d) => dist(d, a)));
  if (i === s.holder) return near > OPEN_R && inDunk(a) ? 'dunk' : 'covered';
  if (near < OPEN_R) return 'covered';
  if (s.deny && s.deny.d === i && on(s.deny.until, s)) return 'covered';
  if (lanes && laneBlocked(s, i)) return 'covered';
  return inDunk(a) ? 'dunk' : 'open';
}
function laneBlocked(s: Sim, i: number): boolean {
  const a = s.off[i], h = s.off[s.holder];
  const L = dist(a, h) || 1;
  for (const q of s.def) {
    const t = ((q.x - h.x) * (a.x - h.x) + (q.y - h.y) * (a.y - h.y)) / L;
    if (t < 1.0 || t > L - 1.0) continue;
    const px = h.x + ((a.x - h.x) * t) / L, py = h.y + ((a.y - h.y) * t) / L;
    if (Math.hypot(q.x - px, q.y - py) < LANE_R) return true;
  }
  return false;
}
const room = (s: Sim) => nearestDef(s, s.off[s.holder]);
/** Where a drive goes without a spot of its own (the pick and roll): in front of the rim, on the side he comes from. */
const rimGoal = (p: P): P => ({ x: H.x + Math.max(-1, Math.min(1, (p.x - H.x) * 0.3)), y: 3.0 });
/** A drive that attacks the rim (inside the arc and closer to it, not across or away): his man has to stop it. */
const attacks = (from: P, to: P) => !isThree(to) && dist(from, H) - dist(to, H) > 0.5;
/**
 * Chance a drive gets where it is going. Toward the rim: the room he has, minus every defender near the way and a
 * trap. Across or away from the rim his man just goes with him: only a body in the way or a trap stops it.
 */
function driveChance(s: Sim, to: P = rimGoal(s.off[s.holder])): number {
  if (s.frozen[s.holder] > s.t) return 1;
  const h = s.off[s.holder], me = s.def[s.holder];
  const mid = { x: (h.x + to.x) / 2, y: (h.y + to.y) / 2 };
  // Other defenders on the way or waiting where he is going.
  const helpers = s.def.filter((d, k) => k !== s.holder && (dist(d, mid) < 2.2 || dist(d, to) < 1.6)).length;
  // His own man: straight in the way (1), beside (0) or behind him (-1).
  const len = Math.max(0.01, dist(h, to)), md = Math.max(0.01, dist(h, me));
  const front = ((me.x - h.x) * (to.x - h.x) + (me.y - h.y) * (to.y - h.y)) / (len * md);
  if (!attacks(h, to)) return Math.max(0.3, Math.min(0.95, 0.92 - helpers * 0.2 - (s.trap ? 0.25 : 0) - Math.max(0, front) * 0.1));
  // Toward the rim: the room he has, minus his man in the way, the help, a trap and a long way to go.
  return Math.max(0.15, Math.min(0.9, 0.62 + (room(s) - GUARD) * 0.35 - front * 0.15 - helpers * 0.2 - (s.trap ? 0.15 : 0) - Math.max(0, len - 4) * 0.04));
}
/** Our read on the ball handler this beat, if any. */
const stanceOn = (s: Sim) => (s.stance && s.stance.d === s.holder && on(s.stance.until, s) ? s.stance.k : null);
function shotChance(s: Sim, stepBack = false): number {
  const h = s.off[s.holder];
  const base = inDunk(h) ? 0.55 : isThree(h) || stepBack ? 0.28 : 0.38;
  const st = stanceOn(s);
  // Up on him: a tough shot. A step back, or a hand in a passing lane: he has room.
  const D = (st === 'press' ? -0.15 : st ? 0.15 : 0) - (s.trap ? 0.12 : 0);
  return Math.max(0.08, Math.min(0.85, base + (room(s) - GUARD) * 0.12 + (stepBack ? 0.2 : 0) + D));
}
/** Every place a teammate of `i` stands at or is running to (where he is, his next stop and the one after). */
function claims(s: Sim, except: number): P[] {
  const out: P[] = [];
  s.off.forEach((p, j) => {
    if (j === except) return;
    out.push(p);
    const m = s.mv[j];
    if (m.to) out.push(m.to);
    if (m.then) out.push(m.then);
  });
  return out;
}
/** The point among `pts` farthest from every claim (random among the ones nobody is near). */
function roomiest(s: Sim, pts: P[], except: number, near: number): number {
  const cl = claims(s, except);
  const room = pts.map((p) => Math.min(99, ...cl.map((c) => dist(c, p))));
  const free = pts.map((_, k) => k).filter((k) => room[k] > near);
  if (free.length) return free[Math.floor(rnd(s) * free.length)];
  return room.indexOf(Math.max(...room));
}
/** A spot on the arc nobody stands at or is running to (`except`: the man who is choosing, -1 = he must leave his own). */
function freeSpot(s: Sim, except: number): number {
  return roomiest(s, SPOTS, except < 0 ? -1 : except, 2.5);
}
function cutToRim(s: Sim, i: number, speed = RUN) {
  const m = s.mv[i];
  const r = RIMS[roomiest(s, RIMS, i, 1.8)];
  m.spot = freeSpot(s, i);
  m.to = r; m.then = SPOTS[m.spot]; m.pause = 0; m.speed = speed; m.block = 0;
}
function goTo(s: Sim, i: number, spot: number) {
  const m = s.mv[i];
  m.spot = spot; m.to = SPOTS[spot]; m.then = null; m.pause = 0; m.speed = RUN; m.block = 0;
}
function stepP(p: P, to: P, speed: number, dt: number): boolean {
  const dx = to.x - p.x, dy = to.y - p.y, d = Math.hypot(dx, dy);
  if (d < 0.08) return false;
  const k = Math.min(1, (speed * dt) / d);
  p.x += dx * k; p.y += dy * k;
  return true;
}
/** At his stop: on to the next one after a short pause, or done. */
function arrive(m: Mover) {
  if (m.then) { m.to = m.then; m.then = null; m.pause = 0.6; m.speed = RUN; } else m.to = null;
  m.block = 0;
}
/**
 * How readily player k (0-2 attackers, 3-5 defenders) gives way to player o when they crowd each other: the ball
 * handler and the attackers' plays come first (the preview shows them), defenders make room; a runner goes around a
 * teammate who is standing still. A stopped drive is the one exception: the driver stops at the wall.
 */
function yields(s: Sim, k: number, o: number): number {
  const wall = !!s.drive && !s.drive.ok;
  if (k < 3) {
    if (wall && k === s.holder && o === 3 + k) return 1;
    if (k === s.holder || o >= 3) return 0;
    if (o === s.holder) return 1;
    return s.mv[k].to || !s.mv[o].to ? 1 : 0;
  }
  return wall && k === 3 + s.holder && o === s.holder ? 0 : 1;
}
const clampY = (y: number) => Math.max(0.3, Math.min(10.7, y));
const clampX = (x: number) => Math.max(0.3, Math.min(14.7, x));
/**
 * Nobody stands on anybody: every pair that would overlap on screen is pushed apart sideways on screen (court y),
 * where a step makes the most room, by the share each one gives way. Part of the simulation, so the look-ahead and
 * the play agree.
 */
function separate(s: Sim, rounds = 3) {
  const all = [...s.off, ...s.def];
  for (let r = 0; r < rounds; r++) for (let a = 0; a < 6; a++) for (let b = a + 1; b < 6; b++) {
    const A = all[a], B = all[b];
    const dy = B.y - A.y, gap = sideRoom(A, B) - Math.abs(dy);
    if (gap <= 0) continue;
    let wa = yields(s, a, b), wb = yields(s, b, a);
    if (wa + wb === 0) wa = wb = 1;
    // Exactly in line: the one who gives way steps toward the middle of the court.
    const mover = wb >= wa ? B : A;
    const sg = dy !== 0 ? Math.sign(dy) : (mover.y < 5.5) === (mover === B) ? 1 : -1;
    const ka = wa / (wa + wb), kb = wb / (wa + wb);
    // Whatever the court's edge keeps one of them from taking, the other takes (if he can move at all).
    const ay = A.y - sg * gap * ka, by = B.y + sg * gap * kb;
    A.y = clampY(ay); B.y = clampY(by);
    if (kb > 0 && A.y !== ay) B.y = clampY(B.y + Math.abs(A.y - ay) * sg);
    if (ka > 0 && B.y !== by) A.y = clampY(A.y - Math.abs(B.y - by) * sg);
  }
  // Squeezed sideways between two men who do not give way (a defender between the ball handler and a cutter): he
  // slides out in front or behind instead, a little every step (no jumps).
  for (let a = 0; a < 6; a++) for (let b = a + 1; b < 6; b++) {
    const A = all[a], B = all[b];
    if (Math.abs(B.y - A.y) >= sideRoom(A, B) - 0.05) continue;
    let wa = yields(s, a, b), wb = yields(s, b, a);
    if (wa + wb === 0) wa = wb = 1;
    const u = ((B.y - A.y) * PX_Y) / SEP_W;
    const need = (Math.sqrt(Math.max(0, 1 - u * u)) * SEP_H) / PX_X - Math.abs(B.x - A.x);
    const step = Math.min(need, 0.12);
    const mover = wb >= wa ? B : A;
    const sg = B.x !== A.x ? Math.sign(B.x - A.x) : (mover.x < H.x) === (mover === B) ? 1 : -1;
    A.x = clampX(A.x - (sg * step * wa) / (wa + wb));
    B.x = clampX(B.x + (sg * step * wb) / (wa + wb));
  }
}
function tick(s: Sim, dt: number) {
  s.t += dt;
  const aim = s.mv.map((m) => m.to);
  const gap0 = s.off.map((p, i) => (s.mv[i].to && s.mv[i].pause <= 0 ? dist(p, s.mv[i].to!) : -1));
  s.off.forEach((p, i) => {
    const tr = s.trail[i];
    tr.push({ t: s.t, x: p.x, y: p.y });
    while (tr.length && tr[0].t < s.t - 1.5) tr.shift();
    const m = s.mv[i];
    if (m.pause > 0) { m.pause -= dt; return; }
    if (!m.to) return;
    if (!stepP(p, m.to, m.speed, dt)) arrive(m);
  });
  s.def.forEach((p, d) => {
    if (s.frozen[d] > s.t) return;
    const h = s.off[s.holder];
    if (s.trap && s.trap.d === d) { stepP(p, { x: h.x + (h.x < H.x ? -0.5 : 0.5), y: h.y + 0.5 }, DEF_SPEED + 0.8, dt); return; }
    if (s.help && s.help.d === d && s.help.until > s.t) { stepP(p, { x: H.x, y: H.y + 1.2 }, DEF_SPEED + 1, dt); return; }
    if (s.deny && s.deny.d === d && s.deny.until > s.t) { const a = s.off[d]; stepP(p, { x: a.x + (h.x - a.x) * 0.45, y: a.y + (h.y - a.y) * 0.45 }, DEF_SPEED + 1.5, dt); return; }
    // Our read: in the lane, a third of the way from his man to the man he reads the pass to.
    const st = s.stance && s.stance.d === d && s.stance.until > s.t ? s.stance : null;
    if (st?.k === 'lane' && st.to >= 0) { const a = s.off[st.to], b = s.off[d]; stepP(p, { x: b.x + (a.x - b.x) * 0.35, y: b.y + (a.y - b.y) * 0.35 }, DEF_SPEED + 1.5, dt); return; }
    const onBall = d === s.holder && !s.drive?.hard;
    const late = onBall ? 0.1 : LAG[d];
    const old = s.trail[d].find((q) => q.t >= s.t - late) ?? s.trail[d][0] ?? { x: s.off[d].x, y: s.off[d].y };
    const dx = H.x - old.x, dy = H.y - old.y, l = Math.hypot(dx, dy) || 1;
    // Up on him: right on him. A step back: between him and the rim, with room.
    const gap = st?.k === 'press' ? Math.min(0.6, l * 0.5) : s.sag[d] > s.t ? Math.min(2.4, l * 0.6) : Math.min(GUARD, l * 0.5);
    stepP(p, { x: old.x + (dx / l) * gap, y: old.y + (dy / l) * gap }, onBall ? DEF_SPEED + 2 : DEF_SPEED, dt);
  });
  separate(s);
  // A runner who cannot get on (someone stands where he is going) stops short instead of pushing in for ever.
  s.mv.forEach((m, i) => {
    if (!m.to || m.to !== aim[i] || gap0[i] < 0) return;
    const gain = gap0[i] - dist(s.off[i], m.to);
    m.block = gain < m.speed * dt * 0.3 ? m.block + dt : 0;
    if (m.block > 0.2) arrive(m);
  });
}
function runBeat(s: Sim) { for (let k = 0; k < Math.round(BEAT / STEP); k++) tick(s, STEP); }

// ---------------------------------------------------------------- the team's reactions
function pickMotion(s: Sim) {
  const idle = TEAM.filter((i) => i !== s.holder && !s.mv[i].to && !nearPaint(s.off[i]));
  const paintBusy = TEAM.some((i) => i !== s.holder && (nearPaint(s.off[i]) || isRim(s.mv[i].to)));
  const cut = idle.length && !paintBusy && rnd(s) < 0.7 ? idle[Math.floor(rnd(s) * idle.length)] : null;
  const rest = idle.filter((i) => i !== cut);
  const reloc = rest.length && rnd(s) < 0.5 ? rest[Math.floor(rnd(s) * rest.length)] : null;
  s.motion = { cut, reloc };
}
const isRim = (p: P | null) => !!p && RIMS.some((r) => r.x === p.x && r.y === p.y);
function motion(s: Sim, skip: number[], noCut = false) {
  const { cut, reloc } = s.motion;
  for (const i of TEAM) if (i !== s.holder && !skip.includes(i) && s.mv[i].to) s.notes.push(`${N(i)} ${isRim(s.mv[i].to) ? 'keeps cutting' : 'heads back out'}`);
  if (!noCut && cut !== null && cut !== s.holder && !skip.includes(cut) && !s.mv[cut].to) { cutToRim(s, cut); s.notes.push(`${N(cut)} cuts`); }
  if (reloc !== null && reloc !== s.holder && !skip.includes(reloc) && !s.mv[reloc].to) { goTo(s, reloc, freeSpot(s, -1)); s.notes.push(`${N(reloc)} to a new spot`); }
}
/** The others clear out: from the paint, or (a drive) from where the ball is going. */
function spacing(s: Sim, skip: number[], half = false, goal?: P): number[] {
  const moved: number[] = [];
  for (const i of TEAM) {
    if (i === s.holder || skip.includes(i)) continue;
    const p = s.off[i];
    if (goal ? !(dist(p, goal) < 2.6 || (nearPaint(goal) && nearPaint(p))) : !nearPaint(p)) continue;
    goTo(s, i, freeSpot(s, i));
    const m = s.mv[i];
    if (half && m.to) m.to = { x: (s.off[i].x + m.to.x) / 2, y: (s.off[i].y + m.to.y) / 2 };
    s.notes.push(`${N(i)} ${half ? 'starts to space out' : 'spaces out'}`);
    moved.push(i);
  }
  return moved;
}
function fakeTarget(s: Sim): number | null {
  const h = s.off[s.holder];
  const c = TEAM.filter((i) => i !== s.holder && !s.mv[i].to && !nearPaint(s.off[i])).sort((a, b) => dist(s.off[a], h) - dist(s.off[b], h));
  return c[0] ?? null;
}

// ---------------------------------------------------------------- the plays
type Act =
  | { k: 'pass'; to: number; how: 'plain' | 'noLook' | 'juke' | 'lead' }
  | { k: 'oop'; to: number }
  | { k: 'drive'; how: 'plain' | 'pnr'; ok?: boolean; to?: P; hard?: boolean }
  | { k: 'shoot'; stepBack: boolean }
  | { k: 'dunk' }
  | { k: 'hold'; how: 'motion' | 'fake' | 'fakePass'; to?: number };
function applyAct(s: Sim, a: Act) {
  s.notes = [];
  const h = s.holder;
  if (a.k === 'pass') {
    const m = s.mv[a.to];
    if (s.trap) s.trap = null;
    if (a.how === 'lead') {
      cutToRim(s, a.to, RUN + 1);
      s.notes.push(`${N(a.to)} cuts, the lob meets him`);
      motion(s, [a.to], true);
      return;
    }
    m.to = null; m.then = null; m.pause = 0.2;
    if (a.how === 'juke') {
      s.frozen[a.to] = s.t + 0.8;
      const p = s.off[a.to], q = s.off[h], l = dist(p, q) || 1;
      m.to = { x: p.x + ((q.x - p.x) / l) * 1.5, y: p.y + ((q.y - p.y) / l) * 1.5 }; m.pause = 0; m.speed = RUN; m.block = 0;
      s.notes.push(`${N(a.to)} jukes free`);
    }
    s.holder = a.to;
    const go = !inDunk(s.off[h]);
    if (go) { cutToRim(s, h); s.notes.push(`${N(h)} give & go`); }
    motion(s, [h, a.to], go);
  } else if (a.k === 'drive') {
    const p = s.off[h];
    const m = s.mv[h];
    const ok = a.how === 'pnr' ? true : a.ok ?? true;
    const goal = a.to ?? rimGoal(p);
    // `hard`: our defense's duel already decided he beat his man (the help comes).
    const hard = a.how === 'pnr' || !!a.hard || attacks(p, goal);
    // Stopped: he only gets a third of the way.
    m.to = ok ? { ...goal } : { x: p.x + (goal.x - p.x) * 0.3, y: p.y + (goal.y - p.y) * 0.3 };
    m.then = null; m.speed = RUN + 0.8; m.pause = 0; m.block = 0;
    s.drive = { ok, hard };
    const skip: number[] = [];
    if (a.how === 'pnr') {
      const d = s.def[h];
      const c = s.mv[C];
      // He rolls to the side of the rim away from the drive, so the two never meet.
      const goal = m.to;
      const roll = RIMS.reduce((b, r) => (dist(r, goal) > dist(b, goal) ? r : b));
      c.to = { x: d.x + (d.x < H.x ? 0.6 : -0.6), y: clampY(d.y - 0.4) }; c.then = roll; c.speed = RUN + 3; c.pause = 0; c.block = 0; c.spot = freeSpot(s, C);
      s.frozen[h] = s.t + 1.6;
      if (s.trap) s.frozen[s.trap.d] = s.t + 1.6;
      s.notes.push(`${N(C)} screens & rolls`);
      skip.push(C);
    }
    if (ok && hard) {
      s.frozen[h] = Math.max(s.frozen[h], s.t + 0.9);
      const cands = TEAM.filter((d) => d !== h && !skip.includes(d) && s.frozen[d] <= s.t);
      const hd = cands.sort((x, y) => dist(s.def[x], H) - dist(s.def[y], H))[0];
      if (hd !== undefined) { s.help = { d: hd, until: s.t + 2.2 }; s.notes.push(`help leaves ${N(hd)} open`); }
      s.trap = null;
    }
    spacing(s, skip, false, m.to);
  } else if (a.k === 'hold') {
    if (a.how === 'fake') {
      s.sag[h] = s.t + BEAT;
      s.notes.push('his man backs off');
      motion(s, spacing(s, [], true), true);
      return;
    }
    if (a.how === 'fakePass' && a.to !== undefined) {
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
/**
 * Our defense: only the man on the ball decides, and he reads the ball handler. Up on him (contest the shot), a step
 * back in his way (cut off the drive), or a hand in the lane to one man (jump the pass). It lasts the beat.
 */
type Read = 'contest' | 'cut' | 'jump';
function applyRead(s: Sim, r: Read, to = -1) {
  const until = s.t + BEAT, h = s.holder;
  s.stance = { d: h, k: r === 'contest' ? 'press' : r === 'cut' ? 'space' : 'lane', to, until };
  if (r === 'cut') s.sag[h] = until;
}
/** A pass out of a trap: two men on the passer, one of them can get a hand on it. */
const TRAP_PASS = 0.8;
function leadLobOk(s: Sim): boolean {
  if (combo < 1 || s.holder === C || inDunk(s.off[C])) return false;
  const g = clone(s);
  applyAct(g, { k: 'pass', to: C, how: 'lead' });
  runBeat(g);
  return nearestDef(g, g.off[C]) > OPEN_R && inDunk(g.off[C]);
}
function newSim(): Sim {
  const seed = (Math.random() * 4294967296) >>> 0;
  const s: Sim = {
    t: 0, seed, off: [], def: [], mv: [], trail: [[], [], []], holder: PG, frozen: [0, 0, 0], sag: [0, 0, 0],
    help: null, trap: null, drive: null, deny: null, stance: null, trapNext: null, dead: false, motion: { cut: null, reloc: null }, notes: [],
  };
  const setup = SETUPS[Math.floor(rnd(s) * SETUPS.length)];
  for (const i of TEAM) {
    const a = SPOTS[setup[i]];
    s.off.push({ ...a });
    s.mv.push({ to: null, then: null, pause: 0, speed: RUN, spot: setup[i], block: 0 });
    const dx = H.x - a.x, dy = H.y - a.y, l = Math.hypot(dx, dy);
    s.def.push({ x: a.x + (dx / l) * GUARD, y: a.y + (dy / l) * GUARD });
  }
  // In the corners his man is right above him on screen: he starts beside him instead.
  separate(s, 6);
  pickMotion(s);
  return s;
}

// ---------------------------------------------------------------- page: the pixel court dressed as a TV broadcast
// The court stays pixel art; everything you read (the scorebug, the tags over the court, the panel) is a broadcast
// graphic. You choose ON THE COURT: tap a teammate (pass), the rim (shoot), a spot on the floor (drive there) or the
// ball handler (fake, hold); the panel then explains that choice's plays, with their odds and what they get, and
// plays the one you confirm.
const app = document.getElementById('app')!;
const HOME_KIT: Kit = { jersey: '#f4efe6', shade: '#b9ae9f', stripe: USER_TEAM.color, stripe2: '#1b1029', band: null };
const FOE = RIVALS[0];
const FOE_SHORT = FOE.name.slice(0, 3).toUpperCase();
const AWAY_KIT: Kit = { jersey: mix(FOE.color, '#000000', 0.5), shade: mix(FOE.color, '#000000', 0.7), stripe: null, stripe2: null, band: FOE.accent };
/** The ball handler's color: the ring under him, his tag and the panel's header. Nothing else uses it. */
const BALL_C = '#ff8a1f';

let world: PixelWorld;
let root: HTMLElement;
const $ = (id: string) => root.querySelector<HTMLElement>(`#${id}`)!;
function mountScreen() {
  app.innerHTML = `<div class="screen match-screen trio">
    <div class="stage" id="stage"></div>
    <div class="tb-hud" id="hud">
      <div class="tsb" style="--foe:${FOE.color}">
        <span class="sb-team" id="t0">${USER_TEAM.short}</span><b class="sb-pts" id="s0">0</b>
        ${VERSUS ? `<b class="sb-pts sb-them" id="s1">0</b><span class="sb-team sb-foe" id="t1">${FOE_SHORT}</span>` : ''}
        <span class="sb-cell"><span class="sb-lbl">BALL</span><b id="possn">1/${POSSESSIONS}</b></span>
        <span class="sb-cell sb-clock" id="moves" role="img"><span class="sb-lbl">TURNS</span><b id="clock">8</b></span>
        ${VERSUS ? '' : `<span class="sb-cell sb-best"><span class="sb-lbl">BEST</span><b id="best">${best()}</b></span>`}
      </div>
      <span class="sb-combo" id="combo"></span>
      <a class="th-back" href="../menu/" aria-label="Modes">${pic('back', 16)}</a>
    </div>
    <div class="tb-panel" id="win">
      <div class="tp-who" id="who"></div>
      <div class="tp-body" id="body"></div>
      <div class="tp-foot"><button class="tp-back" id="pback" aria-label="Back">${vic('back', 18)}</button><button class="tp-go" id="pgo" disabled>Pick a play</button></div>
    </div>
    <div class="banner" id="banner"></div>
    <div class="tb-pop" id="pop" role="menu" aria-label="Plays"></div>
    <div class="tb-tip" id="tip" aria-live="polite"></div>
    <div class="tb-start show" id="start">
      <div class="ts-card">
        <span class="ts-kick">${USER_TEAM.name} vs ${FOE.name}</span>
        <h1>Turn Ball <b>3v3</b></h1>
        <p class="ts-lead">${VERSUS ? `${POSSESSIONS / 2} balls each` : `${POSSESSIONS} balls to score all you can`}, turn by turn: the court waits for you. Choose on the court.</p>
        <ul>
          <li><span class="tchip demo mate open"><span class="tin"><i class="sg n">#11</i><i class="sg t">OPEN</i></span></span><span>Tap a <b>teammate</b> to pass to him.</span></li>
          <li><span class="tchip demo rim shot"><span class="tin"><i class="sg n">${pic('hoop', 16)}</i><i class="sg t">3PT 38%</i></span></span><span>Tap the <b>rim</b> to shoot.</span></li>
          <li><span class="tspot demo hi"><span class="tin"><i class="sg">${pic('dribble', 16)}72%</i></span></span><span>Tap a <b>spot on the floor</b> to drive there.</span></li>
          <li><span class="tchip demo self ball"><span class="tin"><i class="sg n">${pic('ball', 16)}#3</i></span></span><span>Tap the <b>ball handler</b> to fake or hold.</span></li>
          <li><span class="tchip demo mate gold"><span class="tin"><i class="sg n">#55</i><i class="sg t">ALLEY-OOP</i></span></span><span>Passes in a row build a <b>combo</b>: a dunk scores 2 &times; combo.</span></li>
          <li><span class="tp-sp">&#9733; Special</span><span>Each player has his own moves.</span></li>
          ${VERSUS ? `<li><span class="tchip demo idea bad"><span class="tin"><i class="sg n">${pic('dribble', 16)}DRIVE</i><i class="sg t">60%</i></span></span><span>On <b>defense</b>, read their ball handler: stop the move he is thinking of.</span></li>` : ''}
        </ul>
        <p id="res"></p>
        <button class="tp-go big" id="go">${pic('play', 16)} Play</button>
      </div>
    </div>
  </div>`;
  root = app.firstElementChild as HTMLElement;
  const looks: PixelLook[] = [
    ...LOOKS.map((l, i) => ({ ...l, kit: HOME_KIT, marker: 'home' as const, num: NUMS[i] })),
    ...DLOOKS.map((l, i) => ({ ...l, kit: AWAY_KIT, marker: 'away' as const, num: [4, 8, 33][i] })),
  ];
  world = new PixelWorld($('stage'), looks);
  // The court fills the room it has (phones, 1x screens), even if the pixels are then a little uneven; in the attack
  // it is all there is on screen.
  world.fill = true;
  world.bare = BARE;
  // The interface's own pixel (--u): its outlines, its face and its icons grow with the court.
  world.onLayout = (L) => root.style.setProperty('--u', `${L.court.w >= 1000 ? 3 : L.court.w >= 560 ? 2 : 1.5}px`);
  world.resize();
  // The pixel edition's camera (soft: one gentle zoom; while you choose it shows every target).
  world.camMode = 'soft';
  world.reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // The ball handler: an orange ring over a soft disc (his tag replaces the arrow over his head).
  world.handlerLook = { color: BALL_C, fill: '#ff8a1f66', arrow: false };
  world.setFans([0, 1, 2, 1, 0].map((k) => ({ ...DLOOKS[k], kit: FAN_KITS[k], marker: 'home' as const, num: 0 })));
  world.canvas.addEventListener('pointerdown', onCourtDown);
  world.canvas.addEventListener('pointermove', onCourtMove);
  world.canvas.addEventListener('pointerleave', () => hoverOn(null));
}
const LOOKS = [{ skin: '#c98a5a', hair: '#2e222f', hairStyle: 1 }, { skin: '#e0b090', hair: '#6b3a2a', hairStyle: 4 }, { skin: '#5a3825', hair: '#1b1029', hairStyle: -1 }];
const DLOOKS = [{ skin: '#7a4a32', hair: '#1b1029', hairStyle: 3 }, { skin: '#f0c6a0', hair: '#b23a48', hairStyle: 2 }, { skin: '#6b4430', hair: '#3a2a55', hairStyle: 0 }];
const FAN_KITS: Kit[] = [
  { jersey: '#8d99ae', shade: '#5c667a', stripe: null, stripe2: null, band: null },
  { jersey: '#6b4f7a', shade: '#4a3556', stripe: null, stripe2: null, band: null },
  { jersey: '#c9a227', shade: '#8f7219', stripe: null, stripe2: null, band: null },
];

// ---------------------------------------------------------------- entities on screen (the sim gives positions; finishes animate on their own)
interface Ent {
  x: number; y: number; px: number; py: number; face: number;
  act: { tag: string; t: number; ms: number; dur: number } | null;
  glide: { fx: number; fy: number; tx: number; ty: number; t: number; dur: number } | null;
  jumpT: number; jumpDur: number; jumpH: number;
  fast: boolean;
  style: number;
}
const ents: Ent[] = Array.from({ length: 6 }, (_, i) => ({ x: 7.5, y: 8, px: 7.5, py: 8, face: Math.PI, act: null, glide: null, jumpT: 0, jumpDur: 0, jumpH: 0, fast: false, style: (i * 7919) >>> 3 }));
/** Sprites 0-2 are ours, 3-5 the rival's: the attackers are ours on offense, theirs when we defend. */
const wi = (i: number) => (flip() ? 3 + i : i);
const att = (i: number) => ents[wi(i)];
const dfn = (i: number) => ents[flip() ? i : 3 + i];
function playAnim(e: Ent, tag: string, ms = 70) { const dur = (tagLen(tag) * ms) / 1000; e.act = { tag, t: 0, ms, dur }; return dur; }
function glide(e: Ent, x: number, y: number, dur: number) { e.glide = { fx: e.x, fy: e.y, tx: x, ty: y, t: 0, dur: Math.max(0.01, dur) }; }
function jump(e: Ent, h: number, dur: number) { e.jumpH = h; e.jumpDur = dur; e.jumpT = dur; }
const jumpOf = (e: Ent) => (e.jumpT > 0 ? Math.sin(Math.PI * (1 - e.jumpT / e.jumpDur)) * e.jumpH : 0);
const faceTo = (e: Ent, x: number, y: number) => { e.face = Math.atan2(x - e.x, y - e.y); };
function hand(e: Ent, h: number) {
  const p = w3(e.x, e.y, h + jumpOf(e));
  p.x += Math.sin(e.face) * 0.32 + Math.cos(e.face) * 0.2;
  p.z += Math.cos(e.face) * 0.32 - Math.sin(e.face) * 0.2;
  return p;
}
/** The ball: held by an attacker (or a defender after a steal), in flight, or loose on the floor. */
let carrier: Ent | null = null;
let flight: { curve: Curve<Vector3>; t: number; dur: number; done: () => void } | null = null;
let loose: Vector3 | null = null;
const ballPos = new Vector3();
function throwTo(curve: Curve<Vector3>, dur: number): Promise<void> {
  carrier = null;
  return new Promise((res) => { flight = { curve, t: 0, dur, done: res }; });
}
function placeFromSim() {
  sim.off.forEach((p, i) => { const e = att(i); e.x = p.x; e.y = p.y; });
  sim.def.forEach((p, d) => { const e = dfn(d); e.x = p.x; e.y = p.y; });
}

// ---------------------------------------------------------------- game state
let sim: Sim;
let live = false;
let busy = false;
let combo = 0;
let turns = TURNS;
let poss = 0;
/** Points: ours, the rival's. */
const scores = [0, 0];
const addPts = (p: number) => { scores[flip() ? 1 : 0] += p; hud(); };
let ended: (() => void) | null = null;
let beatLeft = 0;
let beatAcc = 0;
let beatDone: (() => void) | null = null;
const timers: { t: number; fn: () => void }[] = [];
const later = (t: number, fn: () => void) => { timers.push({ t, fn }); };
const wait = (t: number) => new Promise<void>((res) => later(t, res));

/**
 * Time on screen: slow motion on the decisive frame of each action, and hit-stops on impacts (game time runs slower or
 * stops; the camera, particles and sounds stay in real time). A tap or a key while a play runs hurries it:
 * the rest of the turn plays fast, without slow motion. Reduced motion: neither.
 */
const SLOW_K = 0.35, HURRY_K = 2.5;
let slow = 0;
let hurry = false;
const fxOn = () => !world.reduce && !hurry;
function slowMo(t: number) { if (fxOn()) slow = Math.max(slow, t); }
/** Seconds of game time a defender shows the dazed stars for (cosmetic, set by the staging). */
const dazed = [0, 0, 0];

/** Play one beat on the same fixed steps as the look-ahead. */
function beat(): Promise<void> {
  beatLeft = Math.round(BEAT / STEP); beatAcc = 0;
  return new Promise((res) => { beatDone = res; });
}

// ---------------------------------------------------------------- frame loop
let last = performance.now();
function frame(now: number) {
  const real = Math.min(0.05, (now - last) / 1000);
  last = now;
  let k = 1;
  if (hurry) { k = HURRY_K; slow = 0; }
  else if (slow > 0) { slow -= real; k = SLOW_K; }
  if (world?.holding) k = 0;
  const dt = real * k;
  if (beatLeft > 0) {
    beatAcc += dt;
    while (beatAcc >= STEP && beatLeft > 0) { tick(sim, STEP); beatAcc -= STEP; beatLeft--; }
    placeFromSim();
    if (beatLeft === 0) { const f = beatDone; beatDone = null; f?.(); }
  }
  const due = timers.filter((t) => (t.t -= dt) <= 0);
  for (const t of due) timers.splice(timers.indexOf(t), 1);
  for (const t of due) t.fn();
  for (const e of ents) {
    if (e.jumpT > 0) e.jumpT = Math.max(0, e.jumpT - dt);
    if (e.glide) {
      const g = e.glide;
      g.t += dt;
      const k = Math.min(1, g.t / g.dur), s = k * k * (3 - 2 * k);
      e.x = g.fx + (g.tx - g.fx) * s; e.y = g.fy + (g.ty - g.fy) * s;
      if (k >= 1) e.glide = null;
    }
    if (e.act) { e.act.t += dt; if (e.act.t >= e.act.dur) e.act = null; }
  }
  for (let d = 0; d < 3; d++) dazed[d] = Math.max(0, dazed[d] - dt);
  if (flight) {
    flight.t += dt;
    if (flight.t >= flight.dur) { const f = flight; flight = null; loose = f.curve.getPoint(1); f.done(); }
  }
  sync(dt, real);
  requestAnimationFrame(frame);
}
function sync(dt: number, real = dt) {
  if (!world || !sim) return;
  const deciding = live && !busy;
  // The ball.
  if (flight) flight.curve.getPoint(Math.min(1, flight.t / flight.dur), ballPos);
  else if (carrier) {
    const moving = Math.hypot(carrier.x - carrier.px, carrier.y - carrier.py) > 0.004;
    const tgt = deciding || carrier.jumpT > 0 || carrier.act ? hand(carrier, carrier.jumpT > 0 ? 2.0 : 1.2) : hand(carrier, 0.22 + Math.abs(Math.sin((performance.now() / 1000) * (moving ? 8 : 5))) * 0.85);
    if (ballPos.distanceTo(tgt) > 4) ballPos.copy(tgt); else ballPos.lerp(tgt, 1 - Math.exp(-dt * 28));
  } else if (loose) ballPos.copy(loose);
  world.setBall(ballPos, flight ? 0.25 * Math.min(1, dt / Math.max(1e-6, real)) : 0.05);
  const now = deciding ? sim : null;
  // A held frame keeps every pose as it is (no switch to idle while nothing moves).
  if (dt > 0) ents.forEach((e, k) => {
    const def = k >= 3 !== flip(), i = k % 3;
    const moving = Math.hypot(e.x - e.px, e.y - e.py) > 0.004;
    if (moving && !e.act) e.face = Math.atan2(e.x - e.px, e.y - e.py);
    else if (!e.act && !e.glide) { if (def) faceTo(e, att(i).x, att(i).y); else faceTo(e, H.x, H.y); }
    const speed = dt > 0 ? Math.hypot(e.x - e.px, e.y - e.py) / dt : 0;
    e.px = e.x; e.py = e.y;
    const o = now && !def ? openness(now, i) : 'covered';
    world.setPlayer(k, {
      x: e.x, y: e.y, face: e.face, moving, fast: speed > 5.2 || e.fast, run: speed > 3, daze: def && (dazed[i] > 0 || (deciding && sim.frozen[i] > sim.t)),
      carry: e === carrier, defending: def, deciding, act: e.act ? { tag: e.act.tag, t: e.act.t, ms: e.act.ms } : null,
      open: !!now && !def && !flip() && i !== now.holder && o !== 'covered', showNum: false, style: e.style,
      // With the ball close to the rim he waits with his back to his man (the pack's post idle).
      post: deciding && e === carrier && !def && !e.act && dist(e, H) < 3.2,
    }, dt);
  });
  world.setHandler(carrier && carrier === att(sim.holder) && !flight ? w3(carrier.x, carrier.y) : null);
  // Who guards whom (the pixel edition's marking lines), while you decide.
  world.setTethers(deciding ? TEAM.map((j) => ({ ax: dfn(j).x, ay: dfn(j).y, bx: att(j).x, by: att(j).y, strong: j === sim.holder, mine: flip() })) : null);
  world.render(real);
  // The tags over the court follow the camera: keep them apart.
  if (deciding && chips.size) { declutter(); placePop(); }
}

// ---------------------------------------------------------------- camera (as in the pixel edition)
/** A player (or a court point) as scene points: the feet and the top of the head, so the frame holds him whole. */
function pts(p: P): ScenePt[] { const f = world.screenOf(p.x, p.y); return [f, { x: f.x - 10, y: f.y - 44 }, { x: f.x + 10, y: f.y - 44 }]; }
const rimPts = (): ScenePt[] => { const r = world.screenOf(H.x, H.y, 3.05); return [r, { x: r.x, y: r.y - 10 }]; };
/** The ball handler and his man: the duel this turn is about. */
const duelPts = () => [...pts(sim.off[sim.holder]), ...pts(sim.def[sim.holder])];
/** A new turn: frame everything you can tap (your three and the rim), so nothing moves under your finger. */
function camTurn() { world.frame([...TEAM.flatMap((i) => pts(sim.off[i])), ...rimPts()], 2, 24); }
/** Frame everything a play involves: the duel, every man who moves (from and to), the ball's target, the rim. */
function playPts(a: Act | undefined, g: Sim | null): ScenePt[] {
  const P = duelPts();
  if (a?.k === 'shoot' || a?.k === 'dunk' || a?.k === 'oop') P.push(...rimPts());
  if (a && (a.k === 'pass' || a.k === 'oop')) P.push(...pts(sim.off[a.to]));
  if (g) {
    g.off.forEach((p, i) => { if (dist(p, sim.off[i]) > 0.8) P.push(...pts(sim.off[i]), ...pts(p)); });
    if (flip()) g.def.forEach((p, d) => { if (dist(p, sim.def[d]) > 0.8) P.push(...pts(sim.def[d]), ...pts(p)); });
    for (const d of [g.help?.d, g.deny?.d, g.trap?.d]) if (d !== undefined) P.push(...pts(g.def[d]));
  }
  return P;
}

// ---------------------------------------------------------------- choosing on the court
// Three kinds of target, each with a tag over it: a teammate (pass to him, or a play with him), the rim (shoot) and
// the ball handler himself (dribble). Tap one: the panel lists its plays (odds and what they get), the court draws
// the first one. Tap it again, or Play, to run it.
/** A target: a teammate (his index), the rim, the ball handler, or a spot on the floor (drive there). */
type Tgt = number | 'rim' | 'self' | `z${number}`;
type Tone = 'open' | 'gold' | 'sp' | 'shot' | 'ball' | 'off' | 'hi' | 'mid' | 'lo' | 'bad';
/** The spots painted on the floor: the ball handler drives to the one you tap. */
const FLOOR = Object.values(ZONES).map((z) => ({ x: z.x, y: z.y, name: z.name.toLowerCase() }));
const isSpot = (t: Tgt | null): t is `z${number}` => typeof t === 'string' && t[0] === 'z';
const spotOf = (t: `z${number}`) => FLOOR[+t.slice(1)];
interface Opt {
  name: string;
  ic: string;
  /** Chance it works (0..1), or null when it always does. */
  chance: number | null;
  /** What it gets you, in a word or two. */
  gain: string;
  line: string;
  /** Whose special move it is (a player's index). */
  sp?: number;
  gold?: boolean;
  /** The play it runs (a second chance on defense has none: it is told apart by its place in the list). */
  act?: Act;
}
interface Target { t: Tgt; head: string; tone: Tone; title: string; opts: Opt[]; why: string; hint?: string }
const ROLE = ['Point guard', 'Shooting guard', 'Center'];
const pct = (c: number) => Math.round(c * 100);
const slamPts = (k: number) => 2 * Math.max(1, k);

function mateTarget(s: Sim, i: number): Target {
  const h = s.holder, o = openness(s, i), opts: Opt[] = [];
  // Out of a trap a pass is no sure thing.
  const pc = s.trap ? TRAP_PASS : null;
  const cut = !inDunk(s.off[h]) ? ` Then ${N(h)} cuts to the rim.` : '';
  if (o === 'dunk') opts.push({ name: `Alley-oop to ${N(i)}`, ic: 't_lob', chance: pc, gain: `SLAM +${slamPts(combo + 1)}`, line: 'Nobody near him at the rim: he catches it in the air and slams it.', gold: true, act: { k: 'oop', to: i } });
  else if (i === C && leadLobOk(s)) opts.push({ name: `Lead lob to ${N(i)}`, ic: 't_lob', chance: pc, gain: `SLAM +${slamPts(combo + 1)}`, line: 'Throw it where he is going: he cuts and catches it at the rim.', sp: C, gold: true, act: { k: 'pass', to: i, how: 'lead' } });
  else if (o === 'open') opts.push({ name: `Pass to ${N(i)}`, ic: 'pass', chance: pc, gain: 'COMBO +1', line: `He is open.${cut}`, act: { k: 'pass', to: i, how: 'plain' } });
  else if (h === PG && nearestDef(s, s.off[i]) >= OPEN_R && openness(s, i, false) !== 'covered') opts.push({ name: `No-look pass to ${N(i)}`, ic: 't_nolook', chance: pc, gain: 'COMBO +1', line: `A defender is in the lane: ${N(PG)} threads it past him without looking.`, sp: PG, act: { k: 'pass', to: i, how: 'noLook' } });
  else if (i === SG) opts.push({ name: `${N(i)} jukes free`, ic: 't_cross', chance: pc, gain: 'COMBO +1', line: 'He fakes his man and comes to the ball for the pass.', sp: SG, act: { k: 'pass', to: i, how: 'juke' } });
  const pass = opts[0];
  if (i === C && h !== C && !inDunk(s.off[h])) opts.push({ name: `Pick & roll with ${N(C)}`, ic: 't_pnr', chance: null, gain: 'TO THE RIM', line: `${N(C)} blocks your man: you drive past and ${N(C)} rolls to the rim.`, sp: C, act: { k: 'drive', how: 'pnr' } });
  if (fakeTarget(s) === i) opts.push({ name: `Pass fake to ${N(i)}`, ic: 't_backdoor', chance: null, gain: 'BACKDOOR', line: `His man jumps the pass and ${N(i)} cuts behind him.`, act: { k: 'hold', how: 'fakePass', to: i } });
  const pa = pass?.act;
  const head = !pa ? 'COVERED' : pa.k === 'oop' ? 'ALLEY-OOP' : pass.gold ? 'LEAD LOB' : pa.k === 'pass' && pa.how === 'noLook' ? 'NO-LOOK' : pa.k === 'pass' && pa.how === 'juke' ? 'JUKE' : 'OPEN';
  const tone: Tone = !pass ? 'off' : pass.gold ? 'gold' : pass.sp !== undefined ? 'sp' : 'open';
  const why = pass ? '' : `His man is on him: no pass now.${opts.length ? ' You can still run a play with him:' : ''}`;
  return { t: i, head, tone, title: `${N(i)} <small>${ROLE[i]}</small>`, opts, why };
}
function rimTarget(s: Sim): Target {
  const h = s.holder, p = s.off[h], opts: Opt[] = [];
  if (openness(s, h) === 'dunk') opts.push({ name: 'Dunk', ic: 't_dunk', chance: null, gain: `SLAM +${slamPts(combo)}`, line: 'Nobody between him and the rim.', gold: true, act: { k: 'dunk' } });
  const three = isThree(p), lay = inDunk(p), tight = room(s) < GUARD + 0.5;
  opts.push({ name: lay ? 'Layup' : three ? 'Shoot a three' : 'Shoot', ic: lay ? 't_layup' : three ? 't_three' : 'shoot', chance: shotChance(s), gain: `+${three ? 3 : 2}`, line: `${tight ? 'His man is close: a tough shot.' : 'Room to shoot.'} The possession ends, in or out.`, act: { k: 'shoot', stepBack: false } });
  if (h === SG && !lay) opts.push({ name: 'Step-back three', ic: 't_stepback', chance: shotChance(s, true), gain: '+3', line: 'He steps back behind the line: always a three, with more room.', sp: SG, act: { k: 'shoot', stepBack: true } });
  const dunk = !!opts[0].gold;
  const shot = opts[dunk ? 1 : 0];
  return { t: 'rim', head: dunk ? 'DUNK' : `${lay ? 'LAYUP' : three ? '3PT' : 'SHOT'} ${pct(shot.chance!)}%`, tone: dunk ? 'gold' : 'shot', title: 'The rim <small>shoot</small>', opts, why: '' };
}
function selfTarget(s: Sim): Target {
  const h = s.holder, opts: Opt[] = [];
  opts.push({ name: 'Fake drive', ic: 't_hesi', chance: null, gain: 'MORE ROOM', line: 'Your man backs off: an easier shot next turn.', act: { k: 'hold', how: 'fake' } });
  opts.push({ name: 'Hold the ball', ic: 'wait', chance: null, gain: 'WAIT', line: 'Keep your dribble one beat while the other two move.', act: { k: 'hold', how: 'motion' } });
  return { t: 'self', head: '', tone: 'ball', title: `${N(h)} <small>with the ball</small>`, opts, why: '', hint: 'To drive, tap a spot on the floor: its % is the chance he gets there.' };
}
const chanceTone = (c: number): Tone => (c >= 0.6 ? 'hi' : c >= 0.35 ? 'mid' : 'lo');
/** A drive to a floor spot: its chance, and the shot he has once there (a look-ahead of the drive). */
function spotTarget(s: Sim, k: number): Target {
  const h = s.holder, z = FLOOR[k], to = { x: z.x, y: z.y };
  const ch = driveChance(s, to), hard = attacks(s.off[h], to);
  const g = clone(s);
  applyAct(g, { k: 'drive', how: 'plain', ok: true, to });
  runBeat(g);
  const q = g.off[h];
  const there = openness(g, h) === 'dunk' ? 'DUNK' : `${inDunk(q) ? 'LAYUP' : isThree(q) ? '3PT' : 'SHOT'} ${pct(shotChance(g))}%`;
  const line = hard
    ? `Attack your man${dist(to, H) < 4 ? ' toward the rim' : ''}. If he stops you, you keep the ball short of the spot.`
    : 'Across the court: your man goes with you. A new angle to pass or shoot.';
  return {
    t: `z${k}`, head: `${pct(ch)}%`, tone: chanceTone(ch), title: `The ${z.name} <small>drive here</small>`, why: '',
    opts: [{ name: `Drive to the ${z.name}`, ic: hard ? 'dribble' : 't_cross', chance: ch, gain: `THEN ${there}`, line, gold: there === 'DUNK', act: { k: 'drive', how: 'plain', to } }],
  };
}
/** The spots he can drive to this turn: not where he stands, not too far, not where a teammate stands; the 4 nearest. */
function spotTargets(s: Sim): Target[] {
  const h = s.off[s.holder];
  return FLOOR.map((z, k) => ({ k, d: dist(z, h) }))
    .filter(({ k, d }) => d >= 1.6 && d <= 7.2 && !s.off.some((p, i) => i !== s.holder && dist(p, FLOOR[k]) < 1.2))
    .sort((a, b) => a.d - b.d)
    .slice(0, 4)
    .sort((a, b) => a.k - b.k)
    .map(({ k }) => spotTarget(s, k));
}

/** Everything the team with the ball can do now (ours on offense; the rival's, for its AI, when we defend). */
const attackTargets = (s: Sim): Target[] => [selfTarget(s), ...TEAM.filter((i) => i !== s.holder).map((i) => mateTarget(s, i)), rimTarget(s), ...spotTargets(s)];

// ---------------------------------------------------------------- the rival's attack: two ideas, then a roll
// When we defend, their ball handler has two ideas: the two best things he can do, each worth what it scores now (a
// shot) or what the ball is worth a beat later (a look-ahead of the play). The better one is the likelier one, and he
// does one of them by the odds the court shows. Only a shot, a drive at the rim or a pass: one read stops each.
type IdeaKind = 'shot' | 'drive' | 'pass';
interface Idea { kind: IdeaKind; act: Act; p: number; word: string; at: Tgt; value: number }
/** What the ball is worth where it is: the holder's dunk, or his shot. */
function lookValue(s: Sim, k: number): number {
  const p = s.off[s.holder];
  if (openness(s, s.holder) === 'dunk') return 2 * Math.max(1, k) * 0.97;
  return shotChance(s) * (isThree(p) ? 3 : 2);
}
function playValue(s: Sim, o: Opt): number {
  const a = o.act!, p = o.chance ?? 1;
  if (a.k === 'shoot') return p * (isThree(s.off[s.holder]) || a.stepBack ? 3 : 2);
  if (a.k === 'dunk') return 2 * Math.max(1, combo);
  if (a.k === 'oop' || (a.k === 'pass' && a.how === 'lead')) return p * 2 * Math.max(1, combo + 1);
  // With the clock about to run out only a shot counts.
  if (turns <= 1) return 0;
  const after = (ok: boolean) => {
    const g = clone(s);
    applyAct(g, a.k === 'drive' && a.how === 'plain' ? { ...a, ok } : a);
    runBeat(g);
    // Still trapped at the end of the beat: the ball is gone.
    if (g.trap && g.trap.turns <= 1 && dist(g.def[g.trap.d], g.off[g.holder]) < 1.6) return 0;
    return lookValue(g, a.k === 'pass' ? combo + 1 : combo) * 0.85;
  };
  if (a.k === 'drive' && a.how === 'plain') return p * after(true) + (1 - p) * after(false) * 0.9;
  return p * after(true) + (a.k === 'pass' ? 0.06 : 0);
}
function ideaKind(s: Sim, a: Act): IdeaKind | null {
  if (a.k === 'shoot' || a.k === 'dunk') return 'shot';
  if (a.k === 'pass' || a.k === 'oop') return 'pass';
  return a.k === 'drive' && a.how === 'plain' && !!a.to && !s.dead && attacks(s.off[s.holder], a.to) ? 'drive' : null;
}
function ideaWord(s: Sim, a: Act): string {
  const p = s.off[s.holder];
  if (a.k === 'dunk') return 'DUNK';
  if (a.k === 'shoot') return a.stepBack ? 'STEP-BACK' : inDunk(p) ? 'LAYUP' : isThree(p) ? 'THREE' : 'SHOT';
  if (a.k === 'oop') return `OOP ${N(a.to)}`;
  if (a.k === 'pass') return `${a.how === 'lead' ? 'LOB' : 'PASS'} ${N(a.to)}`;
  return 'DRIVE';
}
/** What a shot gives up early in the possession, in points (the rival's AI). */
const PATIENCE = Number(new URLSearchParams(location.search).get('pat') ?? 0.4);
function ideas(s: Sim): Idea[] {
  const best = new Map<IdeaKind, Idea>();
  for (const X of attackTargets(s)) for (const o of X.opts) {
    const kind = ideaKind(s, o.act!);
    if (!kind) continue;
    // Patient: early on a shot has to beat what the ball can still become (passes build the combo).
    const v = playValue(s, o) - (kind === 'shot' && o.act!.k !== 'dunk' && turns > 2 ? PATIENCE : 0), b = best.get(kind);
    if (!b || v > b.value + 1e-6) best.set(kind, { kind, act: o.act!, p: 1, word: ideaWord(s, o.act!), at: X.t, value: v });
  }
  const L = [...best.values()].sort((a, b) => b.value - a.value).slice(0, 2);
  // The clock about to run out (only a shot is worth anything), or nothing else worth it: one idea.
  if (L.length < 2 || L[1].value < 0.05) return L.slice(0, 1);
  // The better idea is 55 to 75% (in fives): the closer the two are, the harder he is to read.
  const p = Math.round(Math.max(11, Math.min(15, 10 + (L[0].value - L[1].value) * 10))) / 20;
  L[0].p = p; L[1].p = Math.round((1 - p) * 20) / 20;
  return L;
}
/** For automated checks: the play the rival's AI would make with our ball. */
function bestPlay(s: Sim): Opt {
  let best: { o: Opt; v: number } | null = null;
  for (const X of attackTargets(s)) for (const o of X.opts) { const v = playValue(s, o); if (!best || v > best.v + 1e-6) best = { o, v }; }
  return best!.o;
}

// ---------------------------------------------------------------- our defense: the man on the ball reads him
// Only the man guarding the ball decides. Three reads, always the same, each one stops one kind of idea. The other two
// stay with their man, and the one nearest the rim helps when the ball gets past ours: the court marks him.
interface ReadOpt { r: Read; name: string; ic: string; line: string; kind: IdeaKind; right: number; to: number; ok: boolean; sp: boolean }
/** Our men's gifts: #3 takes charges, #11 has quick hands, #55 blocks shots. */
const CHARGE_K = (d: number) => (d === PG ? 0.5 : 0.4);
const CHASE_K = (d: number) => (d === C ? 0.35 : 0.2);
const STEAL_K = (d: number, a: Act) => (a.k === 'oop' || (a.k === 'pass' && a.how === 'lead') ? 0.2 : a.k === 'pass' && a.how !== 'plain' ? 0.25 : 0.35) + (d === SG ? 0.1 : 0);
/** In front of a drive: he has to stop. */
const HOLD_K = 0.6;
/** His layup after our foul, and past our chase. */
const FOUL_LAY = 0.5, CHASE_LAY = 0.75;
const READ_WORD: Record<Read, string> = { contest: 'UP ON HIM!', cut: 'CUT OFF!', jump: 'IN THE LANE!' };
/** Who helps when the ball gets past our man: the one nearest the rim. */
const helperOf = (s: Sim): number | undefined => TEAM.filter((d) => d !== s.holder && s.frozen[d] <= s.t).sort((x, y) => dist(s.def[x], H) - dist(s.def[y], H))[0];
function readOpts(s: Sim, I: Idea[]): ReadOpt[] {
  const d = s.holder, of = (k: IdeaKind) => I.find((x) => x.kind === k);
  const pass = of('pass'), pa = pass?.act;
  const to = pa && (pa.k === 'pass' || pa.k === 'oop') ? pa.to : -1;
  return [
    { r: 'contest', name: 'Contest the shot', ic: 't_contest', kind: 'shot', right: of('shot')?.p ?? 0, to: -1, ok: true, sp: false,
      line: 'A tough shot, maybe a block. If he drives, he gets past you.' },
    { r: 'cut', name: 'Cut off the drive', ic: 'protect', kind: 'drive', right: of('drive')?.p ?? 0, to: -1, ok: true, sp: false,
      line: 'Get in his way: you meet him one on one. If he shoots, he is open.' },
    { r: 'jump', name: to >= 0 ? `Jump the pass to ${N(to)}` : 'Jump the pass', ic: 'steal', kind: 'pass', right: pass?.p ?? 0, to, ok: to >= 0, sp: to >= 0 && d === SG,
      line: to >= 0 ? `Steal it: ${pct(STEAL_K(d, pa!))}%. If he drives, he gets past you.` : 'He is not thinking of a pass.' },
  ];
}

let targets: Target[] = [];
const tOf = (t: Tgt) => targets.find((x) => x.t === t) ?? null;
/** On defense: his ideas this turn and our three reads. */
let defI: Idea[] = [];
let defR: ReadOpt[] = [];
function buildTargets() {
  if (flip()) { targets = []; defI = ideas(sim); defR = readOpts(sim, defI); }
  else targets = attackTargets(sim);
}
/** The selected target and play, the target under the mouse, and the look-ahead of the play the court shows. */
let sel: Tgt | null = null;
let opt = 0;
let hoverT: Tgt | null = null;
let ghost: Sim | null = null;
/** The play running now (the panel names it). */
let playing = '';
/** The next menu opens a new turn (the camera frames every target). */
let freshTurn = true;

function preview(o: Opt | null | undefined) {
  const a = o?.act;
  if (!a || a.k === 'shoot' || a.k === 'dunk' || a.k === 'oop') { ghost = null; return; }
  const g = clone(sim);
  applyAct(g, a);
  runBeat(g);
  ghost = g;
}
const v3 = (p: P, h = 0) => w3(p.x, p.y, h);
const GOOD = '#3ddc97', GOLD = '#ffd166', BAD = '#ff4d6d', LIGHT = '#fff7ea';
/** Draw the play on the court: the ball's path, runs as arrowheads to where each man will be, a ring if he will be open. */
function drawPreview(act: Act | undefined) {
  world.clearPreview();
  if (!live || busy) return;
  const s = sim;
  for (const i of TEAM) if (openness(s, i) === 'dunk') world.floorRing(v3(s.off[i]), GOLD, 0.9);
  if (act && (act.k === 'pass' || act.k === 'oop')) {
    const to = act.k === 'pass' && act.how === 'lead' && ghost ? ghost.off[act.to] : s.off[act.to];
    const lob = act.k === 'oop' || (act.k === 'pass' && act.how === 'lead');
    world.dots(new ArcCurve(v3(s.off[s.holder], 1.3), v3(to, lob ? 2.6 : 1.2), lob ? 2.2 : 0.4), GOLD, 0.08, 0.32, 0.9, lob ? 'ring' : 'dot');
  }
  if (act?.k === 'drive' && act.to) world.floorRing(v3(act.to), GOLD, 0.7);
  if (act?.k === 'shoot' || act?.k === 'dunk') world.dots(new ArcCurve(v3(s.off[s.holder], 2.0), w3(H.x, H.y, 3.05), act.k === 'dunk' ? 0.6 : 1.4), GOLD, 0.07, 0.36, 0.8, 'dot');
  if (!ghost) return;
  const G = ghost;
  // The defenders who leave their man are the danger (red).
  const key = new Set([G.help?.d, G.deny?.d, G.trap?.d].filter((d): d is number => d !== undefined));
  G.def.forEach((p, d) => { if (key.has(d) && dist(p, s.def[d]) > 0.8) world.dots(new LineCurve3(v3(s.def[d]), v3(p)), BAD, 0.07, 0.34, 1, 'chev'); });
  G.off.forEach((p, i) => {
    if (dist(p, s.off[i]) <= 0.8) return;
    world.dots(new LineCurve3(v3(s.off[i]), v3(p)), i === s.holder ? GOLD : LIGHT, 0.08, 0.34, 1, 'chev');
    world.badge(v3(p), NUMS[i]);
    const o = openness(G, i);
    if (o !== 'covered') world.floorRing(v3(p), o === 'dunk' ? GOLD : GOOD, 0.8, false);
  });
}
/**
 * Defense: his ideas drawn from the ball (red; mint once the read shown covers it), our man on the ball (a mint
 * ring), and where the read shown takes him.
 */
function drawDefense(R: ReadOpt | null) {
  world.clearPreview();
  if (!live || busy) return;
  const s = sim, h = s.holder, from = s.off[h];
  for (const I of defI) {
    const c = R && R.kind === I.kind ? GOOD : BAD, a = I.act;
    if (a.k === 'drive' && a.to) { world.dots(new LineCurve3(v3(from), v3(a.to)), c, 0.08, 0.34, 1, 'chev'); world.floorRing(v3(a.to), c, 0.7, false); }
    else if (a.k === 'pass' || a.k === 'oop') {
      const lob = a.k === 'oop' || a.how === 'lead';
      world.dots(new ArcCurve(v3(from, 1.3), v3(s.off[a.to], lob ? 2.6 : 1.2), lob ? 2.2 : 0.4), c, 0.08, 0.32, 0.9, lob ? 'ring' : 'dot');
    } else world.dots(new ArcCurve(v3(from, 2.0), w3(H.x, H.y, 3.05), a.k === 'dunk' ? 0.6 : 1.4), c, 0.07, 0.36, 0.8, 'dot');
  }
  world.floorRing(v3(s.def[h]), GOOD, 0.8);
  if (!R) return;
  const g = clone(s);
  applyRead(g, R.r, R.to);
  runBeat(g);
  if (dist(g.def[h], s.def[h]) > 0.3) world.dots(new LineCurve3(v3(s.def[h]), v3(g.def[h])), GOOD, 0.07, 0.34, 1, 'chev');
}

// The tags over the court: one per target, tappable, never on top of each other.
const chips = new Map<Tgt, HTMLElement>();
function chipPos(t: Tgt) {
  if (t === 'rim') return w3(H.x, H.y, 4.4);
  if (isSpot(t)) { const z = spotOf(t); return w3(z.x, z.y, 0); }
  const p = sim.off[t === 'self' ? sim.holder : t];
  return w3(p.x, p.y, 2.5);
}
/** A tag's look: the same in the panel's legend as over the court. */
const chipCls = (T: Target) => (isSpot(T.t) ? `tspot ${T.tone}` : `tchip ${T.t === 'rim' ? 'rim' : T.t === 'self' ? 'self' : 'mate'} ${T.tone}`);
/** A tag in two parts, like a broadcast graphic: who (or what) in the tone's color, then what you get. */
function chipHTML(T: Target) {
  const tin = (h: string) => `<span class="tin">${h}</span>`;
  if (isSpot(T.t)) return tin(`<i class="sg">${pic('dribble', 16)}<span class="pc">${T.head}</span></i>`);
  if (T.t === 'self') return tin(`<i class="sg n">${pic('ball', 16)}${N(sim.holder)}</i>`);
  if (T.t === 'rim') return tin(`<i class="sg n">${pic(T.tone === 'gold' ? 't_dunk' : 'hoop', 16)}</i><i class="sg t">${T.head}</i>`);
  return tin(`<i class="sg n">${N(T.t)}</i><i class="sg t">${T.tone === 'sp' ? '&#9733; ' : ''}${T.head}</i>`);
}
/** Defense: one of his ideas as a tag (red; mint, COVERED, once the read shown stops it). */
function ideaChip(I: Idea, R: ReadOpt | null) {
  const cover = !!R && R.kind === I.kind;
  const ic = I.kind === 'drive' ? 'dribble' : I.kind === 'pass' ? 'pass' : I.act.k === 'dunk' ? 't_dunk' : 'hoop';
  return {
    cls: `tchip idea ${cover ? 'stop' : 'bad'}${defI.length > 1 && I === defI[0] ? ' likely' : ''}`,
    html: `<span class="tin"><i class="sg n">${pic(cover ? 'check' : ic, 16)}${I.word}</i><i class="sg t">${cover ? 'COVERED' : `${pct(I.p)}%`}</i></span>`,
  };
}
/** A warning over a rival defender: what he will do next turn (the trap is announced a turn ahead). */
const marks: HTMLElement[] = [];
function placeChips() {
  world.unpinAll();
  chips.clear();
  marks.length = 0;
  if (!live || busy) return;
  if (flip()) { placeDefChips(); return; }
  if (sim.trapNext !== null) {
    const el = document.createElement('span');
    el.className = 'tchip intent bad';
    el.innerHTML = `<span class="tin"><i class="sg n">${pic('warn', 16)}</i><i class="sg t">TRAP NEXT</i></span>`;
    const d = sim.trapNext;
    const p = sim.def[d];
    world.pin(el, w3(p.x, p.y, 2.5));
    owner.set(el, () => sim.def[d]);
    marks.push(el);
  }
  // The floor spots first: the tags over the players sit above them.
  for (const T of [...targets.filter((X) => isSpot(X.t)), ...targets.filter((X) => !isSpot(X.t))]) {
    const el = document.createElement('button');
    el.className = chipCls(T);
    el.innerHTML = chipHTML(T);
    el.setAttribute('aria-label', T.t === 'rim' ? `The rim: ${T.head}` : T.t === 'self' ? `${N(sim.holder)}, with the ball` : isSpot(T.t) ? `Drive to the ${spotOf(T.t).name}: ${T.head}` : `${N(T.t)}: ${T.head}`);
    el.addEventListener('pointerdown', (e) => { e.stopPropagation(); unlockAudio(); });
    el.addEventListener('click', () => tapTarget(T.t));
    el.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') hoverOn(T.t); });
    el.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') hoverOn(null); });
    world.pin(el, chipPos(T.t));
    const t = T.t;
    if (t === 'self' || typeof t === 'number') owner.set(el, () => sim.off[t === 'self' ? sim.holder : t]);
    chips.set(T.t, el);
  }
}
/** Defense: his ideas (a tap reads the one it is on) and two notes: our man on the ball, and who helps. */
function placeDefChips() {
  const note = (d: number, word: string) => {
    const el = document.createElement('span');
    el.className = 'tchip note open';
    el.innerHTML = `<span class="tin"><i class="sg n">${DN(d)}</i><i class="sg t">${word}</i></span>`;
    world.pin(el, w3(sim.def[d].x, sim.def[d].y, 2.5));
    owner.set(el, () => sim.def[d]);
    marks.push(el);
  };
  for (const I of defI) {
    const el = document.createElement('button');
    const c = ideaChip(I, null), k = defR.findIndex((R) => R.kind === I.kind);
    el.className = c.cls;
    el.innerHTML = c.html;
    el.setAttribute('aria-label', `He may ${I.word.toLowerCase()}: ${pct(I.p)}%`);
    el.addEventListener('pointerdown', (e) => { e.stopPropagation(); unlockAudio(); });
    el.addEventListener('click', () => pickRead(k));
    el.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') hoverRead(k); });
    el.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') hoverRead(-1); });
    const a = I.act;
    world.pin(el, a.k === 'drive' && a.to ? w3(a.to.x, a.to.y, 0.6) : chipPos(I.at));
    chips.set(I.at, el);
  }
  note(sim.holder, 'YOU');
  const hp = helperOf(sim);
  if (hp !== undefined) note(hp, 'HELPS');
}
/**
 * The tags never cover each other, nor the scorebug: each one, most important first (the ball handler, his
 * teammates, the rim, the warnings, then the floor spots), takes the nearest free place to its own. Over a player a
 * tag goes up first, then aside, then down a little; a floor spot only shifts a little around its mark. A tag keeps
 * its place while it is still free and about as near, so nothing jitters as the camera moves. Every frame.
 */
const nudge = new WeakMap<HTMLElement, { x: number; y: number }>();
let stepsFor = 0;
let TAG_STEPS: { x: number; y: number; c: number }[] = [];
let SPOT_STEPS: { x: number; y: number; c: number }[] = [];
function makeSteps(u: number) {
  if (stepsFor === u) return;
  stepsFor = u;
  const d = 3 * u, out = (xs: number[], ys: number[], c: (x: number, y: number) => number) => xs.flatMap((x) => ys.map((y) => ({ x: x * d, y: y * d, c: c(x * d, y * d) }))).sort((a, b) => a.c - b.c);
  const span = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, k) => a + k);
  TAG_STEPS = out(span(-12, 12), span(-16, 6), (x, y) => Math.abs(x) * 1.1 + (y < 0 ? -y : 2.5 * y));
  SPOT_STEPS = out(span(-8, 8), span(-5, 5), (x, y) => Math.abs(x) + Math.abs(y) * 1.3);
}
/** Whose tag it is: the player it hangs over (its feet on the court), for a tag that has to go under him. */
const owner = new WeakMap<HTMLElement, () => P>();
type Cand = { x: number; y: number; c: number; under?: boolean };
function declutter() {
  const u = uPx();
  makeSteps(u);
  const K = world.canvas.getBoundingClientRect();
  const order = (t: Tgt) => (t === 'self' ? 0 : typeof t === 'number' ? 1 : t === 'rim' ? 2 : 4);
  const items = [
    ...[...chips].sort((a, b) => order(a[0]) - order(b[0])).map(([t, el]) => ({ el, spot: isSpot(t), rank: order(t) })),
    ...marks.map((el) => ({ el, spot: false, rank: 3 })),
  ].sort((a, b) => a.rank - b.rank);
  const placed: Box[] = hudBoxes();
  // A floor spot also keeps off the players' feet and bodies (a tag over a player's head is his own).
  const bodies = bodyBoxes();
  const pad = 2;
  const hit = (q: Box, o: Box) => q.r > o.l - pad && q.l < o.r + pad && q.b > o.t - pad && q.t < o.b + pad;
  let spot = false;
  const hits = (q: Box) => placed.some((o) => hit(q, o)) || (spot && bodies.some((o) => hit(q, o)));
  const inside = (q: Box) => q.l >= K.left + 2 && q.r <= K.right - 2 && q.t >= K.top + 2 && q.b <= K.bottom - 2;
  for (const it of items) {
    const n = nudge.get(it.el) ?? { x: 0, y: 0 };
    const r = boxOf(it.el.querySelector('.tin') ?? it.el);
    const base = { l: r.l - n.x, t: r.t - n.y, r: r.r - n.x, b: r.b - n.y };
    const at = (o: { x: number; y: number }): Box => ({ l: base.l + o.x, t: base.t + o.y, r: base.r + o.x, b: base.b + o.y });
    const free = (o: { x: number; y: number }) => { const q = at(o); return inside(q) && !hits(q); };
    spot = it.spot;
    const steps: Cand[] = it.spot ? SPOT_STEPS : TAG_STEPS;
    // A tag with no room over its player (the scorebug, the court's top edge) goes under his feet, pointing up.
    const who = owner.get(it.el)?.();
    let under: Cand[] = [];
    if (who && !it.spot) {
      const f = world.clientOf(project(who.x, who.y));
      const y = Math.round(f.y + 3 * f.z + 4 * u - base.t);
      under = [0, -1, 1, -2, 2, -3, 3].map((k) => ({ x: k * 3 * u, y, c: 20 * u + Math.abs(k) * 3.3 * u, under: true }));
    }
    const was = (it.el.classList.contains('under') ? under : steps).find((o) => o.x === n.x && (o.under || o.y === n.y));
    let best = [steps.find(free), under.find(free)].filter((o): o is Cand => !!o).sort((a, b) => a.c - b.c)[0];
    if (was && best && was !== best && was.c <= best.c + 9 * u && free(was)) best = was;
    if (!best) {
      // Nowhere free: the least covered place inside the court.
      const score = (o: Cand) => { const q = at(o); return placed.reduce((a, p) => a + overlap(q, p), 0) + (inside(q) ? 0 : 1e6) + o.c; };
      best = steps.reduce((a, o) => (score(o) < score(a) ? o : a), steps[0]);
    }
    if (best.x !== n.x || best.y !== n.y) { it.el.style.translate = best.x || best.y ? `${best.x}px ${best.y}px` : ''; nudge.set(it.el, { x: best.x, y: best.y }); }
    it.el.classList.toggle('under', !!best.under);
    placed.push(at(best));
  }
}

// The panel: who has the ball, then what the selected target offers.
const chanceChip = (o: Opt) => (o.chance === null ? '<em class="ch sure">SURE</em>' : `<em class="ch ${o.chance >= 0.6 ? 'hi' : o.chance >= 0.35 ? 'mid' : 'lo'}">${pct(o.chance)}%</em>`);
function optHTML(o: Opt, k: number, cur = opt) {
  const ch = chanceChip(o);
  const sp = o.sp !== undefined ? ` <i class="tp-sp">&#9733; ${flip() ? DN(o.sp) : N(o.sp)}</i>` : '';
  return `<button class="tp-opt ${k === cur ? 'cur' : ''} ${o.gold ? 'gold' : ''}" data-o="${k}"><span class="to-ic">${vic(o.ic, 22)}</span><span class="to-main"><b>${o.name}${sp}</b><small>${o.line}</small></span><span class="to-odds">${ch}<i class="gain">${o.gain}</i></span></button>`;
}
/** A read: what it stops, what it leaves, and his odds of doing what it stops. */
function readHTML(R: ReadOpt, k: number) {
  const none = !R.ok || R.right <= 0;
  const ch = none ? '<em class="ch off">&ndash;</em>' : `<em class="ch ${R.right >= 0.6 ? 'hi' : R.right >= 0.35 ? 'mid' : 'lo'}">${pct(R.right)}%</em>`;
  const gain = none ? 'NOT HIS IDEA' : `HE ${R.kind === 'shot' ? 'SHOOTS' : R.kind === 'drive' ? 'DRIVES' : 'PASSES'}`;
  const sp = R.sp ? ` <i class="tp-sp">&#9733; ${DN(sim.holder)}</i>` : '';
  return `<button class="tp-opt ${k === opt ? 'cur' : ''}${none ? ' none' : ''}" data-o="${k}"${R.ok ? '' : ' disabled'}><span class="to-ic">${vic(R.ic, 22)}</span><span class="to-main"><b>${R.name}${sp}</b><small>${R.line}</small></span><span class="to-odds">${ch}<i class="gain">${gain}</i></span></button>`;
}
function renderPanel() {
  panel();
  renderPop();
  renderTip();
}
/**
 * One line at the foot of the court, only when it helps: how to play (the first turns), the trap on the ball, and
 * while a play runs that a tap speeds it up.
 */
function renderTip() {
  const el = $('tip');
  let html = '', cls = '';
  if (live && busy && !duel && !flip()) { html = `${pic('next', 16)}<span>Tap to speed up</span>`; cls = 'run'; }
  else if (live && !busy && !flip()) {
    if (sim.trap) { html = `${pic('warn', 16)}<span>Trap! ${sim.trap.turns <= 1 ? 'Pass now or lose the ball' : 'Two on the ball: pass it out'}</span>`; cls = 'bad'; }
    else if (sel === null && poss === 1 && turns >= TURNS - 1) html = '<span>Tap a <b>teammate</b>, the <b>rim</b> or a <b>spot</b> on the floor</span>';
  }
  if (el.dataset.k === cls + html) return;
  el.dataset.k = cls + html;
  el.innerHTML = html;
  el.className = `tb-tip ${cls}${html ? ' show' : ''}`;
}
function panel() {
  if (!sim || !root || BARE) return;
  const h = sim.holder;
  const go = $('pgo') as HTMLButtonElement, bk = $('pback') as HTMLButtonElement;
  if (!live && !busy) {
    // Between balls and on the start screen: nothing to choose.
    $('who').innerHTML = '';
    $('body').innerHTML = '';
    bk.disabled = true; go.disabled = true; go.textContent = 'Pick a play';
    return;
  }
  const tr = flip() ? '' : sim.trap ? `<span class="tw-trap">${vic('warn', 16)} TRAP${sim.trap.turns <= 1 ? ': pass now or lose it' : ': two on the ball'}</span>`
    : sim.trapNext !== null && live && !busy ? `<span class="tw-trap soon">${vic('warn', 16)} TRAP NEXT TURN</span>` : '';
  const turn = `turn ${Math.min(TURNS, TURNS - turns + 1)} of ${TURNS}`;
  $('who').classList.toggle('def', flip());
  $('who').innerHTML = `<span class="tw-ball">${vic('ball', 20)}</span><span class="tw-txt"><b>${N(h)} has the ball</b><small>${flip() ? `You guard him with ${DN(h)} &middot; ${turn}` : `${ROLE[h]} &middot; ${turn}`}</small></span>${tr}`;
  const body = $('body');
  bk.disabled = true;
  if (duel) {
    // A second chance on defense: the play waits for it.
    const D = duel;
    body.innerHTML = `<p class="tp-lead">${D.lead}</p><p class="tp-hint">${D.hint}</p><div class="tp-opts">${D.opts.map((o, k) => optHTML(o, k, D.k)).join('')}</div>`;
    go.disabled = D.k < 0;
    go.innerHTML = D.k >= 0 ? `${vic('play', 16)}<span>${D.opts[D.k].name}</span>` : 'Your second chance';
    return;
  }
  if (!live || busy) {
    body.innerHTML = busy && playing ? `<p class="tp-run"><b>${playing}</b><small>Tap to speed it up</small></p>` : '';
    go.disabled = true;
    go.textContent = busy ? 'Playing...' : 'Pick a play';
    return;
  }
  const T = sel !== null ? tOf(sel) : null;
  if (flip()) {
    // Defense: his two ideas, and our three reads.
    const R = opt >= 0 ? defR[opt] ?? null : null, hp = helperOf(sim);
    body.innerHTML = `<p class="tp-lead">Stop his next move</p>
      <div class="tp-ideas"><span class="ti-lbl">${N(h)} is thinking</span>${defI.map((I) => { const c = ideaChip(I, R); return `<span class="${c.cls} demo">${c.html}</span>`; }).join('')}</div>
      <div class="tp-opts">${defR.map((x, k) => readHTML(x, k)).join('')}</div>
      <p class="tp-hint">${sim.dead ? 'He picked up his dribble: <b>no drive</b> this turn. ' : ''}Your other two stay with their man.${hp !== undefined ? ` If he gets past you, <b>${DN(hp)}</b> helps.` : ''}</p>`;
    go.disabled = !R;
    go.innerHTML = R ? `${vic('play', 16)}<span>${R.name}</span>` : 'Pick your defense';
    return;
  }
  if (!T) {
    // The legend uses this turn's own tags: what you see here is what is over the court.
    const tag = (X: Target | undefined) => (X ? `<span class="${chipCls(X)} demo">${chipHTML(X)}</span>` : '');
    const mates = targets.filter((X) => typeof X.t === 'number');
    const rim = targets.find((X) => X.t === 'rim'), me = targets.find((X) => X.t === 'self');
    body.innerHTML = `<p class="tp-lead">Choose on the court</p><ul class="tp-legend">
      <li><span class="tp-tags">${mates.map(tag).join('')}</span><span>Tap a <b>teammate</b> to pass to him (or run a play with him).</span></li>
      <li><span class="tp-tags">${tag(rim)}</span><span>Tap the <b>rim</b> to shoot.</span></li>
      <li><span class="tp-tags">${tag(me)}</span><span>Tap <b>${N(h)}</b> to fake or hold the ball.</span></li>
      <li><span class="tp-tags">${targets.filter((X) => isSpot(X.t)).slice(0, 3).map(tag).join('')}</span><span>Tap a <b>spot on the floor</b> to drive there.</span></li></ul>`;
    go.disabled = true;
    go.textContent = 'Pick a play';
    return;
  }
  const o = T.opts[opt];
  const then = ghost && o && ghost.notes.length && ghost.notes[0] !== 'nobody moves' ? `<p class="tp-then"><em>Then</em> ${ghost.notes.join(' &middot; ')}</p>` : '';
  body.innerHTML = `<p class="tp-title">${T.title}</p>${T.why ? `<p class="tp-why">${T.why}</p>` : ''}${T.hint ? `<p class="tp-hint">${T.hint}</p>` : ''}<div class="tp-opts">${T.opts.map((x, k) => optHTML(x, k)).join('')}</div>${then}`;
  bk.disabled = false;
  go.disabled = !o;
  go.innerHTML = o ? `${vic('play', 16)}<span>${o.name}</span>` : 'No play';
}

/**
 * The selected target's plays, in a window on the court by its tag (the only place the plays are shown): each with
 * its odds and what it gets you, what the one shown does, and a Play button. Mouse: hovering a play shows it on the
 * court, a click plays it. Touch: the first tap shows it, the second (or Play) plays it.
 */
let popKey = '';
function renderPop() {
  const el = $('pop');
  const T = live && !busy && !flip() && !duel && sel !== null ? tOf(sel) : null;
  if (!T) { el.classList.remove('show'); popKey = ''; return; }
  const o = T.opts[opt];
  const rows = T.opts.map((x, k) => `<button class="pp-opt${k === opt ? ' cur' : ''}${x.gold ? ' gold' : ''}" data-o="${k}" role="menuitem"><span class="pp-ic">${pic(x.ic, 16)}</span><b class="pp-name">${x.name}${x.sp !== undefined ? ' <i class="pp-sp">&#9733;</i>' : ''}</b><span class="pp-odds">${chanceChip(x)}<i class="gain">${x.gain}</i></span></button>`).join('');
  const html = `<p class="pp-head">${T.title}</p>${rows ? `<div class="pp-rows">${rows}</div>` : `<p class="pp-why">${T.why || 'Nothing to do here.'}</p>`}${o ? `<p class="pp-line">${o.line}</p>` : ''}${T.hint ? `<p class="pp-hint">${T.hint}</p>` : ''}${o ? `<button class="pp-play">${pic('play', 16)}<span>Play</span></button>` : ''}`;
  if (html !== popKey) { el.innerHTML = html; popKey = html; }
  el.className = `tb-pop show ${T.tone}`;
  placePop();
}
type Box = { l: number; t: number; r: number; b: number };
const boxOf = (el: Element): Box => { const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
const overlap = (a: Box, b: Box) => Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t));
/** What sits over the court for good: the scorebug, the combo and the way back. */
const hudBoxes = (): Box[] => (BARE ? [...root.querySelectorAll('.tsb, .sb-combo:not(:empty), .th-back')].map(boxOf) : []);
/** The six players on screen (their sprite, feet to head). */
const bodyBoxes = (): Box[] => ents.map((e) => {
  const f = world.clientOf(project(e.x, e.y)), w = 9 * f.z, h = 30 * f.z;
  return { l: f.x - w, r: f.x + w, t: f.y - h, b: f.y + 2 * f.z };
});
/** The interface's pixel in CSS px. */
const uPx = () => parseFloat(root.style.getPropertyValue('--u')) || 2;
/**
 * The window goes where it covers the least: of the selected player (or spot, or rim) above all, then of the
 * scorebug, then of the other tags; beside the tag first, then above or below it, inside the court. It follows the
 * tag as the camera moves (called every frame). On a narrow court it docks along the edge away from the tag.
 */
function placePop() {
  const el = $('pop');
  if (!el.classList.contains('show') || sel === null) return;
  const chip = chips.get(sel);
  if (!chip) return;
  const R = root.getBoundingClientRect(), K = world.canvas.getBoundingClientRect();
  const c = boxOf(chip.querySelector('.tin') ?? chip);
  const m = 6, gap = 3 * uPx() + 4;
  const cx = (c.l + c.r) / 2, cy = (c.t + c.b) / 2;
  const hudB = hudBoxes();
  const dock = K.width < 400;
  const dw = `${Math.round(K.width - 2 * m)}px`;
  if (el.style.width !== (dock ? dw : '')) el.style.width = dock ? dw : '';
  const w = el.offsetWidth, h = el.offsetHeight;
  const put = (x: number, y: number, side: string) => {
    el.style.transform = `translate(${Math.round(x - R.left)}px, ${Math.round(y - R.top)}px)`;
    el.dataset.side = side;
    el.style.setProperty('--ay', `${Math.round(Math.min(h - 12, Math.max(12, cy - y)))}px`);
    el.style.setProperty('--ax', `${Math.round(Math.min(w - 12, Math.max(12, cx - x)))}px`);
  };
  if (dock) {
    const top = Math.max(K.top + m, ...hudB.map((b) => b.b + m));
    put(K.left + m, cy > (top + K.bottom) / 2 ? top : K.bottom - m - h, 'd');
    return;
  }
  // The selected thing itself: the tag and the player under it (or the floor spot, or the rim under its tag).
  const k = K.width / VIEW_W;
  const own: Box = isSpot(sel) ? c : { l: Math.min(c.l, cx - 10 * k), r: Math.max(c.r, cx + 10 * k), t: c.t, b: c.b + (sel === 'rim' ? 16 : 34) * k };
  // The other tags (the floor spots count four times over when the ball handler is chosen: they are his drives).
  const others = [...chips].filter(([t]) => t !== sel).map(([t, e]) => ({ ...boxOf(e.querySelector('.tin') ?? e), w: sel === 'self' && isSpot(t) ? 4 : 1 }));
  const bodies = bodyBoxes();
  const inY = (y: number) => Math.min(Math.max(y, K.top + m), K.bottom - m - h);
  const inX = (x: number) => Math.min(Math.max(x, K.left + m), K.right - m - w);
  type Q = { x: number; y: number; side: string };
  const cands: Q[] = [];
  const me = chips.get('self');
  const mx = me ? (boxOf(me).l + boxOf(me).r) / 2 : cx;
  const rightFirst = sel === 'self' || !me ? cx < (K.left + K.right) / 2 : mx < cx;
  for (const side of rightFirst ? ['r', 'l'] : ['l', 'r']) {
    const x = side === 'r' ? own.r + gap : own.l - gap - w;
    for (const y of [cy - h / 2, c.t - h * 0.25, own.b - h * 0.75]) cands.push({ x, y: inY(y), side });
  }
  for (const x of [cx - w / 2, c.l - w + 32, c.r - 32]) cands.push({ x: inX(x), y: c.t - gap - h, side: 'b' });
  for (const x of [cx - w / 2, c.l - w + 32, c.r - 32]) cands.push({ x: inX(x), y: own.b + gap, side: 't' });
  const fits = (q: Q) => q.x >= K.left + m && q.x + w <= K.right - m && q.y >= K.top + m && q.y + h <= K.bottom - m;
  const cost = (q: Q, k2: number) => {
    const b = { l: q.x, t: q.y, r: q.x + w, b: q.y + h };
    return 8 * overlap(b, own) + 3 * hudB.reduce((a, o) => a + overlap(b, o), 0) + others.reduce((a, o) => a + o.w * overlap(b, o), 0) + 2 * bodies.reduce((a, o) => a + overlap(b, o), 0) + (fits(q) ? 0 : 1e7) + k2 * 60;
  };
  let q = cands.map((x, k2) => ({ x, v: cost(x, k2) })).sort((a, b) => a.v - b.v)[0].x;
  // No room on the court: kept on the screen.
  if (!fits(q)) q = { ...q, x: Math.min(Math.max(q.x, R.left + m), R.right - m - w), y: Math.min(Math.max(q.y, R.top + m), R.bottom - m - h) };
  put(q.x, q.y, q.side);
}
function bindPop() {
  const el = $('pop');
  el.addEventListener('pointerdown', (e) => { e.stopPropagation(); unlockAudio(); });
  el.addEventListener('click', (e) => {
    if (!live || busy || flip()) return;
    const t = e.target as HTMLElement;
    if (t.closest('.pp-play')) { run(sel !== null ? tOf(sel)?.opts[opt] : undefined); return; }
    const b = t.closest<HTMLElement>('.pp-opt');
    if (b) pickOpt(+b.dataset.o!);
  });
  el.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse' || !live || busy || flip()) return;
    const b = (e.target as HTMLElement).closest<HTMLElement>('.pp-opt');
    if (!b || +b.dataset.o! === opt) return;
    opt = +b.dataset.o!;
    show();
  });
}
/** Show the state: tags, panel, the play drawn on the court (the hovered target's first one, else the selected one). */
function show(quiet = false) {
  if (flip()) { showDef(quiet); return; }
  const T = sel !== null ? tOf(sel) : null;
  const pv = hoverT !== null && hoverT !== sel ? tOf(hoverT)?.opts[0] : T?.opts[opt];
  preview(pv);
  drawPreview(pv?.act);
  for (const [t, el] of chips) {
    el.classList.toggle('sel', t === sel);
    el.classList.toggle('hov', t === hoverT && t !== sel);
    el.classList.toggle('dim', sel !== null && t !== sel && t !== hoverT && !(sel === 'self' && isSpot(t)));
  }
  renderPanel();
  if (pv && (sel !== null || hoverT !== null)) world.frame(playPts(pv.act, ghost), 2, 14, true);
  if (!quiet) sfx.tick();
}
/** Defense: the read under the mouse, else the selected one (-1: none). */
let hovR = -1;
/** Defense: the read shown colors the idea it covers and moves our man on the court. */
function showDef(quiet = false) {
  const k = hovR >= 0 ? hovR : opt;
  const R = k >= 0 ? defR[k] ?? null : null;
  drawDefense(R);
  for (const I of defI) {
    const el = chips.get(I.at);
    if (!el) continue;
    const c = ideaChip(I, R);
    if (el.dataset.k !== c.cls + c.html) { el.className = c.cls; el.innerHTML = c.html; el.dataset.k = c.cls + c.html; }
  }
  renderPanel();
  if (!quiet) sfx.tick();
}
/** Defense: the first tap on a read shows it, the second plays it. */
function pickRead(k: number) {
  if (!live || busy || !flip()) return;
  const R = defR[k];
  if (!R?.ok) { sfx.bad(); return; }
  if (k === opt) { runRead(k); return; }
  opt = k; hovR = -1;
  showDef();
}
function hoverRead(k: number) {
  if (hovR === k) return;
  hovR = k;
  if (live && !busy && flip()) showDef(true);
}
function renderMenu() {
  if (!live || busy) {
    ghost = null; hoverT = null;
    world?.clearPreview();
    world?.unpinAll();
    chips.clear();
    renderPanel();
    return;
  }
  buildTargets();
  if (sel !== null && !tOf(sel)) sel = null;
  placeChips();
  if (freshTurn) { freshTurn = false; camTurn(); }
  show(true);
}
function run(o: Opt | undefined) {
  if (!o?.act) { sfx.bad(); return; }
  sfx.tap();
  playing = o.name;
  play(o.act);
}
/** A tap on a target: the first selects it (its plays in the panel), the second runs the play shown. */
function tapTarget(t: Tgt) {
  if (!live || busy) return;
  if (sel === t) { run(tOf(t)?.opts[opt]); return; }
  sel = t; opt = 0; hoverT = null;
  show();
}
function hoverOn(t: Tgt | null) {
  if (hoverT === t) return;
  hoverT = t;
  if (world) world.canvas.style.cursor = t !== null ? 'pointer' : '';
  if (live && !busy) show(true);
}
function pickOpt(k: number) {
  const T = sel !== null ? tOf(sel) : null;
  if (!T?.opts[k]) return;
  if (k === opt) { run(T.opts[k]); return; }
  opt = k;
  show();
}
function back() {
  if (flip()) { if (opt < 0) return; sfx.tick(); opt = -1; show(true); return; }
  if (sel === null) return;
  sfx.tick(); sel = null; opt = 0; show(true);
}
function bindWindow() {
  const win = $('win');
  win.addEventListener('pointerdown', () => { unlockAudio(); if (live && busy && !duel) hurry = true; }, { capture: true });
  win.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    if (duel) {
      if (t.closest('#pgo')) { if (duel.k >= 0) duelPick(duel.k); return; }
      const b = t.closest<HTMLElement>('.tp-opt');
      if (b) duelPick(+b.dataset.o!);
      return;
    }
    if (!live || busy) return;
    if (t.closest('#pback')) { back(); return; }
    if (t.closest('#pgo')) { if (flip()) { if (opt >= 0) runRead(opt); } else run(sel !== null ? tOf(sel)?.opts[opt] : undefined); return; }
    const b = t.closest<HTMLElement>('.tp-opt');
    if (b) { if (flip()) pickRead(+b.dataset.o!); else pickOpt(+b.dataset.o!); }
  });
  // Mouse: hovering a play shows it, a click runs it. Touch: the first tap shows it, the second runs it.
  win.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse') return;
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('.tp-opt');
    if (!b || b.disabled) return;
    const k = +b.dataset.o!;
    if (duel) { if (duel.k !== k) { duel.k = k; renderPanel(); } return; }
    if (!live || busy || k === opt) return;
    opt = k; hovR = -1;
    show();
  });
  addEventListener('keydown', (e) => {
    // A second chance on defense: the arrows pick it, Enter plays it.
    if (duel) {
      const n = duel.opts.length, fwd = e.key === 'ArrowDown' || e.key === 'ArrowRight';
      if (fwd || e.key === 'ArrowUp' || e.key === 'ArrowLeft') { e.preventDefault(); duel.k = duel.k < 0 ? 0 : (duel.k + (fwd ? 1 : n - 1)) % n; sfx.tick(); renderPanel(); }
      else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (duel.k >= 0) duelPick(duel.k); else { duel.k = 0; renderPanel(); } }
      return;
    }
    // While a play runs, any key hurries it.
    if (live && busy) { if (!e.repeat) hurry = true; return; }
    if (!live) return;
    if (flip()) {
      // Defense: the arrows (or Tab) go through the reads, Enter plays the one shown.
      const ok = defR.map((R, k) => (R.ok ? k : -1)).filter((k) => k >= 0), at = ok.indexOf(opt);
      const fwd = e.key === 'ArrowDown' || e.key === 'ArrowRight' || (e.key === 'Tab' && !e.shiftKey);
      if (fwd || e.key === 'ArrowUp' || e.key === 'ArrowLeft' || e.key === 'Tab') { e.preventDefault(); opt = ok[at < 0 ? (fwd ? 0 : ok.length - 1) : (at + (fwd ? 1 : ok.length - 1)) % ok.length]; hovR = -1; show(); }
      else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (opt >= 0) runRead(opt); else { opt = ok[0]; show(); } }
      else if (e.key === 'Escape' || e.key === 'Backspace') { e.preventDefault(); back(); }
      return;
    }
    const order = targets.map((T) => T.t);
    const k = sel === null ? -1 : order.indexOf(sel);
    const n = sel !== null ? tOf(sel)?.opts.length ?? 0 : 0;
    if (e.key === 'ArrowRight' || (e.key === 'Tab' && !e.shiftKey)) { e.preventDefault(); sel = order[(k + 1) % order.length]; opt = 0; show(); }
    else if (e.key === 'ArrowLeft' || (e.key === 'Tab' && e.shiftKey)) { e.preventDefault(); sel = order[k < 0 ? order.length - 1 : (k - 1 + order.length) % order.length]; opt = 0; show(); }
    else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && n) { e.preventDefault(); opt = (opt + (e.key === 'ArrowDown' ? 1 : n - 1)) % n; show(); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (sel === null) { sel = order[0]; opt = 0; show(); } else run(tOf(sel)?.opts[opt]); }
    else if (e.key === 'Escape' || e.key === 'Backspace') { e.preventDefault(); back(); }
  });
}

// The court: a tap on a player or the rim is a tap on its tag; hovering one shows its first play.
function pickTarget(e: PointerEvent): Tgt | null {
  const q = world.pickScreen(e.clientX, e.clientY);
  if (!q || !sim) return null;
  let best: Tgt | null = null, bd = 18;
  for (const i of TEAM) {
    const p = project(att(i).x, att(i).y);
    const d = Math.hypot(p.x - q.x, p.y - 14 - q.y);
    if (d < bd) { bd = d; best = i === sim.holder ? 'self' : i; }
  }
  for (const T of targets) {
    if (!isSpot(T.t)) continue;
    const z = spotOf(T.t), p = project(z.x, z.y);
    const d = Math.hypot(p.x - q.x, p.y - q.y);
    if (d < Math.min(bd, 11)) { bd = d; best = T.t; }
  }
  const r = world.screenOf(H.x, H.y, 3.05);
  if (Math.hypot(r.x - q.x, r.y - q.y) < Math.min(bd, 16)) best = 'rim';
  return best;
}
/** Defense: a tap on the court reads what is there: the rim or the ball handler (his shot), the man he would pass to, the spot he would drive to. */
function readAt(e: PointerEvent): number {
  const q = world.pickScreen(e.clientX, e.clientY);
  if (!q || !sim) return -1;
  let best = -1, bd = 99;
  const near = (p: { x: number; y: number }, k: number, r: number) => { const d = Math.hypot(p.x - q.x, p.y - q.y); if (d < r && d < bd) { bd = d; best = k; } };
  const h = project(att(sim.holder).x, att(sim.holder).y);
  near({ x: h.x, y: h.y - 14 }, 0, 18);
  const jp = defR[2];
  if (jp?.ok) { const p = project(att(jp.to).x, att(jp.to).y); near({ x: p.x, y: p.y - 14 }, 2, 18); }
  const dr = defI.find((I) => I.kind === 'drive')?.act;
  if (dr?.k === 'drive' && dr.to) near(project(dr.to.x, dr.to.y), 1, 14);
  near(world.screenOf(H.x, H.y, 3.05), 0, 16);
  return best;
}
function onCourtDown(e: PointerEvent) {
  unlockAudio();
  if (duel) return;
  // A tap while a play runs hurries it.
  if (live && busy) { hurry = true; return; }
  if (!live) return;
  if (flip()) { const k = readAt(e); if (k >= 0) pickRead(k); return; }
  const t = pickTarget(e);
  if (t !== null) tapTarget(t);
  else if (sel !== null) back();
}
function onCourtMove(e: PointerEvent) {
  if (!live || busy || e.pointerType !== 'mouse') return;
  if (flip()) { const k = readAt(e); world.canvas.style.cursor = k >= 0 ? 'pointer' : ''; hoverRead(k); return; }
  hoverOn(pickTarget(e));
}

// ---------------------------------------------------------------- playing a turn
// Every action is staged in three beats, like the dunk: its NAME (a banner; gifts add letterbox bars and speed
// lines), the action with its own pack animation, and an IMPACT on its decisive frame (a word over the player who
// decided it, slow motion or a hold, dust, sound). The rules do not change: the staging only shows what the
// simulation already decided. The combo heats every action up: x2 the ball streaks, x3 it burns and runners leave
// afterimages, x4 the ball handler is on fire.
const ORANGE = '#ffb02e';
/** The rival's color (its banners on defense). */
const FOE_C = FOE.color;
/** Sounds from our side: a rival basket sounds bad, a stop sounds good. */
const goodFx = (): void => (flip() ? sfx.bad() : sfx.good());
const badFx = (): void => (flip() ? sfx.good() : sfx.bad());
function say(text: string, color = GOLD, sub = '') {
  // The words are the attack's: on defense what is bad for them is good for us.
  if (flip()) color = color === BAD ? GOOD : color === GOOD ? BAD : color;
  const b = $('banner');
  // Long names shrink to fit the court on one line.
  const n = Math.max(8, text.replace(/&[a-z]+;/g, 'x').length);
  b.innerHTML = `<div class="bn-main" style="--c:${color};--n:${n}">${text}</div>${sub ? `<div class="bn-sub" style="--c:${color}">${sub}</div>` : ''}`;
  b.classList.remove('show');
  void b.offsetWidth;
  b.classList.add('show');
  clearTimeout(sayT);
  sayT = window.setTimeout(() => b.classList.remove('show'), 1300);
}
let sayT = 0;
/** A gift (special move): its name, letterbox bars and speed lines for a moment. */
function gift(word: string, at: P) {
  say(word, ORANGE);
  sfx.duel();
  if (!fxOn()) return;
  world.cinematic(at.x, at.y, 1, 0.9);
  world.cutInLines(0.45);
  later(0.9, () => world.endCinematic());
}
/** The decisive frame of an action: a word over the player who decided it (ANKLES!, SCREEN!, THREADED!...). */
function hitWord(e: P, word: string, tone: 'gold' | 'bad' | 'good' = 'gold', ours = false) {
  if (flip() && !ours) tone = tone === 'bad' ? 'good' : tone === 'good' ? 'bad' : tone;
  world.callout(w3(e.x, e.y, 2.6), word, `hit ${tone}${world.reduce ? ' calm' : ''}`, 1.0);
}
/** The combo's heat on the ball: x2 a light streak, x3 and up it burns. */
function heatTrail() {
  if (combo >= 3) world.ballTrail('fire');
  else if (combo >= 2) world.ballTrail('wind', false);
  else world.ballTrail(null);
}
/** The combo's heat on a player: x3 afterimages, x4 and up flames at his feet. */
function heatAura(i: number, dur: number) {
  if (combo >= 4) world.aura(wi(i), 'fire', dur);
  else if (combo >= 3) world.aura(wi(i), 'fire', dur, false);
}
/** The combo goes up on the catch: a bigger word and a higher note every pass in a row. */
function comboUp(i: number) {
  if (combo < 2) return;
  const w = combo >= 5 ? 'UNSTOPPABLE' : combo >= 4 ? 'ON FIRE' : combo >= 3 ? 'HEATING UP' : '';
  say(`x${combo}`, combo >= 4 ? ORANGE : GOLD, w);
  pxsfx.combo(combo);
  heatAura(i, 1.4);
  if (combo >= 4) { world.cheer(0.6); world.burst(att(i).x, att(i).y, 1.2, 'fire', 0.4); }
}
function give(i: number) { carrier = att(i); flight = null; loose = null; }
/** The defender nearest the pass line reaches for it as it goes by: a near miss plays in slow motion. */
function reachFor(from: P, to: P, dur: number) {
  const L = dist(from, to) || 1;
  let best: { d: number; f: number; gap: number; px: number; py: number } | null = null;
  for (let d = 0; d < 3; d++) {
    const q = sim.def[d];
    const t = ((q.x - from.x) * (to.x - from.x) + (q.y - from.y) * (to.y - from.y)) / L;
    if (t < 0.8 || t > L - 0.8) continue;
    const px = from.x + ((to.x - from.x) * t) / L, py = from.y + ((to.y - from.y) * t) / L;
    const gap = Math.hypot(q.x - px, q.y - py);
    if (gap < 2.4 && (!best || gap < best.gap)) best = { d, f: t / L, gap, px, py };
  }
  if (!best) return;
  const { d, f, gap, px, py } = best;
  const e = dfn(d);
  const at = f * dur;
  later(Math.max(0, at - 0.12), () => { faceTo(e, px, py); playAnim(e, 'Steal', 45); });
  later(at, () => {
    world.puff(px, py, 1.2, 'wind', 6);
    if (gap < 1.6) { slowMo(0.4); hitWord(e, 'THREADED!'); pxsfx.ooh(); }
  });
}
/** Throw the ball: the passer's move, a whoosh, the combo's trail, and the nearest defender reaching for it. */
function passBall(from: number, to: P, lob: boolean, then: () => void, look = true) {
  const fr = att(from);
  faceTo(fr, to.x, to.y);
  // A no-look pass: he looks the other way as he throws it.
  if (!look) fr.face += Math.PI;
  playAnim(fr, lob ? 'Free_Throw' : 'Jab', 60);
  const d = dist(fr, to);
  const dur = lob ? Math.max(0.35, d / 12) : Math.max(0.25, d / 18);
  heatTrail();
  pxsfx.whoosh();
  if (!lob) reachFor(fr, to, dur);
  throwTo(new ArcCurve(hand(fr, 1.3), v3(to, lob ? 2.6 : 1.2), lob ? 1.8 : 0.3), dur).then(() => { world.ballTrail(null); then(); });
}
/** Every move a player can open a drive with: its pack animation and its name. */
const HANDLES: [string, string][][] = [
  [['Crossover', 'CROSSOVER'], ['Between', 'BETWEEN THE LEGS'], ['Behind_Back', 'BEHIND THE BACK']],
  [['Hesi', 'HESI'], ['Side_Step', 'EURO STEP'], ['Crossover', 'CROSSOVER']],
  [['Crossover', 'CROSSOVER'], ['Hesi', 'HESI'], ['Side_Step', 'EURO STEP']],
];
const pick = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];
/** Play one turn. `staged`: our defense already showed the drive's first step (1), and that our man is beaten (2). */
async function play(a: Act, staged = 0) {
  const framed = playPts(a, ghost);
  busy = true;
  hurry = false; slow = 0;
  renderMenu();
  world.frame(framed, 2, 14);
  freshTurn = true;
  const s = sim;
  // Out of a trap the pass can be picked off.
  if ((a.k === 'pass' || a.k === 'oop') && s.trap && rnd(s) >= TRAP_PASS) { await pickedOff(s.trap.d, a.to); return; }
  if (a.k === 'shoot') { await shoot(a.stepBack); return; }
  if (a.k === 'dunk') { await slam(s.holder, false); return; }
  if (a.k === 'oop') { combo += 1; hud(); await slam(a.to, true); return; }
  if (a.k === 'drive' && a.how === 'plain' && a.ok === undefined) a = { ...a, ok: rnd(s) < driveChance(s, a.to) };
  const from = s.holder;
  const hp = { ...s.off[from] };
  const before = s.mv.map((m) => m.to);
  applyAct(s, a);
  // Runners who start a cut this beat streak to the rim (afterimages).
  for (const i of TEAM) if (i !== s.holder && isRim(s.mv[i].to) && s.mv[i].to !== before[i]) { world.aura(wi(i), 'wind', 0.9, false); pxsfx.squeak(); }
  if (a.k === 'pass' && a.how !== 'lead') {
    combo += 1; hud();
    const to = a.to;
    if (a.how === 'noLook') { gift('NO-LOOK!', hp); later(0.05, () => slowMo(0.4)); }
    if (a.how === 'juke') {
      // He fakes his man first (the man is left dazed), then the ball goes to where he steps.
      gift('JUKE!', s.off[to]);
      const r = att(to);
      playAnim(r, 'Crossover', 55);
      dazed[to] = 1.0;
      world.puff(dfn(to).x, dfn(to).y, 0.1, 'wind', 8);
      later(0.15, () => hitWord(dfn(to), 'JUKED!'));
    }
    const tgt = a.how === 'juke' ? s.mv[to].to ?? s.off[to] : s.off[to];
    passBall(from, tgt, false, () => { give(to); world.puff(tgt.x, tgt.y, 1.2, 'spark', combo >= 3 ? 10 : 5); comboUp(to); }, a.how !== 'noLook');
  }
  if (a.k === 'pass' && a.how === 'lead') {
    combo += 1; hud();
    gift('LEAD LOB!', hp);
    world.aura(wi(a.to), 'wind', 1.0, false);
    const g = clone(sim); runBeat(g);
    passBall(from, g.off[a.to], true, () => { flight = null; });
  }
  if (a.k === 'drive') {
    const e = att(from), hd = dfn(from);
    const goal = s.mv[from].to ?? hp;
    if (a.how === 'pnr') {
      // The screen: the big man runs into the defender (a thud, dust, a hold), then the handler is gone.
      gift('PICK &amp; ROLL', hp);
      playAnim(e, 'Hesi', 60);
      const spot = s.mv[C].to ?? s.off[C];
      const tScreen = Math.min(0.85, dist(s.off[C], spot) / (RUN + 3));
      later(tScreen, () => {
        world.hitStop(0.1); world.shake = 0.3;
        world.puff(spot.x, spot.y, 0.3, 'dust', 14);
        pxsfx.thud(); sfx.clash();
        hitWord(att(C), 'SCREEN!');
        dazed[from] = 1.3;
        playAnim(e, 'Crossover', 55);
        world.aura(wi(from), 'wind', 0.8, false);
        heatAura(from, 0.8);
      });
    } else {
      if (staged < 1) {
        const [tag, name] = pick(HANDLES[from]);
        say(name, LIGHT);
        playAnim(e, tag, 55);
        pxsfx.squeak();
      }
      const ok = s.drive?.ok;
      const help = s.help?.d;
      if (ok && !s.drive?.hard) {
        // Across or away from the rim: just the handle, his man goes with him.
      } else if (ok) {
        // Beaten: the defender is left dazed, dust where he stood, a moment of slow motion.
        if (staged < 2) later(0.3, () => {
          dazed[from] = 1.1;
          world.puff(hd.x, hd.y, 0.1, 'dust', 12);
          world.aura(wi(from), 'wind', 0.8, false);
          heatAura(from, 0.8);
          slowMo(0.45);
          world.shake = 0.15;
          hitWord(hd, 'ANKLES!');
          pxsfx.ooh(); pxsfx.squeak();
        });
        if (help !== undefined) later(0.65, () => { hitWord(dfn(help), 'HELP!', 'bad'); sfx.whistle(); });
      } else {
        // Stopped: the bodies meet (a thud and a hold), the defender stands tall.
        const tHit = Math.min(0.5, dist(hp, goal) / (RUN + 0.8));
        later(tHit, () => {
          world.hitStop(0.09); world.shake = 0.3;
          world.puff((e.x + hd.x) / 2, (e.y + hd.y) / 2, 0.2, 'dust', 12);
          pxsfx.thud(); badFx();
          faceTo(hd, e.x, e.y); playAnim(hd, 'Block_2', 60);
          playAnim(e, 'Jab', 70);
          hitWord(hd, 'WALL!', 'bad');
          say('STOPPED!', BAD);
        });
      }
    }
  }
  if (a.k === 'hold' && a.how === 'fake') {
    // The fake drive: a hesitation, and his man bites (backs off).
    say('FAKE!', LIGHT);
    playAnim(att(from), 'Hesi', 60);
    later(0.25, () => { world.puff(dfn(from).x, dfn(from).y, 0.1, 'wind', 8); hitWord(dfn(from), 'BITES!'); slowMo(0.35); pxsfx.ooh(); });
  }
  if (a.k === 'hold' && a.how === 'fakePass' && a.to !== undefined) {
    // The pass fake: his man jumps the lane for nothing and the cutter goes behind him.
    const to = a.to;
    say('PASS FAKE!', LIGHT);
    const e = att(from);
    faceTo(e, att(to).x, att(to).y);
    playAnim(e, 'Jab', 70);
    later(0.2, () => {
      const md = dfn(to);
      faceTo(md, (e.x + md.x) / 2, (e.y + md.y) / 2);
      playAnim(md, 'Steal', 50);
      hitWord(md, 'BITES!');
      slowMo(0.35);
      pxsfx.ooh();
    });
  }
  if (a.k === 'hold' && a.how === 'motion') playAnim(att(from), 'Pocket_Dribble', 70);
  await beat();
  if (a.k === 'pass' && a.how === 'lead') { await slam(a.to, false, true); return; }
  if (a.k === 'pass' && carrier !== att(a.to)) give(a.to);
  if (s.drive) {
    if (s.drive.ok && s.help) say('HELP COMES!', GOLD);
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
  hud();
  if (turns <= 0) { await end('SHOT CLOCK!'); return; }
  newTurn();
  busy = false;
  sel = null; opt = flip() ? -1 : 0; hovR = -1;
  renderMenu();
}
function newTurn() {
  const s = sim;
  s.help = null;
  if (!flip()) {
    // The trap announced last turn comes now (if its man can still get to the ball).
    const d = s.trapNext;
    s.trapNext = null;
    if (d !== null && !s.trap && d !== s.holder && dist(s.def[d], s.off[s.holder]) < 7) { s.trap = { d, turns: 2 }; sfx.whistle(); say('TRAP!', BAD); }
    // The rival's defense decides: now and then a man will leave his own to trap the ball, and you see it coming.
    else if (!s.trap && turns > 2 && rnd(s) < 0.28) {
      const cands = TEAM.filter((k) => k !== s.holder && s.frozen[k] <= s.t && dist(s.def[k], s.off[s.holder]) < 7);
      if (cands.length) s.trapNext = cands[Math.floor(rnd(s) * cands.length)];
    }
  }
  pickMotion(s);
}
/** Our read, then his move: one of his ideas, by the odds the court showed. */
async function runRead(k: number) {
  const R = defR[k];
  if (!R?.ok || !live || busy) { sfx.bad(); return; }
  const s = sim, h = s.holder;
  sfx.tap();
  playing = R.name;
  s.dead = false;
  let x = rnd(s), idea = defI[defI.length - 1];
  for (const c of defI) { if (x < c.p) { idea = c; break; } x -= c.p; }
  busy = true; hurry = false; slow = 0;
  freshTurn = true;
  renderMenu();
  // Our man moves first: a word over him.
  applyRead(s, R.r, R.to);
  const me = dfn(h);
  faceTo(me, R.to >= 0 ? (att(h).x + att(R.to).x) / 2 : att(h).x, R.to >= 0 ? (att(h).y + att(R.to).y) / 2 : att(h).y);
  playAnim(me, R.r === 'jump' ? 'Steal' : 'Slide', 60);
  hitWord(me, READ_WORD[R.r], 'good', true);
  pxsfx.squeak();
  world.frame([...duelPts(), ...(R.to >= 0 ? pts(s.off[R.to]) : []), ...(idea.kind === 'shot' ? rimPts() : [])], 2, 14);
  await wait(0.5);
  const a = idea.act;
  if (a.k === 'drive') { await driveDuel(R.r === 'cut', a); return; }
  if ((a.k === 'pass' || a.k === 'oop') && R.r === 'jump' && R.to === a.to && rnd(s) < STEAL_K(h, a)) { await pickedOff(h, a.to); return; }
  if (a.k === 'dunk' && R.r === 'contest') { await contested(h); return; }
  await play(a);
}
/** A second chance on defense: the play waits for it (the panel lists its options). */
let duel: { lead: string; hint: string; opts: Opt[]; k: number; res: (k: number) => void } | null = null;
function askDuel(lead: string, hint: string, opts: Opt[]): Promise<number> {
  hurry = false; slow = 0;
  sfx.duel();
  return new Promise((res) => { duel = { lead, hint, opts, k: -1, res }; renderPanel(); });
}
/** The first tap on a second chance shows it, the second plays it. */
function duelPick(k: number) {
  const D = duel;
  if (!D?.opts[k]) return;
  if (D.k !== k) { D.k = k; sfx.tick(); renderPanel(); return; }
  duel = null;
  sfx.tap();
  playing = D.opts[k].name;
  renderPanel();
  D.res(k);
}
/** His drive, in two times: how our man meets it (in front of him, or beaten), then our second chance. */
async function driveDuel(front: boolean, a: Extract<Act, { k: 'drive' }>) {
  const s = sim, h = s.holder, e = att(h), me = dfn(h), hp = helperOf(s);
  const [tag, name] = pick(HANDLES[h]);
  say(name, LIGHT);
  playAnim(e, tag, 55);
  pxsfx.squeak();
  world.frame([...duelPts(), ...rimPts()], 2, 14);
  await wait(0.35);
  // The first step, in the sim too (the rest of the drive starts from there): he goes at our man, who slides into his
  // way, or he bursts by him.
  const fx = s.off[h].x, fy = s.off[h].y, goal = a.to ?? rimGoal(s.off[h]);
  const l = Math.hypot(goal.x - fx, goal.y - fy) || 1, ux = (goal.x - fx) / l, uy = (goal.y - fy) / l;
  const put = (en: Ent, p: P, x: number, y: number, dur: number) => { p.x = clampX(x); p.y = clampY(y); glide(en, p.x, p.y, dur); };
  if (front) {
    const k1 = Math.min(0.8, l * 0.25);
    put(e, s.off[h], fx + ux * k1, fy + uy * k1, 0.3);
    put(me, s.def[h], fx + ux * (k1 + 1.0), fy + uy * (k1 + 1.0), 0.25);
  } else put(e, s.off[h], fx + ux * Math.min(2.4, l * 0.5), fy + uy * Math.min(2.4, l * 0.5), 0.35);
  await wait(0.3);
  if (front) {
    faceTo(me, e.x, e.y);
    playAnim(me, 'Slide', 60);
    hitWord(me, 'IN FRONT!', 'good', true);
    sfx.clash();
  } else {
    dazed[h] = 1.6;
    world.puff(me.x, me.y, 0.1, 'dust', 12);
    world.aura(wi(h), 'wind', 0.8, false);
    slowMo(0.4);
    world.shake = 0.15;
    hitWord(me, 'BLOWN BY!', 'bad', true);
    pxsfx.ooh();
  }
  await wait(0.45);
  const helps = hp !== undefined ? `${DN(hp)} helps` : 'he is free';
  const k = await askDuel(
    front ? `${N(h)} drives at you` : `${N(h)} is past you!`,
    front ? 'You got in front of him. Your second chance:' : 'He is going to the rim. Your second chance:',
    front ? [
      { name: 'Hold your ground', ic: 'protect', chance: HOLD_K, gain: 'HE STOPS', line: `Stay in front: he has to stop and can't drive next turn. If he beats you, ${helps}.` },
      { name: 'Take the charge', ic: 't_charge', chance: CHARGE_K(h), gain: 'BALL IS YOURS', line: 'Plant your feet and take the hit. If you are late: a foul, +1 for him.', sp: h === PG ? PG : undefined },
    ] : [
      { name: 'Chase the block', ic: 'block', chance: CHASE_K(h), gain: 'BLOCK', line: 'Run him down from behind. If you miss: an easy layup.', sp: h === C ? C : undefined },
      { name: 'Let the help come', ic: 'help', chance: null, gain: 'NO SHOT NOW', line: hp !== undefined ? `${DN(hp)} steps up at the rim, but leaves ${N(hp)} open.` : 'Nobody can help: he gets to the rim.' },
    ]);
  if (front && k === 0) {
    // Stopped: he picks up his dribble (no drive next turn).
    const ok = rnd(s) >= HOLD_K;
    s.dead = !ok;
    await play({ ...a, ok, hard: true }, 1);
    return;
  }
  if (front) { if (rnd(s) < CHARGE_K(h)) await charge(h); else await blockFoul(h); return; }
  if (k === 0) { await chase(h, rnd(s) < CHASE_K(h)); return; }
  await play({ ...a, ok: true, hard: true }, 2);
}
/** He runs into our man, planted between him and the rim: the contact (a thud, dust, the whistle). */
async function runIn(h: number) {
  const e = att(h), me = dfn(h);
  const l = dist(e, H) || 1, ux = (H.x - e.x) / l, uy = (H.y - e.y) / l, k = Math.min(2.2, l * 0.5);
  const spot = { x: e.x + ux * k, y: e.y + uy * k };
  glide(me, spot.x, spot.y, 0.2);
  faceTo(me, e.x, e.y);
  playAnim(me, 'Idle_2', 140);
  e.fast = true;
  faceTo(e, spot.x, spot.y);
  playAnim(e, 'Sprint_Ball', 80);
  glide(e, spot.x - ux * 0.55, spot.y - uy * 0.55, 0.45);
  await wait(0.45);
  e.fast = false;
  sfx.clash(); sfx.whistle();
  world.shake = 0.4; world.hitStop(0.1);
  world.burst(spot.x, spot.y, 0.2, 'quake', 0.6);
  return { ux, uy };
}
/** A charge: he runs over our planted man, the whistle, and the ball is ours. */
async function charge(h: number) {
  const me = dfn(h);
  const { ux, uy } = await runIn(h);
  // Our man takes the hit: knocked back, dazed (the pack has no fall animation).
  glide(me, me.x + ux * 0.7, me.y + uy * 0.7, 0.3);
  dazed[h] = 1.2;
  hitWord(me, 'CHARGE!', 'good', true);
  world.cheer(1);
  later(0.45, () => { carrier = me; flight = null; loose = null; });
  badFx(); pxsfx.ooh();
  await end('CHARGE!', BAD);
}
/** Late on the charge: a foul on us. He goes up anyway: +1 on top of his layup, and 1 even if he misses. */
async function blockFoul(h: number) {
  await runIn(h);
  hitWord(dfn(h), 'FOUL!', 'bad', true);
  say('BLOCKING FOUL', GOOD);
  await wait(0.4);
  await layup(h, FOUL_LAY, 1);
}
/** Beaten, our man chases: both run to the rim, he goes up, ours flies in from behind. */
async function chase(h: number, blocked: boolean) {
  const e = att(h), me = dfn(h);
  const near = { x: H.x + Math.max(-0.9, Math.min(0.9, (e.x - H.x) * 0.4)), y: H.y + 1.0 };
  const l = dist(e, near) || 1, ux = (e.x - near.x) / l, uy = (e.y - near.y) / l;
  e.fast = true; me.fast = true;
  faceTo(e, near.x, near.y);
  playAnim(e, 'Sprint_Ball', 80);
  glide(e, near.x, near.y, 0.6);
  later(0.12, () => { faceTo(me, near.x, near.y); playAnim(me, 'Sprint', 80); glide(me, near.x + ux * 1.1, near.y + uy * 1.1, 0.6); });
  hitWord(me, 'CHASE!', 'good', true);
  world.frame([...pts(e), ...pts(me), ...pts(near), ...rimPts()], 2, 14);
  await wait(0.72);
  e.fast = false; me.fast = false;
  // He goes up; ours flies in from behind, a beat later.
  faceTo(e, H.x, H.y);
  playAnim(e, 'Layup', 70);
  jump(e, 0.7, 0.7);
  later(0.08, () => { faceTo(me, H.x, H.y); playAnim(me, 'Block_2', 60); jump(me, 0.95, 0.55); glide(me, near.x + ux * 0.4, near.y + uy * 0.4, 0.3); });
  slowMo(0.5);
  await wait(0.32);
  if (!blocked) { hitWord(me, 'TOO LATE', 'bad', true); await layup(h, CHASE_LAY, 0, false); return; }
  world.hitStop(0.12); world.shake = 0.45; sfx.clash();
  world.puff(e.x, e.y, 2.2, 'spark', 14);
  throwTo(new ArcCurve(hand(e, 2.0), w3(e.x + (e.x < H.x ? -2.5 : 2.5), e.y + 2.5, 0.15), 1.4), 0.6);
  hitWord(me, 'BLOCKED!', 'good', true);
  badFx(); pxsfx.ooh(); world.cheer(1.2);
  await end('CHASE-DOWN BLOCK!', BAD);
}
/** A dunk he had in mind, contested: our man gets there, it becomes a tough layup. */
async function contested(h: number) {
  const me = dfn(h);
  later(0.15, () => { faceTo(me, H.x, H.y); playAnim(me, 'Block_2', 60); jump(me, 0.8, 0.55); });
  hitWord(me, 'CONTEST!', 'good', true);
  await layup(h, 0.45, 0);
}
/** A finish at the rim with a set chance (he goes up from where he is, unless he already did); +bonus made or missed. */
async function layup(i: number, chance: number, bonus: number, up = true) {
  const e = att(i);
  const made = rnd(sim) < chance;
  if (up) {
    const near = { x: H.x + Math.max(-0.9, Math.min(0.9, (e.x - H.x) * 0.4)), y: H.y + 1.0 };
    faceTo(e, H.x, H.y);
    playAnim(e, 'Layup', 70);
    const rel = (Math.max(1, releaseIndex('Layup')) * 70) / 1000;
    glide(e, near.x, near.y, Math.max(0.3, rel));
    jump(e, 0.7, Math.max(0.3, rel) + 0.3);
    world.frame([...pts(e), ...pts(near), ...rimPts()], 2, 14);
    await wait(Math.max(0.3, rel));
  }
  const RIM = w3(H.x, H.y, 3.05);
  await throwTo(new ArcCurve(hand(e, 2.0), RIM, 0.9), 0.5);
  if (made) {
    world.kickNet(); sfx.swish(); world.hitStop(0.06);
    throwTo(new ArcCurve(RIM, w3(H.x, H.y + 0.4, 0.15), 0), 0.35);
    addPts(2 + bonus);
    say(bonus ? `AND-ONE! +${2 + bonus}` : 'LAYUP +2', GOOD);
    goodFx(); world.cheer(bonus ? 1.3 : 0.8);
    celebrate(i);
  } else {
    world.kickRim(); sfx.rim(); world.shake = 0.25;
    throwTo(new ArcCurve(RIM, w3(H.x + (Math.random() - 0.5) * 3, H.y + 2.2, 0.15), 0.8), 0.6);
    if (bonus) addPts(bonus);
    say(bonus ? `MISSED &middot; FOUL +${bonus}` : 'MISSED!', bonus ? GOOD : BAD);
    badFx(); pxsfx.ooh();
  }
  await wait(1.3);
  finishPoss();
}
/** A pass out of a trap, picked off: the trapper gets a hand on it. */
async function pickedOff(d: number, to: number) {
  const from = att(sim.holder), e = dfn(d);
  faceTo(from, att(to).x, att(to).y);
  playAnim(from, 'Jab', 60);
  faceTo(e, from.x, from.y);
  playAnim(e, 'Steal', 45);
  pxsfx.whoosh();
  await wait(0.25);
  await stolen(d);
}
async function stolen(d: number) {
  const e = dfn(d);
  playAnim(e, 'Steal', 60);
  carrier = e;
  badFx(); pxsfx.ooh();
  world.hitStop(0.1);
  world.shake = 0.3;
  world.puff(e.x, e.y, 1.0, 'spark', 10);
  hitWord(e, 'STOLEN!', 'bad');
  await end('STOLEN!', BAD);
}
async function end(w: string, color = BAD) {
  say(w, color);
  if (color !== BAD) sfx.buzzer();
  await wait(1.2);
  finishPoss();
}
/** The two teammates of a scorer jump (and turn to him). */
function celebrate(scorer: number) {
  TEAM.forEach((i, k) => {
    if (i === scorer) return;
    later(0.25 + k * 0.12, () => { const e = att(i); faceTo(e, att(scorer).x, att(scorer).y); playAnim(e, 'Jump', 60); jump(e, 0.35, 0.6); });
  });
}
/** The shot for the spot and the room: its pack animation and its name. */
function shotKind(s: Sim, stepBack: boolean): { tag: string; name: string } {
  const h = s.off[s.holder];
  const tight = room(s) < GUARD + 0.5;
  if (stepBack) return { tag: 'Jumpshot_2', name: 'STEP-BACK 3' };
  if (inDunk(h)) return tight ? { tag: 'Floater', name: 'FLOATER' } : { tag: 'Layup', name: 'LAYUP' };
  if (isThree(h)) return { tag: 'Jumpshot_2', name: tight ? 'CONTESTED 3' : 'FROM DOWNTOWN' };
  return tight ? { tag: 'Fadeaway_Left', name: 'FADEAWAY' } : { tag: 'Jumpshot', name: 'PULL-UP' };
}
async function shoot(stepBack: boolean) {
  const s = sim;
  const i = s.holder;
  const e = att(i);
  const h = s.off[i];
  const three = isThree(h) || stepBack;
  const made = rnd(s) < shotChance(s, stepBack);
  const { tag, name } = shotKind(s, stepBack);
  const away = (k: number, d: number) => { const l = dist(e, H) || 1; glide(e, e.x + ((e.x - H.x) / l) * k, e.y + ((e.y - H.y) / l) * k, d); };
  if (stepBack) {
    gift('STEP-BACK!', h);
    away(0.9, 0.3);
    playAnim(e, 'Dribbble_3_Left', 55);
    await wait(0.35);
  } else say(name, LIGHT);
  world.frame([...pts(e), ...rimPts()], 2, 14);
  faceTo(e, H.x, H.y);
  playAnim(e, tag, 70);
  const rel = (Math.max(1, releaseIndex(tag)) * 70) / 1000;
  jump(e, 0.5, Math.max(0.5, rel + 0.25));
  if (tag === 'Fadeaway_Left') away(0.6, rel + 0.2);
  heatAura(i, rel + 0.4);
  // His man contests: he jumps with a hand up as the ball leaves.
  const md = dfn(i);
  if (dist(md, e) < 2.6) later(Math.max(0, rel - 0.15), () => { faceTo(md, e.x, e.y); playAnim(md, 'Block_2', 60); jump(md, 0.6, 0.5); });
  await wait(rel);
  // Pressed up close, a miss is his man's: he gets a hand on it (the swat), it never reaches the rim.
  if (!made && stanceOn(s) === 'press' && dist(md, e) < 2.6) { await swat(i, i); return; }
  const d = dist(e, H);
  const RIM = w3(H.x, H.y, 3.05);
  const dur = 0.6 + d * 0.05;
  heatTrail();
  // The last part of the flight in slow motion, the camera on the rim: does it go in?
  later(dur * 0.5, () => { slowMo(0.5); world.frame(rimPts(), 2, 30); });
  await throwTo(new ArcCurve(hand(e, 2.0), RIM, 1 + d * 0.15), dur);
  world.ballTrail(null);
  if (made) {
    world.kickNet(); sfx.swish(); world.hitStop(0.06);
    throwTo(new ArcCurve(RIM, w3(H.x, H.y + 0.4, 0.15), 0), 0.35);
    const p = three ? 3 : 2;
    addPts(p);
    if (three) { world.burst(H.x, H.y, 3.05, 'fire', 0.7); world.flashNow('#fff7ea', 0.3); say(`SPLASH! +${p}`, GOOD); pxsfx.crowd(1); }
    else { world.puff(H.x, H.y, 3.05, 'spark', 14); say(`SWISH! +${p}`, GOOD); pxsfx.crowd(0.5); }
    goodFx(); world.cheer(three ? 1.5 : 1);
    celebrate(i);
  } else {
    world.kickRim(); sfx.rim(); world.shake = 0.25;
    say('CLANK!', BAD);
    badFx(); pxsfx.ooh();
    await rebound(i);
  }
  await wait(made ? 1.3 : 0.9);
  finishPoss();
}
/**
 * A miss comes off the rim long or short: the defender nearest to where it comes down boxes out and grabs it in the
 * air, the nearest attacker (not the shooter) goes up with him a moment late.
 */
async function rebound(shooter: number) {
  const L = { x: clampX(H.x + (Math.random() - 0.5) * 3.4), y: clampY(H.y + 1.6 + Math.random() * 1.6) };
  const byDist = (xs: number[], f: (k: number) => Ent) => xs.map((k) => f(k)).sort((a, b) => dist(a, L) - dist(b, L));
  const g = byDist([...TEAM], dfn)[0];
  const o = byDist(TEAM.filter((k) => k !== shooter), att)[0];
  const dur = 0.7;
  // Both run to where it comes down (the attacker a step behind, on the far side of the defender).
  const ux = L.x - H.x, uy = L.y - H.y, ul = Math.hypot(ux, uy) || 1;
  g.fast = true; o.fast = true;
  glide(g, L.x, L.y, Math.min(0.55, dist(g, L) / 7 + 0.15));
  if (o) glide(o, L.x + (ux / ul) * 0.7, L.y + (uy / ul) * 0.7, Math.min(0.6, dist(o, L) / 7 + 0.2));
  later(dur - 0.3, () => { faceTo(g, H.x, H.y); playAnim(g, 'Rebound_1', 60); if (o) { faceTo(o, H.x, H.y); playAnim(o, 'Rebound_2', 60); } });
  await throwTo(new ArcCurve(w3(H.x, H.y, 3.05), v3(L, 2.3), 1.0), dur);
  carrier = g; loose = null;
  g.fast = false; if (o) o.fast = false;
  pxsfx.thud();
  hitWord(g, 'REBOUND', 'bad');
}
/** The shot is swatted out of his hand: his man jumps with it, the ball flies off and he picks it up. */
async function swat(shooter: number, d: number) {
  const e = att(shooter), md = dfn(d);
  faceTo(md, e.x, e.y);
  playAnim(md, 'Block_3', 55);
  jump(md, 0.9, 0.5);
  world.hitStop(0.1); world.shake = 0.35;
  world.burst(md.x, md.y, 2.6, 'spark', 0.7);
  pxsfx.thud(); badFx(); pxsfx.ooh();
  hitWord(md, 'BLOCKED!', 'bad');
  say('BLOCKED!', BAD);
  const l = dist(e, H) || 1;
  const L = { x: clampX(e.x + ((e.x - H.x) / l) * 2.2 + (Math.random() - 0.5) * 2), y: clampY(e.y + ((e.y - H.y) / l) * 2.2 + 0.4) };
  await throwTo(new ArcCurve(hand(e, 2.2), v3(L, 0.15), 1.2), 0.55);
  glide(md, L.x, L.y, Math.max(0.3, dist(md, L) / 6));
  await wait(Math.max(0.3, dist(md, L) / 6));
  faceTo(md, e.x, e.y);
  later(playAnim(md, 'Rebound_3', 55) * 0.4, () => { carrier = md; loose = null; });
  await wait(1.1);
  finishPoss();
}
/**
 * Each player's dunks in the pack: at the rim (from the post) and flying in from farther out, and the one he saves
 * for a big combo.
 */
const DUNKS: { near: string[]; far: string[]; big: string }[] = [
  { near: ['Dunk_2', 'Dunk_4'], far: ['Dunk_6', 'Dunk_3'], big: 'Dunk_5' },
  { near: ['Dunk_4', 'Dunk_1'], far: ['Dunk_3', 'Dunk_6'], big: 'Dunk_5' },
  { near: ['Dunk_7', 'Dunk_1', 'Dunk_2'], far: ['Dunk_5', 'Dunk_3'], big: 'Dunk_7' },
];
/** Where a dunk leaves the floor: this far from the rim, on his side of it. */
const TAKEOFF = 1.5;
const takeoff = (p: P): P => { const l = dist(p, H) || 1; return { x: H.x + ((p.x - H.x) / l) * TAKEOFF, y: Math.max(H.y + 0.6, H.y + ((p.y - H.y) / l) * TAKEOFF) }; };
/** A dunk: the holder's own, an alley-oop thrown now, or a lead lob already caught at the end of the beat. */
async function slam(i: number, oop: boolean, caught = false) {
  const e = att(i);
  const mult = Math.max(1, combo);
  const D = DUNKS[i];
  const far = oop || dist(e, H) > TAKEOFF + 0.9;
  if (oop) {
    // The lob goes up to where he will be: he sprints to the rim and catches it in the air.
    say('ALLEY-OOP!', GOLD);
    world.aura(wi(i), 'wind', 1.0, false);
    const T = takeoff(e);
    const fr = att(sim.holder);
    faceTo(fr, T.x, T.y);
    playAnim(fr, 'Free_Throw', 60);
    pxsfx.whoosh(); heatTrail();
    const dur = Math.max(0.55, dist(fr, T) / 10);
    e.fast = true;
    glide(e, T.x, T.y, dur * 0.8);
    later(dur * 0.8, () => { faceTo(e, H.x, H.y); playAnim(e, 'Jump_TwoFeet_Ball', 50); jump(e, 1.4, 0.5); });
    await throwTo(new ArcCurve(hand(fr, 1.3), v3(T, 2.9), 1.8), dur);
    world.ballTrail(null);
    e.fast = false;
    hitWord(e, 'CAUGHT!', 'gold');
  } else if (far && !caught) {
    // The run-up: he sprints in with the ball and leaves the floor at the takeoff spot.
    const T = takeoff(e);
    const t = Math.max(0.2, dist(e, T) / 7.5);
    e.fast = true;
    glide(e, T.x, T.y, t);
    await wait(t);
    e.fast = false;
  }
  give(i);
  const pts = 2 * mult;
  const tag = mult >= 3 ? D.big : pick(far ? D.far : D.near);
  faceTo(e, H.x, H.y);
  const rel = (Math.max(1, releaseIndex(tag)) * 70) / 1000;
  playAnim(e, tag, 70);
  glide(e, H.x + (e.x < H.x ? -0.3 : 0.3), H.y + 0.5, rel);
  // His man goes up a moment late: the poster.
  const md = dfn(i);
  if (dist(md, H) < 3.4) later(Math.max(0, rel - 0.3), () => { faceTo(md, H.x, H.y); playAnim(md, 'Block_1', 60); jump(md, 0.7, 0.5); });
  if (!world.reduce) world.cinematic(H.x, H.y + 0.5, 2.0, 1.1);
  if (mult >= 2) world.aura(wi(i), 'fire', rel + 0.6, mult >= 3);
  if (mult >= 3 && fxOn()) world.cutInLines(0.6);
  jump(e, 1.2, rel + 0.4);
  await wait(rel);
  const RIM = w3(H.x, H.y, 3.05);
  throwTo(new ArcCurve(RIM, w3(H.x, H.y + 0.3, 0.15), 0), 0.35);
  world.kickNet(); world.hitStop(0.1); pxsfx.slam(); sfx.swish(); world.cheer(mult);
  world.shake = mult >= 3 ? 0.5 : 0.3;
  if (mult >= 2) world.burst(H.x, H.y, 3.05, mult >= 4 ? 'bolt' : 'fire', Math.min(2, mult / 2));
  else world.puff(H.x, H.y, 3.05, 'spark', 14);
  addPts(pts);
  say(mult >= 4 ? `MEGA SLAM +${pts}` : mult >= 2 ? `SLAM x${mult} +${pts}` : `SLAM +${pts}`, GOLD);
  if (mult >= 3) sfx.levelUp(); else goodFx();
  pxsfx.crowd(Math.min(1, 0.5 + mult * 0.2));
  celebrate(i);
  await wait(1.4);
  finishPoss();
}
function finishPoss() { live = false; busy = false; hurry = false; slow = 0; world.endCinematic(); renderMenu(); ended?.(); }

// ---------------------------------------------------------------- HUD and the game
function hud() {
  $('s0').textContent = String(scores[0]);
  $('t0').classList.toggle('has', !flip());
  if (VERSUS) { $('s1').textContent = String(scores[1]); $('t1').classList.toggle('has', flip()); }
  $('possn').textContent = `${Math.max(1, Math.min(poss, POSSESSIONS))}/${POSSESSIONS}`;
  // The shot clock: turns left (red when it is about to run out).
  const mv = $('moves');
  $('clock').textContent = String(turns);
  mv.classList.toggle('low', turns <= 2);
  mv.setAttribute('aria-label', `${turns} turns left`);
  // The combo: passes in a row (a dunk scores 2 x combo).
  const c = $('combo');
  c.innerHTML = combo >= 1 ? `${pic('fire', 16)}<span>COMBO</span> x${combo}` : '';
  c.classList.toggle('hot', combo >= 3);
  c.classList.toggle('foe', flip());
}
async function possession() {
  const first = poss === 0;
  // Where the last ball left everyone, and the ball (held, or lying on the floor).
  const was = ents.map((e) => ({ x: e.x, y: e.y }));
  const held = carrier;
  const lying = !held && loose ? { x: loose.x + COURT_W / 2, y: loose.z + COURT_H / 2 } : null;
  // In a match we attack the odd balls, the rival the even ones (the sprites swap roles before anyone is placed).
  side = VERSUS && poss % 2 === 1 ? 'them' : 'us';
  sim = newSim();
  for (const e of ents) { e.act = null; e.glide = null; e.jumpT = 0; e.fast = false; }
  world.fxClear();
  slow = 0; hurry = false; dazed.fill(0);
  placeFromSim();
  combo = 0; turns = TURNS;
  poss += 1;
  world.overview();
  freshTurn = true;
  hud();
  if (first) {
    for (const e of ents) { e.px = e.x; e.py = e.y; }
    give(PG);
    await wait(0.3);
  } else await checkBall(was, held, lying);
  say(flip() ? 'DEFENSE' : 'YOUR BALL', flip() ? FOE_C : LIGHT, `BALL ${poss} OF ${POSSESSIONS}`);
  sfx.whistle();
  live = true; busy = false; sel = null; opt = flip() ? -1 : 0; hovR = -1; duel = null;
  renderMenu();
  await new Promise<void>((res) => { ended = res; });
  ended = null;
}
/**
 * Between two balls nobody jumps to his new spot: everyone runs there, the new defense picks the ball up (or the
 * player who has it keeps it) and checks it to the point guard at the top, as in a pickup game.
 */
async function checkBall(was: P[], held: Ent | null, lying: P | null) {
  const to = ents.map((e) => ({ x: e.x, y: e.y }));
  ents.forEach((e, k) => { e.x = e.px = was[k].x; e.y = e.py = was[k].y; });
  const ball = held ? { x: held.x, y: held.y } : lying ?? { x: H.x, y: H.y + 0.6 };
  const bringer = held ?? TEAM.map(dfn).sort((a, b) => dist(a, ball) - dist(b, ball))[0];
  carrier = held; flight = null;
  if (!held) loose = v3(ball, 0.15);
  // At a jog (never faster than a sprint at the peak of the eased move).
  const run = (e: Ent, p: P) => { const t = Math.min(2.2, Math.max(0.45, dist(e, p) / 5.2)); glide(e, p.x, p.y, t); return t; };
  let tAll = 0;
  ents.forEach((e, k) => { if (e !== bringer) tAll = Math.max(tAll, run(e, to[k])); });
  // The one who brings it first goes to the ball and picks it up.
  let tB = 0;
  if (!held) {
    const tRun = run(bringer, ball);
    await wait(tRun);
    faceTo(bringer, H.x, H.y);
    const tPick = playAnim(bringer, 'Rebound_3', 55);
    later(tPick * 0.4, () => { carrier = bringer; loose = null; });
    await wait(tPick);
    tB = tRun + tPick;
  }
  const tGo = run(bringer, to[ents.indexOf(bringer)]);
  await wait(Math.max(tGo, tAll - tB) + 0.15);
  // The check: a bounce pass to the point guard.
  const pg = att(PG);
  if (bringer !== pg) {
    faceTo(bringer, pg.x, pg.y); faceTo(pg, bringer.x, bringer.y);
    playAnim(bringer, 'Jab', 60);
    pxsfx.whoosh();
    await throwTo(new ArcCurve(hand(bringer, 1.0), hand(pg, 1.1), 0.25), Math.max(0.3, dist(bringer, pg) / 14));
  }
  give(PG);
  for (const e of ents) { e.px = e.x; e.py = e.y; }
}
/** Best score when you only attack. */
function best(): number { try { return Number(localStorage.getItem('trio-best-attack') || 0); } catch { return 0; } }
function saveBest(v: number) { try { localStorage.setItem('trio-best-attack', String(v)); } catch { /* private mode */ } }
/** Wins, losses and ties against the rival. */
function record(): number[] { try { const r = JSON.parse(localStorage.getItem('trio-record') || '[0,0,0]'); return Array.isArray(r) && r.length === 3 ? r.map(Number) : [0, 0, 0]; } catch { return [0, 0, 0]; } }
function saveRecord(r: number[]) { try { localStorage.setItem('trio-record', JSON.stringify(r)); } catch { /* private mode */ } }
async function game() {
  for (;;) {
    $('start').classList.add('show');
    await new Promise<void>((res) => { $('go').onclick = () => { unlockAudio(); sfx.tap(); res(); }; });
    $('start').classList.remove('show');
    scores[0] = scores[1] = 0; poss = 0;
    while (poss < POSSESSIONS) await possession();
    side = 'us';
    if (!VERSUS) {
      const u = scores[0], b = best();
      if (u > b) saveBest(u);
      $('best').textContent = String(Math.max(u, b));
      $('res').innerHTML = `FINAL <b>${u} PTS</b><br>${u > b ? '<em>NEW BEST!</em>' : `BEST ${b}`}`;
      $('go').innerHTML = `${vic('play', 18)} Play again`;
      sfx.buzzer();
      hud();
      continue;
    }
    const [u, t] = scores;
    const rec = record();
    rec[u > t ? 0 : u < t ? 1 : 2] += 1;
    saveRecord(rec);
    $('res').innerHTML = `FINAL <b>${USER_TEAM.short} ${u}</b> &ndash; <b>${t} ${FOE_SHORT}</b><br>${u > t ? '<em>YOU WIN!</em>' : u < t ? 'THEY WIN' : 'TIE GAME'} &middot; RECORD ${rec[0]}-${rec[1]}`;
    $('go').innerHTML = `${vic('play', 18)} Play again`;
    sfx.buzzer();
    hud();
  }
}

// Hook for automated checks (same shape as the Tactics one).
(window as unknown as { __tac: unknown }).__tac = {
  get state() {
    return sim ? {
      live, busy, sel, side, holder: sim.holder, combo, turns, scores: [...scores], poss, trap: sim.trap?.d ?? null, trapNext: sim.trapNext,
      open: TEAM.map((i) => openness(sim, i)),
      items: !live || busy ? [] : flip() ? defR.filter((R) => R.ok).map((R) => `${R.name}|${pct(R.right)}`) : targets.flatMap((T) => T.opts.map((o) => `${o.name}|${T.head}`)),
      targets: live && !busy && !flip() ? targets.map((T) => `${T.t}|${T.head}`) : [], notes: ghost?.notes ?? [],
      ideas: live && !busy && flip() ? defI.map((I) => `${I.word}|${pct(I.p)}`) : [],
      duel: duel ? duel.opts.map((o) => `${o.name}|${o.chance === null ? '-' : pct(o.chance)}`) : null,
    } : null;
  },
  /** Run the play whose name starts with `label` (any target). */
  choose: (label: string) => {
    if (label === '&#9664;') { back(); return 0; }
    if (duel) { const k = duel.opts.findIndex((o) => o.name.startsWith(label)); if (k >= 0) { duel.k = k; duelPick(k); } return k; }
    if (flip()) { const k = defR.findIndex((R) => R.ok && R.name.startsWith(label)); if (k >= 0) { opt = k; runRead(k); } return k; }
    for (const T of targets) {
      const k = T.opts.findIndex((o) => o.name.startsWith(label));
      if (k >= 0) { sel = T.t; opt = k; show(true); run(T.opts[k]); return k; }
    }
    return -1;
  },
  /** For automated checks: the play the rival's AI would make with our ball now. */
  best: () => (sim && !flip() ? bestPlay(sim).name : null),
  /** Tap a target: a teammate's index, 'rim', 'self' or a floor spot ('z0'..'z8'). */
  tap: (t: Tgt) => tapTarget(t),
  ghost: () => ghost && ghost.off.concat(ghost.def).map((p) => `${p.x.toFixed(3)},${p.y.toFixed(3)}`).join(' '),
  real: () => sim.off.concat(sim.def).map((p) => `${p.x.toFixed(3)},${p.y.toFixed(3)}`).join(' '),
  start: () => $('go').click(),
};

app.innerHTML = '<div class="screen boot"><p>LOADING...</p></div>';
const PLAY_ICONS = ['t_lob', 't_nolook', 't_cross', 't_pnr', 't_backdoor', 't_dunk', 't_layup', 't_three', 't_stepback', 't_hesi', 't_charge', 't_contest'];
Promise.all([loadAtlas(), initIcons(PLAY_ICONS), document.fonts?.load('20px "Jersey 10"').catch(() => null), document.fonts?.load('16px "Press Start 2P"').catch(() => null), document.fonts?.load('italic 800 16px "Barlow Condensed"').catch(() => null)]).then(() => {
  mountScreen();
  bindWindow();
  bindPop();
  sim = newSim();
  placeFromSim();
  for (const e of ents) { e.px = e.x; e.py = e.y; }
  give(PG);
  hud();
  renderMenu();
  requestAnimationFrame((t) => { last = t; requestAnimationFrame(frame); });
  game();
}).catch((err) => {
  app.innerHTML = '<div class="screen boot"><p>Could not load the game art. Reload to try again.</p></div>';
  console.error(err);
});

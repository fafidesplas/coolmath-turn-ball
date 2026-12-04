// Turn Ball Slam (page /combo/): 5v5, attack only, arcade. A big scoreboard runs the clock; the rival's
// possessions are simulated on it, and every time the ball is yours the court comes up with a puzzle: plan a
// combo link by link (the ball handler first, then his teammates; each link opens or closes the next ones) until
// someone can dunk, then GO plays the whole combo at once. All before the shot clock runs out.
// Rules, solver and puzzle maker: rules.ts.
import '@fontsource/press-start-2p/400.css';
import '../duel/style.css';
import './style.css';
import { sfx, unlockAudio } from '../audio';
import { pxsfx } from '../pixel/pxsfx';
import { loadAtlas, pixText, releaseIndex } from '../pixel/sprites';
import {
  AWAY, H, HOME, HOOP, W, anim, ball, cheer, dribble, ent, face, jump, layoutFans, move, players, proj, say, setFullCourt, setSize, shake,
  startScene, swishNet, throwBall, view, wait, type Ent,
} from '../duel/scene';
import {
  FINISH, GAME_SECONDS, HOOP_L, POS, SHOT_CLOCK, TRAIT_INFO, apply, finish, isOpen, makePuzzle, options, protectedRim, rivalPossession, solve,
  type Act, type Opt, type Pt, type S,
} from './rules';

const rnd = Math.random;
let speedBase = 1;
const WX = (x: number) => 14 + x;
const wp = (p: Pt) => ({ x: WX(p.x), z: p.z });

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
    <div class="topbar"><span class="tb-sc"><i class="mk home"></i><b id="t0">0</b></span><span class="tb-clock" id="tclock">3:00</span><span class="tb-sc"><b id="t1">0</b><i class="mk away"></i></span><span class="tb-shot" id="tshot">24</span></div>
    <div class="combo" id="combo"></div>
    <a class="modes" href="../menu/">&#9776; MODES</a>
    <div class="board" id="board">
      <div class="bd-title">TURN BALL SLAM</div>
      <div class="bd-score"><div class="bd-team"><span>SUN</span><b id="b0">0</b></div><div class="bd-mid"><div class="bd-clock" id="bclock">3:00</div><div class="bd-per">GAME</div></div><div class="bd-team them"><span>RIVAL</span><b id="b1">0</b></div></div>
      <div class="bd-msg" id="bmsg"></div>
      <button class="bd-go" id="bgo" hidden>PLAY</button>
    </div>
  </div>
  <div class="cmd cb" id="cmd">
    <div class="cb-head"><span class="cb-goal">GET THE <b>DUNK</b></span><span class="cb-chain" id="chain"></span><span class="cb-btns"><button id="undo" title="Undo the last link (Backspace)">UNDO</button><button id="reset" title="Start the combo again">RESET</button></span></div>
    <div class="cb-opts" id="opts" role="menu"></div>
    <div class="cb-legend" id="legend"></div>
  </div>`;
const canvas = app.querySelector('canvas')!;
const $ = (id: string) => document.getElementById(id)!;
function fit() {
  const k = Math.max(1, Math.floor(Math.min((innerWidth - 32) / W, (innerHeight - 250) / H)));
  canvas.style.width = `${W * k}px`;
  canvas.style.height = `${H * k}px`;
  $('cmd').style.width = `${Math.max(W * k, 320)}px`;
}
addEventListener('resize', fit);
fit();

// ---------------------------------------------------------------- teams
interface Pl { name: string; num: number; skin: string; hair: string; hairStyle: number }
const TEAMS: Pl[][] = [
  [
    { name: 'Pip', num: 3, skin: '#c98a5a', hair: '#2e222f', hairStyle: 1 }, { name: 'Luz', num: 11, skin: '#e0b090', hair: '#6b3a2a', hairStyle: 4 },
    { name: 'Kiki', num: 7, skin: '#8d5a3b', hair: '#1b1029', hairStyle: 0 }, { name: 'Benny', num: 21, skin: '#f0c6a0', hair: '#d9a441', hairStyle: 2 },
    { name: 'Mo', num: 55, skin: '#5a3825', hair: '#1b1029', hairStyle: -1 },
  ],
  [
    { name: 'Jax', num: 1, skin: '#7a4a32', hair: '#1b1029', hairStyle: 3 }, { name: 'Ruby', num: 8, skin: '#f0c6a0', hair: '#b23a48', hairStyle: 2 },
    { name: 'Zed', num: 13, skin: '#a86b4a', hair: '#2e222f', hairStyle: 1 }, { name: 'Taro', num: 32, skin: '#e0b090', hair: '#1b1029', hairStyle: 4 },
    { name: 'Fern', num: 50, skin: '#6b4430', hair: '#3a2a55', hairStyle: 0 },
  ],
];
const OFF = TEAMS[0].map((p, i) => ent({ skin: p.skin, hair: p.hair, hairStyle: p.hairStyle, kit: HOME }, 18 + i, 3 + i * 2, 'Idle'));
const DEF = TEAMS[1].map((p, i) => ent({ skin: p.skin, hair: p.hair, hairStyle: p.hairStyle, kit: AWAY }, 19 + i, 4 + i * 2, 'Idle_2'));
players.length = 0;
players.push(...OFF, ...DEF);
const num = (i: number) => `#${TEAMS[0][i].num}`;

let holder: Ent | null = null;
function give(e: Ent | null) {
  ball.free = false; ball.flight = null; ball.bounce = null;
  for (const p of players) p.ball = p === e;
  holder = e;
}

// ---------------------------------------------------------------- where everyone stands, step by step
/** Each attacker's spot at the rim (one each, so two never land on each other). */
const RIM: Pt[] = [{ x: 11.3, z: 7.5 }, { x: 11.9, z: 8.8 }, { x: 11.9, z: 6.2 }, { x: 12.5, z: 5.5 }, { x: 12.5, z: 9.5 }];
/** A defender on his man: a step toward the rim (beside him at the rim). */
function guardPos(p: Pt, atRim: boolean): Pt {
  if (atRim) return { x: p.x - 0.8, z: p.z + (p.z < 7.5 ? 0.5 : -0.5) };
  const dx = HOOP_L.x - p.x, dz = HOOP_L.z - p.z, l = Math.hypot(dx, dz) || 1;
  return { x: p.x + (dx / l) * 0.9, z: p.z + (dz / l) * 0.9 };
}
/**
 * One step of the planned combo: the rules' state and where the ten players stand after it (half-court meters).
 * scr: screeners stay where they set the screen; via: the screen point of a screener who then rolls.
 */
interface Step { s: S; scr: (Pt | null)[]; off: Pt[]; def: Pt[]; via: (Pt | null)[] }
function mkStep(s: S, scr: (Pt | null)[], prevDef: Pt[] | null, via: (Pt | null)[] = [null, null, null, null, null]): Step {
  const off = [0, 1, 2, 3, 4].map((i) => scr[i] ?? (s.loc[i] === 'rim' ? RIM[i] : s.loc[i] === 'corner' ? { x: 13.1, z: s.home[i].z < 7.5 ? 1.5 : 13.5 } : s.home[i]));
  // A defender who is beaten, screened or left behind stays where he was.
  const def = s.on.map((m, d) => (m < 0 && prevDef ? prevDef[d] : guardPos(off[Math.max(0, m)], s.loc[Math.max(0, m)] === 'rim')));
  return { s, scr, off, def, via };
}
/** The step after a link. */
function nextStep(cur: Step, a: Act): Step {
  const s2 = apply(cur.s, a);
  const scr = cur.scr.slice(), via = [null, null, null, null, null] as (Pt | null)[];
  if (a.k === 'screen') {
    const d = cur.s.on.findIndex((x) => x === a.to);
    const p = d >= 0 ? { x: cur.def[d].x - 0.3, z: cur.def[d].z + 0.5 } : cur.off[a.to];
    if (s2.loc[a.who] === 'rim') via[a.who] = p; else scr[a.who] = p;
  }
  if (a.k === 'cut' || a.k === 'space') scr[a.who] = null;
  return mkStep(s2, scr, cur.def, via);
}

// ---------------------------------------------------------------- moving
async function go(e: Ent, x: number, z: number, o: { speed?: number; def?: boolean } = {}) {
  const d = Math.hypot(x - e.x, z - e.z);
  if (d < 0.05) return;
  const dur = Math.max(0.2, d / (o.speed ?? 8));
  if (Math.abs(x - e.x) > 0.1) face(e, x > e.x);
  anim(e, e.ball ? 'Sprint_Ball' : o.def && d < 2.5 ? 'Slide' : 'Sprint', 70, true);
  move(e, x, z, dur);
  await wait(dur);
  settle(e, !!o.def);
}
function settle(e: Ent, def: boolean) {
  if (def) { face(e, false); anim(e, 'Idle_2', 110, true); return; }
  face(e, true);
  if (e.ball) dribble(e); else anim(e, 'Idle', 120, true);
}
/** Everyone to where a step puts them (instantly, or running). */
async function place(st: Step, instant = false, speed = 8) {
  const t: Promise<void>[] = [];
  const put = (e: Ent, p: Pt, def: boolean) => {
    const w = wp(p);
    if (instant) { e.x = w.x; e.z = w.z; e.mv = null; settle(e, def); } else t.push(go(e, w.x, w.z, { def, speed: def ? speed - 0.5 : speed }));
  };
  st.off.forEach((p, i) => put(OFF[i], p, false));
  st.def.forEach((p, d) => put(DEF[d], p, true));
  await Promise.all(t);
}
/** A pass (or a lob) to a teammate; target: where he will be when it lands (a lead pass). */
function pass(from: Ent, to: Ent, lob = false, target?: { x: number; z: number }): Promise<void> {
  const tp = target ?? { x: to.x, z: to.z };
  face(from, tp.x > from.x);
  anim(from, lob ? 'Free_Throw' : 'Jab', 60);
  const d = Math.hypot(tp.x - from.x, tp.z - from.z);
  const dur = Math.max(0.28, d / (lob ? 10 : 16));
  return new Promise((res) => throwBall(from, tp.x, tp.z, lob ? 2.6 : 1.3, lob ? 1.8 : 0.25, dur, () => { give(to); if (!to.mv) settle(to, false); res(); }));
}

// ---------------------------------------------------------------- the finish
async function dunk(e: Ent, big: boolean) {
  const HX = HOOP.x, HZ = HOOP.z;
  face(e, true);
  const tag = big ? 'Dunk_1' : 'Dunk_3';
  anim(e, tag, 70);
  const rel = Math.max(1, releaseIndex(tag)) * 70 / 1000;
  move(e, HX - 0.5, HZ, rel);
  jump(e, 1.2, rel + 0.4);
  await wait(rel);
  e.ball = false; ball.free = true;
  ball.flight = { fx: HX, fz: HZ, fh: 3.3, tx: HX, tz: HZ, th: 0.15, apex: 0, t: 0, dur: 0.4, done: () => { ball.bounce = { vx: -1.2, vz: 0.3, vh: 2.5 }; } };
  pxsfx.slam(); sfx.swish(); shake(0.35); swishNet();
  cheer();
}
async function jumper(e: Ent, made: boolean, rim: boolean) {
  const HX = HOOP.x, HZ = HOOP.z;
  face(e, true);
  const tag = rim ? 'Layup' : 'Jumpshot_2';
  anim(e, tag, 70);
  const rel = Math.max(1, releaseIndex(tag)) * 70 / 1000;
  jump(e, rim ? 0.7 : 0.45, 0.65);
  await wait(rel);
  const dist = Math.hypot(HX - e.x, HZ - e.z);
  await new Promise<void>((res) => throwBall(e, HX, HZ, 3.2, rim ? 0.5 : 1 + dist * 0.15, rim ? 0.35 : 0.6 + dist * 0.06, () => {
    if (made) { sfx.swish(); swishNet(); ball.flight = { fx: HX, fz: HZ, fh: 3.2, tx: HX - 0.2, tz: HZ, th: 0.15, apex: 0, t: 0, dur: 0.4, done: () => { ball.bounce = { vx: -0.8, vz: 0.3, vh: 2 }; } }; }
    else { sfx.rim(); ball.flight = { fx: HX, fz: HZ, fh: 3.2, tx: HX - 2, tz: HZ + (rnd() - 0.5) * 3, th: 0.3, apex: 0.8, t: 0, dur: 0.6, done: () => { ball.bounce = { vx: -1, vz: 0, vh: 1.5 }; } }; }
    res();
  }));
}

// ---------------------------------------------------------------- marks on the court
type Shape = 'chev' | 'dot';
const INK = '#1b1029';
const C_RUN = '#fff7ea', C_BALL = '#ffd166', C_GOOD = '#3ddc97', C_BAD = '#ff5c7a', C_DRIVE = '#ff9f1c', C_DEF = '#7ee0ff';
function px(g: CanvasRenderingContext2D, x: number, y: number, c: string, w = 1, h = 1) { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), w, h); }
function mark1(g: CanvasRenderingContext2D, x: number, y: number, ux: number, uy: number, shape: Shape, c: string) {
  const X = Math.round(x), Y = Math.round(y);
  const both = (f: (col: string, o: number) => void) => { f(INK, 1); f(c, 0); };
  if (shape === 'dot') both((col, o) => px(g, X - 1, Y - 1 + o, col, 2, 2));
  else both((col, o) => {
    px(g, X + ux * 1.5, Y + uy * 1.5 + o, col);
    for (let i = 1; i <= 3; i++) {
      px(g, X + ux * 1.5 - ux * i - uy * i, Y + uy * 1.5 - uy * i + ux * i + o, col);
      px(g, X + ux * 1.5 - ux * i + uy * i, Y + uy * 1.5 - uy * i - ux * i + o, col);
    }
  });
}
interface Mark { a: { x: number; z: number; h: number }; b: { x: number; z: number; h: number }; apex: number; shape: Shape; color: string; bar?: boolean }
function drawMark(g: CanvasRenderingContext2D, m: Mark, time: number) {
  const P = (t: number) => proj(m.a.x + (m.b.x - m.a.x) * t, m.a.z + (m.b.z - m.a.z) * t, m.a.h + (m.b.h - m.a.h) * t + Math.sin(Math.PI * t) * m.apex);
  const A = P(0), B = P(1);
  const len = Math.hypot(B.x - A.x, B.y - A.y) + m.apex * 14;
  if (len < 4) return;
  const gap = m.shape === 'chev' ? 8 : 6;
  const n = Math.max(2, Math.round(len / gap));
  const phase = (time * (m.shape === 'chev' ? 1.2 : 1.7)) % 1;
  for (let i = 0; i < n; i++) {
    const t = (i + phase) / n;
    if (t > 0.97) continue;
    const q = P(t), q2 = P(Math.min(1, t + 0.02));
    const dx = q2.x - q.x, dy = q2.y - q.y, l = Math.hypot(dx, dy) || 1;
    mark1(g, q.x, q.y, dx / l, dy / l, m.shape, m.color);
  }
  if (m.bar) {
    const q = P(0.96), dx = B.x - q.x, dy = B.y - q.y, l = Math.hypot(dx, dy) || 1, vx = -dy / l, vy = dx / l;
    for (const [c, o] of [[INK, 1], [m.color, 0]] as const) for (let j = -4; j <= 4; j++) px(g, B.x + vx * j, B.y + vy * j + o, c, 2, 2);
  }
}
const at = (p: { x: number; z: number }, h = 0) => ({ x: p.x, z: p.z, h });
const runM = (a: { x: number; z: number }, b: { x: number; z: number }, color = C_RUN, bar = false): Mark => ({ a: at(a), b: at(b), apex: 0, shape: 'chev', color, bar });
const ballM = (a: { x: number; z: number }, b: { x: number; z: number }, lob = false): Mark => ({ a: at(a, 1.2), b: at(b, lob ? 2.6 : 1.2), apex: lob ? 1.6 : 0.3, shape: 'dot', color: C_BALL });
function ring(g: CanvasRenderingContext2D, p: { x: number; z: number }, color: string, r: number, dashed: boolean, time: number) {
  const pulse = 0.07 * Math.sin(time * 6);
  for (const [c, o] of [[INK, 1], [color, 0]] as const) {
    for (let a = 0; a < 28; a++) {
      if (dashed && a % 4 >= 2) continue;
      const t = (a / 28) * Math.PI * 2;
      const q = proj(p.x + Math.cos(t) * (r + pulse), p.z + Math.sin(t) * (r + pulse) * 1.3);
      px(g, q.x, q.y + o, c, 2, 1);
    }
  }
}
/** A place you can send the selected player to: a pulsing square bracket (bigger under the cursor). */
function target(g: CanvasRenderingContext2D, p: { x: number; z: number }, color: string, hot: boolean, time: number) {
  const q = proj(p.x, p.z);
  const r = (hot ? 7 : 5) + (Math.sin(time * 6) > 0 ? 1 : 0);
  const X = Math.round(q.x), Y = Math.round(q.y);
  for (const [c, o] of [[INK, 1], [color, 0]] as const) for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    px(g, X + sx * r - (sx > 0 ? 1 : 0), Y + sy * r + o - (sy > 0 ? 1 : 0), c, 1, 1);
    px(g, X + sx * r - (sx > 0 ? 2 : -1) , Y + sy * r + o - (sy > 0 ? 1 : 0), c, 2, 1);
    px(g, X + sx * r - (sx > 0 ? 1 : 0), Y + sy * r + o - (sy > 0 ? 2 : -1), c, 1, 2);
  }
  if (hot) px(g, X - 1, Y - 1, color, 2, 2);
}
function bigX(g: CanvasRenderingContext2D, x: number, y: number, color: string) {
  for (const [c, o] of [[INK, 1], [color, 0]] as const) for (let i = -2; i <= 2; i++) { px(g, x + i, y + i + o, c, 2, 2); px(g, x + i, y - i + o, c, 2, 2); }
}
/** 3x5 letters for the tags (the shared pixel font has digits only). */
const GLYPH: Record<string, string> = {
  A: '010101111101101', C: '011100100100011', D: '110101101101110', E: '111100110100111', G: '011100101101011',
  H: '101101111101101', K: '101101110101101', L: '100100100100111', N: '110101101101101', O: '010101101101010',
  P: '110101110100100', S: '011100010001110', T: '111010010010010', U: '101101101101111', W: '101101101111101',
};
function letters(g: CanvasRenderingContext2D, s: string, x: number, y: number, color: string) {
  const draw = (ox: number, oy: number, col: string) => {
    g.fillStyle = col;
    for (let i = 0; i < s.length; i++) {
      const m = GLYPH[s[i]];
      if (!m) continue;
      for (let k = 0; k < 15; k++) if (m[k] === '1') g.fillRect(x + ox + i * 4 + (k % 3), y + oy + Math.floor(k / 3), 1, 1);
    }
  };
  for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1], [1, -1], [-1, 1]]) draw(ox, oy, INK);
  draw(0, 0, color);
}
const labels = new Map<string, HTMLCanvasElement>();
function label(s: string, color: string) {
  const k = s + color;
  let c = labels.get(k);
  if (!c) {
    c = document.createElement('canvas');
    c.width = s.length * 4 + 1; c.height = 7;
    const g = c.getContext('2d')!;
    if (/^[0-9#]+$/.test(s)) pixText(g, s, 1, 1, color); else letters(g, s, 1, 1, color);
    labels.set(k, c);
  }
  return c;
}
function tag(g: CanvasRenderingContext2D, e: Ent, s: string, color: string, dy: number, box = false) {
  const p = proj(e.x, e.z, e.h);
  const img = label(s, color);
  const x = Math.round(p.x - img.width / 2), y = Math.round(p.y) - dy;
  if (box) { g.fillStyle = INK; g.fillRect(x - 2, y - 2, img.width + 3, img.height + 3); }
  g.drawImage(img, x, y - 1);
  return { x, y };
}

// ---------------------------------------------------------------- the plan
// You build the whole combo first: every link is chosen from what the links before it leave open (the court
// shows the plan as numbered routes, nobody moves yet). When the finish is picked, GO plays it all in one go.
/** steps[0] is the set as it is; steps[i + 1] is the court after link i. */
let steps: Step[] = [];
let chainActs: Act[] = [];
let finishAct: Act | null = null;
let puzzling = false;
let busy = false;
let hover: Opt | null = null;
const top = () => steps[steps.length - 1];
/** The state the next link is chosen from (null outside a puzzle). */
let s: S | null = null;

/** The routes of one link: from the step it starts on to the step it leads to (null for a finish). */
function actMarks(from: Step, a: Act, to: Step | null): Mark[] {
  const P = (i: number) => wp(from.off[i]);
  const m: Mark[] = [];
  // A run needs the step it leads to (a link that does not work has none: nothing to draw).
  if (!to && !FINISH.has(a.k)) return m;
  switch (a.k) {
    case 'drive': m.push(runM(P(a.who), wp(to!.off[a.who]), C_DRIVE)); break;
    case 'cut': case 'space': m.push(runM(P(a.who), wp(to!.off[a.who]))); break;
    case 'screen': {
      const via = to!.via[a.who];
      const tgt = via ?? to!.off[a.who];
      m.push(runM(P(a.who), wp(tgt), C_RUN, true));
      if (via) m.push(runM(wp(via), wp(to!.off[a.who]), C_GOOD));
      break;
    }
    case 'pass': m.push(ballM(P(a.who), P(a.to))); break;
    case 'oop': m.push(ballM(P(a.who), P(a.to), true)); break;
    case 'shoot': case 'layup': m.push({ a: at(P(a.who), 2.2), b: { x: HOOP.x, z: HOOP.z, h: HOOP.h + 0.1 }, apex: 1.4, shape: 'dot', color: C_BALL }); break;
    case 'dunk': break;
  }
  // The defenders' answer.
  if (to) to.def.forEach((p, d) => { const q = from.def[d]; if (Math.hypot(p.x - q.x, p.z - q.z) > 0.3) m.push(runM(wp(q), wp(p), C_DEF)); });
  return m;
}
/** Where a link starts (for its number on the court). */
const linkStart = (from: Step, a: Act) => wp(from.off[a.who]);

view.underlay = (g) => {
  if (!s || !puzzling) return;
  const t = performance.now() / 1000;
  const st = hover && hover.ok && !FINISH.has(hover.a.k) && !finishAct ? nextStep(top(), hover.a) : top();
  // Open men where the plan leaves them: a green ring.
  for (let i = 0; i < 5; i++) if (isOpen(st.s, i)) ring(g, wp(st.off[i]), C_GOOD, 0.75, false, t);
  // The rim: gold when a dunk is on, red while a rim protector guards it.
  const rim = { x: HOOP.x - 0.6, z: HOOP.z };
  const x = st.s;
  if (protectedRim(x)) ring(g, rim, C_BAD, 1.4, true, t);
  else if (x.loc.some((l, i) => l === 'rim' && isOpen(x, i))) ring(g, rim, C_BALL, 1.4, false, t);
};
view.overlay = (g) => {
  const t = performance.now() / 1000;
  if (s && puzzling) {
    // The plan so far, numbered; then the link under the cursor.
    chainActs.forEach((a, i) => {
      for (const m of actMarks(steps[i], a, steps[i + 1])) drawMark(g, m, t);
    });
    if (finishAct) for (const m of actMarks(top(), finishAct, null)) drawMark(g, m, t);
    if (hover && hover.ok && !finishAct) for (const m of actMarks(top(), hover.a, FINISH.has(hover.a.k) ? null : nextStep(top(), hover.a))) drawMark(g, m, t);
    if (!finishAct) {
      // The selected player: where he can go (a target per choice; the one under the cursor is drawn in full).
      const p0 = wp(top().off[sel]);
      ring(g, p0, C_DRIVE, 0.6, true, t);
      for (const o of optsOf(s, sel)) if (o.ok) target(g, optTarget(o), o.a.k === 'pass' || o.a.k === 'oop' || FINISH.has(o.a.k) ? C_BALL : C_RUN, !!hover && JSON.stringify(hover.a) === JSON.stringify(o.a), t);
    }
    [...chainActs, ...(finishAct ? [finishAct] : [])].forEach((a, i) => {
      const p = proj(linkStart(steps[Math.min(i, steps.length - 1)], a).x, linkStart(steps[Math.min(i, steps.length - 1)], a).z);
      const img = label(String(i + 1), '#fff7ea');
      const x = Math.round(p.x) + 6, y = Math.round(p.y) - 6 - (i % 2) * 8;
      g.fillStyle = '#ff9f1c'; g.fillRect(x - 3, y - 3, img.width + 5, img.height + 5);
      g.fillStyle = INK; g.fillRect(x - 2, y - 2, img.width + 3, img.height + 3);
      g.drawImage(img, x, y - 1);
    });
  }
  // Numbers, the ball marker, the defenders' traits (crossed out when the plan gets rid of them).
  OFF.forEach((e, i) => {
    tag(g, e, String(TEAMS[0][i].num), '#fff7ea', 40);
    if (e === holder && !ball.free) {
      const p = proj(e.x, e.z, e.h);
      g.fillStyle = INK; g.fillRect(Math.round(p.x) - 2, Math.round(p.y) - 47, 5, 3);
      g.fillStyle = '#ff9f1c'; g.fillRect(Math.round(p.x) - 1, Math.round(p.y) - 47, 3, 1); g.fillRect(Math.round(p.x), Math.round(p.y) - 46, 1, 1);
    }
  });
  const shownState = playing ?? s;
  if (shownState) DEF.forEach((e, d) => {
    const tr = TRAIT_INFO[shownState.traits[d]];
    const out = shownState.on[d] < 0 || shownState.dragged[d];
    const q = tag(g, e, tr.tag, out ? '#6b5a8e' : tr.color, 42, true);
    if (out) bigX(g, q.x + 7, q.y + 2, '#b9a8d8');
  });
};
/** While the combo plays, the defenders' tags follow the step being played. */
let playing: S | null = null;

// ---------------------------------------------------------------- the command panel
const ACT_NAME = (a: Act): string => {
  switch (a.k) {
    case 'drive': return `${num(a.who)} DRIVE`;
    case 'pass': return `${num(a.who)} PASS ${num(a.to)}`;
    case 'cut': return `${num(a.who)} CUT`;
    case 'screen': return `${num(a.who)} SCREEN ${num(a.to)}`;
    case 'space': return `${num(a.who)} SPACE`;
    case 'dunk': return `${num(a.who)} DUNK!`;
    case 'oop': return `ALLEY-OOP ${num(a.to)}!`;
    case 'layup': return `${num(a.who)} LAYUP`;
    case 'shoot': return `${num(a.who)} SHOOT 3`;
  }
};
const ACT_LINE = (o: Opt, st: S): string => {
  const a = o.a;
  if (!o.ok) {
    if (o.why === 'LOCK') return 'His man is a LOCK: he can not be beaten or screened.';
    if (o.why === 'COVERED') return 'Covered.';
    return `${o.why} follows him on the cut.`;
  }
  switch (a.k) {
    case 'drive': return 'Beat his man to the rim. A HELP defender leaves his own man to stop him.';
    case 'pass': return `Ball to ${num(a.to)}, he is open.`;
    case 'cut': return 'Cut to the rim: free if his man is gone (or a NAP).';
    case 'screen': return st.on.some((d, k) => d === a.to && st.traits[k] === 'swap') ? 'They SWAP: the screener rolls to the rim free.' : `Screen his man out: ${num(a.to)} gets free.`;
    case 'space': return 'Run to the corner and drag his HELP / TALL man out of the paint.';
    case 'dunk': return 'Nobody between him and the rim: SLAM.';
    case 'oop': return 'Throw it up, he finishes in the air: SLAM.';
    case 'layup': return `${Math.round(finish(st, a).make * 100)}% for 2. Not a dunk: someone is in the way.`;
    case 'shoot': return `${Math.round(finish(st, a).make * 100)}% for 3.`;
  }
};
let shown: Opt[] = [];
// Player first, then where: pick a player (a button or on the court), his choices are places and teammates
// (RUN TO THE RIM, PASS TO #11...), also drawn on the court as targets you can click.
/** The player whose choices are shown (the ball handler by default). */
let sel = 0;
/** An option said as where it goes. */
function optName(o: Opt, st: S): string {
  const a = o.a;
  switch (a.k) {
    case 'drive': return 'DRIBBLE TO THE RIM';
    case 'pass': return `PASS TO ${num(a.to)}`;
    case 'oop': return `LOB TO ${num(a.to)} &middot; ALLEY-OOP!`;
    case 'cut': return 'RUN TO THE RIM';
    case 'screen': return `BLOCK ${num(a.to)}'S MAN`;
    case 'space': return 'RUN TO THE CORNER';
    case 'dunk': return 'DUNK!';
    case 'layup': return `LAYUP &middot; ${Math.round(finish(st, a).make * 100)}%`;
    case 'shoot': return `SHOOT A 3 &middot; ${Math.round(finish(st, a).make * 100)}%`;
  }
}
const slam = (o: Opt) => o.ok && (o.a.k === 'dunk' || o.a.k === 'oop');
const optsOf = (st: S, i: number) => options(st).filter((o) => o.a.who === i);
/** Back to the ball handler (after every link), or the first teammate who still has something to do. */
function autoSel() {
  if (!s) return;
  const st = s;
  const order = [st.ball, 0, 1, 2, 3, 4];
  sel = order.find((i) => optsOf(st, i).some((o) => o.ok)) ?? st.ball;
}
function render() {
  if (!s) return;
  const st = s;
  const all = [...chainActs, ...(finishAct ? [finishAct] : [])];
  $('chain').innerHTML = all.map((a, i) => `<span class="lk ${FINISH.has(a.k) ? 'end' : ''}">${i + 1} ${ACT_NAME(a)}</span>`).join('<i>&#9658;</i>') || `<span class="lk dim">${num(st.ball)} HAS THE BALL</span>`;
  $('undo').toggleAttribute('disabled', !all.length);
  $('reset').toggleAttribute('disabled', !all.length);
  const present = [...new Set(st.traits)];
  $('legend').innerHTML = present.map((t) => `<span><b style="background:${TRAIT_INFO[t].color}">${TRAIT_INFO[t].tag}</b>${TRAIT_INFO[t].line}</span>`).join('');
  shown = [];
  if (finishAct) {
    const f = finish(st, finishAct);
    const what = f.make >= 1 ? `a sure <b>${f.kind === 'oop' ? 'ALLEY-OOP' : 'DUNK'}</b> for ${f.pts}${f.andOne ? ' (AND ONE)' : ''}` : `a shot: ${Math.round(f.make * 100)}% for ${f.pts}`;
    $('opts').innerHTML = `<div class="ready"><span>COMBO x${f.links} &middot; ends in ${what}</span><button class="gobtn" id="gobtn">GO! &#9658;</button></div>`;
    line(null);
    return;
  }
  // The five, the selected one lit.
  const chips = [0, 1, 2, 3, 4].map((i) => {
    const list = optsOf(st, i);
    const n = list.filter((o) => o.ok).length;
    const ball = i === st.ball;
    const what = st.acted[i] && !ball ? 'DONE' : ball ? 'BALL' : n ? `${n} MOVE${n > 1 ? 'S' : ''}` : 'WAITS';
    return `<button class="pc ${i === sel ? 'on' : ''} ${list.some(slam) ? 'hot' : ''}" data-who="${i}" ${n ? '' : 'disabled'}><b>${num(i)}</b><small>${ball ? '&#9679; ' : ''}${what}</small></button>`;
  }).join('');
  const list = optsOf(st, sel);
  const btn = (o: Opt) => {
    const id = shown.push(o) - 1;
    return `<button class="op ${slam(o) ? 'slam' : ''} k-${o.a.k}" data-k="${id}" ${o.ok ? '' : 'disabled aria-disabled="true"'}>${optName(o, st)}${o.ok ? '' : ` <em>${o.why}</em>`}</button>`;
  };
  // Good ones first.
  const sorted = [...list.filter((o) => o.ok), ...list.filter((o) => !o.ok)];
  $('opts').innerHTML = `<div class="pcs">${chips}</div><div class="sub"><span class="sub-t">${num(sel)} ${POS[sel]}${sel === st.ball ? ' (BALL)' : ''}:</span>${sorted.map(btn).join('')}</div>`;
}
$('opts').addEventListener('pointerover', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('.op[data-k]');
  if (!puzzling || !b) return;
  hover = shown[+b.dataset.k!]; line(hover);
});
$('opts').addEventListener('pointerout', () => { hover = null; line(null); });
$('opts').addEventListener('focusin', (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>('.op[data-k]'); if (b && puzzling) { hover = shown[+b.dataset.k!]; line(hover); } });
$('opts').addEventListener('click', (e) => {
  unlockAudio();
  const t = e.target as HTMLElement;
  if (t.closest('#gobtn')) { runCombo(); return; }
  if (!puzzling || busy) return;
  const w = t.closest<HTMLElement>('[data-who]');
  if (w) { sel = +w.dataset.who!; hover = null; sfx.tick(); render(); return; }
  const b = t.closest<HTMLElement>('.op[data-k]');
  const o = b ? shown[+b.dataset.k!] : null;
  if (o?.ok) addLink(o.a);
});

// The court is clickable too: a player selects him, a target of the selected player plays it.
/** Where an option goes on the court (world coordinates). */
function optTarget(o: Opt): { x: number; z: number } {
  const cur = top(), a = o.a;
  if (a.k === 'pass' || a.k === 'oop') return wp(cur.off[a.to]);
  if (FINISH.has(a.k)) return { x: HOOP.x - 0.3, z: HOOP.z };
  const nx = nextStep(cur, a);
  return wp(nx.via[a.who] ?? nx.off[a.who]);
}
function canvasPt(e: PointerEvent) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) * (W / r.width), y: (e.clientY - r.top) * (H / r.height) };
}
/** What is under the pointer: a target of the selected player first, then a player. */
function pick(e: PointerEvent): { o?: Opt; who?: number } | null {
  if (!s || !puzzling || busy || finishAct) return null;
  const c = canvasPt(e);
  const d = (p: { x: number; y: number }) => Math.hypot(p.x - c.x, p.y - c.y);
  let best: { o?: Opt; who?: number } | null = null, bd = 9;
  for (const o of optsOf(s, sel)) {
    if (!o.ok) continue;
    const q = optTarget(o), p = proj(q.x, q.z);
    if (d(p) < bd) { bd = d(p); best = { o }; }
  }
  if (best) return best;
  bd = 11;
  top().off.forEach((q, i) => { const p = proj(WX(q.x), q.z); const dd = d({ x: p.x, y: p.y - 8 }); if (dd < bd) { bd = dd; best = { who: i }; } });
  return best;
}
canvas.addEventListener('pointermove', (e) => {
  const p = pick(e);
  canvas.style.cursor = p ? 'pointer' : '';
  if (!puzzling || finishAct) return;
  const h = p?.o ?? null;
  if (h !== hover && (h || canvasHover)) { hover = h; canvasHover = !!h; line(h); }
});
let canvasHover = false;
canvas.addEventListener('pointerleave', () => { if (canvasHover) { hover = null; canvasHover = false; line(null); } });
canvas.addEventListener('click', (e) => {
  unlockAudio();
  const p = pick(e as PointerEvent);
  if (!p) return;
  if (p.o) { canvasHover = false; addLink(p.o.a); return; }
  if (p.who !== undefined && s && optsOf(s, p.who).some((o) => o.ok)) { sel = p.who; hover = null; sfx.tick(); render(); }
});
function lineText(text: string) {
  let el = document.getElementById('cbline');
  if (!el) { el = document.createElement('div'); el.id = 'cbline'; el.className = 'cb-line'; $('cmd').insertBefore(el, $('legend')); }
  el.textContent = text;
}
function line(o: Opt | null) {
  lineText(finishAct ? 'Your play is drawn on the court. GO runs it all at once (UNDO to change it).'
    : o && s ? ACT_LINE(o, s) : 'Pick a player, then where he goes (or click his targets on the court). Nobody moves until GO. Green rings: open men. Gold rim: a dunk is on.');
}
$('undo').addEventListener('click', () => undo());
$('reset').addEventListener('click', () => { if (!puzzling || busy) return; steps = [steps[0]]; chainActs = []; finishAct = null; s = top().s; autoSel(); sfx.tick(); render(); });
addEventListener('keydown', (e) => {
  if (!puzzling || busy) return;
  if (e.key === 'Backspace') { e.preventDefault(); undo(); }
  else if (e.key === 'Enter' && finishAct) { e.preventDefault(); runCombo(); }
});
function undo() {
  if (!puzzling || busy) return;
  if (finishAct) finishAct = null;
  else if (chainActs.length) { chainActs.pop(); steps.pop(); }
  else return;
  s = top().s;
  autoSel();
  sfx.tick();
  render();
}
/** Add a link to the plan (nothing moves yet). */
function addLink(a: Act) {
  if (!s || !puzzling || busy || finishAct) return;
  hover = null;
  if (FINISH.has(a.k)) { finishAct = a; sfx.good(); render(); return; }
  steps.push(nextStep(top(), a));
  chainActs.push(a);
  s = top().s;
  autoSel();
  sfx.coin();
  render();
}

/**
 * GO: the whole combo as one play. Everybody starts almost together (a link every STAGGER seconds), the ball
 * waits for nobody but the man it goes to: a pass leaves so that it lands as the receiver gets to his spot, the
 * alley-oop lob as the cutter takes off. Then the finish.
 */
const STAGGER = 0.28;
const RUN = 8.5;
async function runCombo() {
  if (!puzzling || busy || !finishAct) return;
  busy = true;
  puzzling = false;
  $('cmd').classList.remove('live');
  hover = null;
  const fin = finishAct;
  const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.z - b.z);
  const runT = (a: Pt, b: Pt, sp = RUN) => (dist(a, b) < 0.05 ? 0 : Math.max(0.2, dist(a, b) / sp));
  /** When each attacker is done moving, and when the ball is ready in the hands of its holder. */
  const doneAt = [0, 0, 0, 0, 0];
  let ballAt = 0;
  const jobs: Promise<unknown>[] = [];
  const at = (t: number, fn: () => Promise<unknown> | void) => jobs.push((async () => { await wait(Math.max(0, t)); await fn(); })());
  const bump = (i: number) => { $('combo').innerHTML = `COMBO <b>x${i + 1}</b>`; sfx.coin(); };
  for (let i = 0; i < chainActs.length; i++) {
    const a = chainActs[i], from = steps[i], to = steps[i + 1];
    let start = i * STAGGER;
    if (a.k === 'pass') {
      // A lead pass to where he is going, caught as he gets there.
      const fl = Math.max(0.28, dist(from.off[a.who], to.off[a.to]) / 16);
      const catchT = Math.max(start + fl, ballAt + fl, doneAt[a.to]);
      const dest = wp(to.off[a.to]);
      at(catchT - fl, () => { bump(i); playing = to.s; return pass(OFF[a.who], OFF[a.to], false, dest); });
      ballAt = catchT;
      continue;
    }
    if (a.k === 'drive') start = Math.max(start, ballAt);
    const who = a.who;
    const via = to.via[who];
    const path = via ? runT(from.off[who], via, RUN + 0.5) + runT(via, to.off[who], RUN + 0.5) : runT(from.off[who], to.off[who], a.k === 'drive' ? RUN + 0.5 : RUN);
    at(start, async () => {
      bump(i);
      playing = to.s;
      if (a.k === 'drive' || a.k === 'cut') pxsfx.squeak();
      if (via) { await go(OFF[who], WX(via.x), via.z, { speed: RUN + 0.5 }); sfx.clash(); await go(OFF[who], WX(to.off[who].x), to.off[who].z, { speed: RUN + 0.5 }); }
      else {
        if (a.k === 'screen') setTimeout(() => sfx.clash(), Math.max(0, path - 0.1) * 1000 / view.speed);
        await go(OFF[who], WX(to.off[who].x), to.off[who].z, { speed: a.k === 'drive' ? RUN + 0.5 : RUN });
      }
    });
    doneAt[who] = start + path;
    if (a.k === 'drive') ballAt = doneAt[who];
    // The defenders answer at the same time.
    to.def.forEach((p, d) => {
      const q = from.def[d];
      if (dist(p, q) > 0.3) at(start + 0.12, () => go(DEF[d], WX(p.x), p.z, { def: true, speed: RUN - 0.5 }));
    });
  }
  // The finish, timed with the last runs.
  const last = top();
  const shooter = fin.k === 'oop' ? fin.to : fin.who;
  const lob = fin.k === 'oop' ? Math.max(0.28, dist(last.off[fin.who], last.off[fin.to]) / 10) : 0;
  const tFin = Math.max(ballAt, doneAt[shooter] - lob, (chainActs.length - 1) * STAGGER + 0.3);
  at(tFin, async () => { bump(chainActs.length); playing = last.s; await doFinish(last.s, fin, wp(last.off[shooter])); });
  await Promise.all(jobs);
  playing = null;
  busy = false;
}

// ---------------------------------------------------------------- clocks and the board
const score: [number, number] = [0, 0];
let gameClock = GAME_SECONDS;
let shotClock = SHOT_CLOCK;
let possK = 0;
const fmt = (t: number) => { const c = Math.max(0, Math.ceil(t)); return `${Math.floor(c / 60)}:${String(c % 60).padStart(2, '0')}`; };
function hud() {
  $('t0').textContent = String(score[0]); $('t1').textContent = String(score[1]);
  $('b0').textContent = String(score[0]); $('b1').textContent = String(score[1]);
  $('tclock').textContent = fmt(gameClock); $('bclock').textContent = fmt(gameClock);
  const sc = Math.max(0, Math.ceil(shotClock));
  $('tshot').textContent = String(sc);
  $('tshot').classList.toggle('low', sc <= 5);
}
function board(show: boolean) {
  $('board').classList.toggle('show', show);
  if (show) { $('opts').innerHTML = ''; $('legend').innerHTML = ''; $('chain').innerHTML = ''; $('combo').innerHTML = ''; document.getElementById('cbline')?.replaceChildren(); }
}
const msg = (h: string) => { $('bmsg').innerHTML = h; };
/** Run the game clock down on the board (seconds of game time over real time). */
async function runClock(sec: number, real: number) {
  const steps = Math.max(1, Math.round(real * 20));
  for (let i = 0; i < steps; i++) { gameClock = Math.max(0, gameClock - sec / steps); hud(); await wait(real / steps); if (gameClock <= 0) break; }
}

let solved: (() => void) | null = null;
async function doFinish(st: S, a: Act, target?: { x: number; z: number }) {
  puzzling = false;
  const f = finish(st, a);
  const shooter = OFF[f.shooter];
  if (a.k === 'oop') {
    await pass(OFF[a.who], shooter, true, target);
    say('ALLEY-OOP!');
    await dunk(shooter, true);
  } else if (a.k === 'dunk') {
    say('SLAM!');
    await dunk(shooter, false);
  }
  let made = f.make >= 1;
  if (a.k === 'layup' || a.k === 'shoot') {
    made = rnd() < f.make;
    await jumper(shooter, made, a.k === 'layup');
    say(made ? (a.k === 'shoot' ? 'SPLASH!' : 'BUCKET!') : 'NO GOOD');
    if (made) cheer(); else pxsfx.ooh();
  }
  await wait(0.9);
  if (made) {
    score[0] += f.pts;
    hud();
    if (f.andOne) { say(`COMBO x${f.links} · AND ONE!`); sfx.levelUp(); } else if (f.make >= 1) { say(`COMBO x${f.links}`); sfx.good(); }
    await wait(1.0);
  }
  solved?.();
}

/** Your possession: a puzzle on the court, with the shot clock running in real time. */
async function yourBall() {
  const target = [2, 3, 3, 4][Math.min(3, possK)] ?? 4;
  possK++;
  const pz = makePuzzle(target);
  steps = [mkStep(pz.s, [null, null, null, null, null], null)];
  chainActs = []; finishAct = null; playing = null;
  s = pz.s;
  give(OFF[s.ball]);
  place(steps[0], true);
  shotClock = SHOT_CLOCK;
  hud();
  board(false);
  say(`DUNK IN ${pz.sol.length}`);
  puzzling = true;
  autoSel();
  render(); line(null);
  $('cmd').classList.add('live');
  let last = performance.now();
  let timer = 0;
  const done = new Promise<void>((res) => { solved = res; });
  const tick = () => {
    const now = performance.now();
    const dt = (now - last) / 1000 * speedBase;
    last = now;
    if (puzzling && !busy) { shotClock -= dt; gameClock = Math.max(0, gameClock - dt); hud(); }
    if (puzzling && !busy && shotClock <= 0) {
      // Time is up: a finished plan still gets played; an unfinished one is a violation.
      if (finishAct) { runCombo(); timer = requestAnimationFrame(tick); return; }
      puzzling = false; say('SHOT CLOCK!'); sfx.buzzer(); setTimeout(() => solved?.(), 1200); return;
    }
    timer = requestAnimationFrame(tick);
  };
  timer = requestAnimationFrame(tick);
  await done;
  cancelAnimationFrame(timer);
  puzzling = false;
  $('cmd').classList.remove('live');
  hover = null;
}
async function theirBall() {
  board(true);
  msg('RIVAL BALL&hellip;');
  const use = 14 + rnd() * 10;
  await runClock(use, 1.6);
  const pts = rivalPossession();
  score[1] += pts;
  hud();
  msg(pts ? `<b class="them">RIVAL +${pts}</b>` : '<b>RIVAL MISSES!</b>');
  if (pts) sfx.bad(); else sfx.good();
  await wait(1.1);
}

async function matchLoop() {
  for (;;) {
    score[0] = score[1] = 0; gameClock = GAME_SECONDS; possK = 0; hud();
    board(true);
    msg('Every possession is a puzzle: chain your moves until somebody can <b>DUNK</b>. Long combos earn an <b>AND ONE</b>.');
    $('bgo').hidden = false; $('bgo').textContent = 'PLAY';
    await new Promise<void>((res) => { $('bgo').onclick = () => { unlockAudio(); sfx.tap(); res(); }; });
    $('bgo').hidden = true;
    while (gameClock > 0) {
      board(true);
      msg('<b>YOUR BALL!</b>');
      sfx.whistle();
      await wait(0.9);
      await yourBall();
      if (gameClock <= 0) break;
      board(true);
      await theirBall();
    }
    board(true);
    const won = score[0] > score[1], tie = score[0] === score[1];
    msg(`<b>FINAL</b> &middot; ${tie ? 'TIE GAME' : won ? '<b class="you">YOU WIN!</b>' : '<b class="them">YOU LOSE</b>'}`);
    if (won) { sfx.levelUp(); cheer(); } else sfx.buzzer();
    $('bgo').hidden = false; $('bgo').textContent = 'PLAY AGAIN';
    await new Promise<void>((res) => { $('bgo').onclick = () => { sfx.tap(); res(); }; });
  }
}

// Hook for automated checks.
(window as unknown as { __slam: unknown }).__slam = {
  get puzzling() { return puzzling && !busy; },
  get state() { return { s, score, gameClock, shotClock, chain: chainActs, finish: finishAct }; },
  options: () => (s ? options(s) : []),
  play: (a: Act) => addLink(a),
  go: () => runCombo(),
  solve: () => (s ? solve(s) : null),
  start: () => $('bgo').click(),
  setSpeed: (k: number) => { speedBase = k; view.speed = k; },
};

hud();
loadAtlas().then(() => {
  startScene(canvas, app.querySelector<HTMLElement>('.word')!);
  [...OFF, ...DEF].forEach((e) => anim(e, 'Idle', 120, true));
  matchLoop();
}).catch(() => { app.innerHTML = '<p style="padding:24px">Could not load the game art. Reload to try again.</p>'; });

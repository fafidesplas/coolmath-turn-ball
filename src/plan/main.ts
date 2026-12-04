// Turn Ball Plan (page /plan/): 3v3 on one hoop, seen from above. You see what the other side is about to do
// and give every player an order; the court shows what will happen before you press GO. Rules: rules.ts.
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
  DEF_INFO, HEAT_MAX, POSS, SETS, SPOTS, TURNS, aiIntents, aiOrders, cleaner, defOptions, defaultIntents, defaultOrders, makeChance,
  next, offOptions, onMan, resolve, type DefK, type OffOrder, type P2, type Quality, type Result, type SpotId, type State,
} from './rules';

const rnd = Math.random;
/** Normal animation speed (tests raise it). */
let speedBase = 1;
/** Half-court meters to court x (the right half of the full court). */
const WX = (x: number) => 14 + x;
const wp = (p: P2) => ({ x: WX(p.x), z: p.z });
const spotW = (s: SpotId) => wp(SPOTS[s]);

// ---------------------------------------------------------------- page
setSize(320, 234);
view.mode = 'top';
setFullCourt();
layoutFans();
view.goal = 24;
const app = document.getElementById('app')!;
app.innerHTML = `
  <div class="stage">
    <canvas width="${W}" height="${H}" aria-label="The half court seen from above: three against three"></canvas>
    <div class="word" aria-live="polite"></div>
    <div class="score"><span class="sc you"><i class="mk home"></i>SUN <b id="s0">0</b></span><span class="to" id="possn"></span><span class="sc them"><b id="s1">0</b> RIVAL<i class="mk away"></i></span></div>
    <a class="modes" href="../menu/">&#9776; MODES</a>
    <div class="heat" id="heat" aria-label="Heat"></div>
  </div>
  <div class="cmd pl" id="cmd">
    <div class="c-head"><span class="c-title" id="ctitle"></span><span class="pips" id="pips"></span></div>
    <div class="c-read" id="cread"></div>
    <div class="pl-rows" id="prows"></div>
    <div class="pl-chips" id="chips"></div>
    <div class="pl-foot"><div class="pl-out" id="pout" aria-live="polite"></div><button class="pl-go" id="go">GO &#9658;</button></div>
  </div>`;
const canvas = app.querySelector('canvas')!;
const $ = (id: string) => document.getElementById(id)!;
function fit() {
  const k = Math.max(1, Math.floor(Math.min((innerWidth - 32) / W, (innerHeight - 270) / H)));
  canvas.style.width = `${W * k}px`;
  canvas.style.height = `${H * k}px`;
  $('cmd').style.width = `${Math.max(W * k, 320)}px`;
}
addEventListener('resize', fit);
fit();

// ---------------------------------------------------------------- teams
interface Pl { name: string; num: number; skin: string; hair: string; hairStyle: number }
const TEAMS: Pl[][] = [
  [{ name: 'Pip', num: 3, skin: '#c98a5a', hair: '#2e222f', hairStyle: 1 }, { name: 'Luz', num: 11, skin: '#e0b090', hair: '#6b3a2a', hairStyle: 4 }, { name: 'Mo', num: 55, skin: '#5a3825', hair: '#1b1029', hairStyle: -1 }],
  [{ name: 'Jax', num: 1, skin: '#7a4a32', hair: '#1b1029', hairStyle: 3 }, { name: 'Ruby', num: 8, skin: '#f0c6a0', hair: '#b23a48', hairStyle: 2 }, { name: 'Fern', num: 50, skin: '#6b4430', hair: '#3a2a55', hairStyle: 0 }],
];
const ents: Ent[][] = TEAMS.map((t, k) => t.map((p, i) => ent({ skin: p.skin, hair: p.hair, hairStyle: p.hairStyle, kit: k === 0 ? HOME : AWAY }, 20 + i, 4 + i * 3, 'Idle')));
players.length = 0;
players.push(...ents[0], ...ents[1]);

// ---------------------------------------------------------------- game state
let off: 0 | 1 = 0;
let st: State = { spots: SETS[0], handler: 0, hot: false, turn: 1 };
let orders: OffOrder[] = defaultOrders(st);
let intents: DefK[] = defaultIntents(st);
/** Selected player of your side (0..2). */
let sel = 0;
/** Planning (orders can be changed) or playing a turn out. */
let planning = false;
let preview: Result | null = null;
const score: [number, number] = [0, 0];
const possN: [number, number] = [0, 0];
const heat: [number, number] = [0, 0];
const you = () => off === 0;
const O = () => ents[off];
const D = () => ents[1 - off];
let holder: Ent | null = null;
function give(e: Ent | null) {
  ball.free = false; ball.flight = null; ball.bounce = null;
  for (const p of players) p.ball = p === e;
  holder = e;
}

// ---------------------------------------------------------------- moving players
async function go(e: Ent, x: number, z: number, o: { speed?: number; def?: boolean } = {}) {
  const d = Math.hypot(x - e.x, z - e.z);
  if (d < 0.05) return;
  const dur = Math.max(0.25, d / (o.speed ?? 6));
  if (Math.abs(x - e.x) > 0.1) face(e, x > e.x);
  anim(e, e.ball ? 'Run_Ball' : o.def && d < 2.5 ? 'Slide' : d > 3 ? 'Sprint' : 'Run', 80, true);
  move(e, x, z, dur);
  await wait(dur);
  settle(e, !!o.def);
}
function settle(e: Ent, def: boolean) {
  if (def) { face(e, false); anim(e, 'Idle_2', 110, true); return; }
  face(e, true);
  if (e.ball) dribble(e); else anim(e, 'Idle', 120, true);
}
function pass(from: Ent, to: Ent, lob = false): Promise<void> {
  face(from, to.x > from.x);
  anim(from, lob ? 'Free_Throw' : 'Jab', 60);
  const d = Math.hypot(to.x - from.x, to.z - from.z);
  const dur = Math.max(0.3, d / (lob ? 9 : 14));
  return new Promise((res) => throwBall(from, to.x, to.z, lob ? 2.4 : 1.3, lob ? 1.6 : 0.25, dur, () => { give(to); settle(to, false); res(); }));
}
/** Everyone to his starting spot for a turn: attackers on their spots, defenders a step toward the rim. */
async function setUp(fast = false) {
  const t: Promise<void>[] = [];
  st.spots.forEach((s, i) => { const p = spotW(s); t.push(go(O()[i], p.x, p.z, { speed: fast ? 20 : 6 })); });
  st.spots.forEach((s, i) => { const p = wp(onMan(s)); t.push(go(D()[i], p.x, p.z, { def: true, speed: fast ? 20 : 6 })); });
  await Promise.all(t);
}

// ---------------------------------------------------------------- shots
async function shot(e: Ent, zone: 'rim' | 'mid' | 'three', made: boolean, closer: Ent, q: Quality) {
  const HX = HOOP.x, HZ = HOOP.z;
  const dunk = zone === 'rim' && (q === 'open' || made && rnd() < 0.4);
  if (zone === 'rim') await go(e, HX - 1.0, HZ + (e.z > HZ ? 0.5 : -0.5), { speed: 8 });
  face(e, true);
  const tag = zone === 'rim' ? (dunk ? 'Dunk_3' : 'Layup') : zone === 'three' ? 'Jumpshot_2' : 'Jumpshot';
  const ms = 70;
  anim(e, tag, ms);
  const rel = Math.max(1, releaseIndex(tag)) * ms / 1000;
  if (zone === 'rim') { move(e, HX - 0.55, HZ, rel); jump(e, dunk ? 1.15 : 0.75, rel + 0.35); } else jump(e, 0.45, 0.65);
  if (q !== 'open') {
    go(closer, e.x + 0.6, e.z - 0.2, { speed: 9, def: true }).then(() => { anim(closer, zone === 'rim' ? 'Block_1' : 'Block_2', 70); jump(closer, 0.7, 0.55); });
  } else go(closer, (closer.x + e.x) / 2, (closer.z + e.z) / 2, { speed: 6, def: true });
  await wait(rel);
  if (dunk && made) {
    e.ball = false; ball.free = true;
    ball.flight = { fx: HX, fz: HZ, fh: 3.3, tx: HX, tz: HZ, th: 0.15, apex: 0, t: 0, dur: 0.4, done: () => { ball.bounce = { vx: -1.2, vz: 0.3, vh: 2.5 }; } };
    pxsfx.slam(); sfx.swish(); shake(0.3); swishNet();
    say('SLAM!'); cheer();
    await wait(1.1);
    return;
  }
  const dist = Math.hypot(HX - e.x, HZ - e.z);
  await new Promise<void>((res) => throwBall(e, HX, HZ, 3.2, zone === 'rim' ? 0.5 : 1 + dist * 0.15, zone === 'rim' ? 0.35 : 0.6 + dist * 0.06, () => {
    if (made) {
      sfx.swish(); swishNet();
      ball.flight = { fx: HX, fz: HZ, fh: 3.2, tx: HX - 0.2, tz: HZ, th: 0.15, apex: 0, t: 0, dur: 0.4, done: () => { ball.bounce = { vx: -0.8, vz: 0.3, vh: 2 }; } };
    } else {
      sfx.rim();
      ball.flight = { fx: HX, fz: HZ, fh: 3.2, tx: HX - 1.8, tz: HZ + (rnd() - 0.5) * 3, th: 0.3, apex: 0.8, t: 0, dur: 0.6, done: () => { ball.bounce = { vx: -1, vz: 0, vh: 1.5 }; } };
    }
    res();
  }));
  if (made) { say(zone === 'three' ? 'SPLASH!' : 'BUCKET!'); cheer(); } else { say('NO GOOD'); pxsfx.ooh(); }
  await wait(1.0);
}

// ---------------------------------------------------------------- marks on the court
// Same language as the other modes: arrowheads = a player runs, a bar at the end = a screen, dots = the ball in the
// air, crosses = the ball gets stolen, a double ring = the shot (green open, yellow contested, red tough).
type Shape = 'chev' | 'dot' | 'x';
const INK = '#1b1029';
const C_RUN = '#fff7ea', C_BALL = '#ffd166', C_DEF = '#7ee0ff', C_BAD = '#ff5c7a', C_DRIVE = '#ff9f1c';
const Q_COLOR: Record<Quality, string> = { open: '#3ddc97', contested: '#ffd166', tough: '#ff5c7a' };
const Q_WORD: Record<Quality, string> = { open: 'OPEN', contested: 'CONTESTED', tough: 'TOUGH' };
const DEF_COLOR: Record<DefK, string> = { guard: '#b9a8d8', deny: '#7ee0ff', help: '#c77dff', double: '#ff5c7a', press: '#ff5c7a', closeout: '#ffd166' };
function px(g: CanvasRenderingContext2D, x: number, y: number, c: string, w = 1, h = 1) { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), w, h); }
function mark1(g: CanvasRenderingContext2D, x: number, y: number, ux: number, uy: number, shape: Shape, c: string) {
  const X = Math.round(x), Y = Math.round(y);
  const both = (f: (col: string, o: number) => void) => { f(INK, 1); f(c, 0); };
  if (shape === 'dot') both((col, o) => px(g, X - 1, Y - 1 + o, col, 2, 2));
  else if (shape === 'x') both((col, o) => { for (let i = -1; i <= 1; i++) { px(g, X + i, Y + i + o, col); px(g, X + i, Y - i + o, col); } });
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
  const phase = (time * (m.shape === 'chev' ? 1.1 : 1.6)) % 1;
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
const ballM = (a: { x: number; z: number }, b: { x: number; z: number }, bad = false): Mark => ({ a: at(a, 1.2), b: at(b, 1.2), apex: 0.3, shape: bad ? 'x' : 'dot', color: bad ? C_BAD : C_BALL });
function ring(g: CanvasRenderingContext2D, p: { x: number; z: number }, color: string, r: number, dashed: boolean, time: number) {
  const pulse = 0.06 * Math.sin(time * 6);
  for (const [c, o] of [[INK, 1], [color, 0]] as const) {
    for (let a = 0; a < 28; a++) {
      if (dashed && a % 4 >= 2) continue;
      const t = (a / 28) * Math.PI * 2;
      const q = proj(p.x + Math.cos(t) * (r + pulse), p.z + Math.sin(t) * (r + pulse) * 1.3);
      px(g, q.x, q.y + o, c, 2, 1);
    }
  }
}
function bigX(g: CanvasRenderingContext2D, p: { x: number; z: number }, color = C_BAD) {
  const q = proj(p.x, p.z);
  for (const [c, o] of [[INK, 1], [color, 0]] as const) for (let i = -3; i <= 3; i++) { px(g, q.x + i, q.y - 8 + i + o, c, 2, 2); px(g, q.x + i, q.y - 8 - i + o, c, 2, 2); }
}
/** 3x5 letters for the intent tags (the shared pixel font has digits only). */
const GLYPH: Record<string, string> = {
  A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110', E: '111100110100111',
  G: '011100101101011', H: '101101111101101', L: '100100100100111', N: '110101101101101', O: '010101101101010',
  P: '110101110100100', R: '110101110101101', S: '011100010001110', U: '101101101101111', Y: '101101010010010',
  '?': '111001010000010',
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
    if (/^[0-9#+%]+$/.test(s)) pixText(g, s, 1, 1, color); else letters(g, s, 1, 1, color);
    labels.set(k, c);
  }
  return c;
}
/** A tag over a player's head (his number, or a defender's intent). */
function tag(g: CanvasRenderingContext2D, e: Ent, s: string, color: string, dy = 40, box = false) {
  const p = proj(e.x, e.z, e.h);
  const img = label(s, color);
  const x = Math.round(p.x - img.width / 2), y = Math.round(p.y) - dy;
  if (box) { g.fillStyle = INK; g.fillRect(x - 2, y - 2, img.width + 3, img.height + 3); }
  g.drawImage(img, x, y - 1);
}

/** Where the order of an attacker sends him (court x, z), for the routes. */
function orderMarks(st0: State, ord: OffOrder[], r: Result, hideBall: boolean): Mark[] {
  const m: Mark[] = [];
  const h = st0.handler;
  ord.forEach((o, i) => {
    const from = spotW(st0.spots[i]);
    if (o.k === 'move') m.push(runM(from, spotW(o.to)));
    else if (o.k === 'screen') m.push(runM(from, screenSpot(st0), C_RUN, true));
    else if (o.k === 'drive' && !hideBall) m.push(runM(from, spotW(o.to), C_DRIVE));
  });
  if (hideBall) return m;
  const ho = ord[h];
  const hEnd = spotW(r.end[h]);
  if (ho.k === 'pass') {
    const to = spotW(r.end[ho.to]);
    m.push(ballM(spotW(st0.spots[h]), r.kind === 'steal' ? wp(r.defEnd[r.thief]) : to, r.kind === 'steal'));
  }
  if (r.kind === 'shot') {
    const s = spotW(r.end[r.shooter]);
    const col = Q_COLOR[r.q];
    if (r.zone !== 'rim') m.push({ a: at(s, 2.2), b: { x: HOOP.x, z: HOOP.z, h: HOOP.h + 0.1 }, apex: 1.4, shape: 'dot', color: col });
  }
  void hEnd;
  return m;
}
/** A screener stands beside the ball handler, on the side of his defender. */
const screenSpot = (s: State) => { const p = spotW(s.spots[s.handler]); return { x: p.x + 0.7, z: p.z + (p.z < 7.5 ? 0.9 : -0.9) }; };

// ---------------------------------------------------------------- the overlay
/** AI offense's plan while you defend (only its runs are shown). */
let aiPlan: OffOrder[] | null = null;
view.underlay = (g) => {
  const t = performance.now() / 1000;
  if (!planning) return;
  // The selected player.
  const mine = you() ? O() : D();
  const e = mine[sel];
  ring(g, { x: e.x, z: e.z }, '#fff7ea', 0.75, false, t);
  if (!preview) return;
  if (you()) {
    // The shot (or the catch) this plan ends in, and who is left open.
    const r = preview;
    if (r.kind === 'shot') ring(g, spotW(r.end[r.shooter]), Q_COLOR[r.q], 0.9, false, t);
    else if (r.kind === 'continue') {
      const hEnd = spotW(r.end[r.newHandler]);
      ring(g, hEnd, r.hot ? Q_COLOR.open : '#fff7ea', 0.9, !r.hot, t);
    }
  } else {
    // Holes your intents leave: their men are open (dashed green ring).
    preview.open.forEach((o, i) => { if (o) ring(g, spotW(preview!.end[i]), Q_COLOR.open, 0.8, true, t); });
  }
};
view.overlay = (g) => {
  const t = performance.now() / 1000;
  if (planning && preview) {
    const r = preview;
    // Defenders: where each one goes given this plan (cyan), beaten ones get a cross.
    D().forEach((d, i) => {
      const to = wp(r.defEnd[i]);
      // A guard just follows his man (his tag says so): only the gambles and the beaten ones get a route.
      if (intents[i] === 'guard' && !r.beaten[i]) return;
      if (Math.hypot(to.x - d.x, to.z - d.z) > 0.4) drawMark(g, runM(d, to, r.beaten[i] ? '#6b5a8e' : C_DEF), t);
    });
    for (const m of orderMarks(st, you() ? orders : aiPlan!, r, !you())) drawMark(g, m, t);
    if (you()) {
      if (r.kind === 'steal' || r.kind === 'strip') bigX(g, wp(r.defEnd[r.thief]));
      if (r.kind === 'shot' && r.zone === 'rim') drawMark(g, runM(spotW(r.end[r.shooter]), { x: HOOP.x - 0.7, z: HOOP.z }, Q_COLOR[r.q]), t);
    }
  }
  // Numbers over everyone, the defenders' intents over them, a marker over the ball handler.
  for (const k of [0, 1] as const) ents[k].forEach((e, i) => {
    const num = String(TEAMS[k][i].num);
    tag(g, e, num, k === 0 ? '#fff7ea' : '#ffd166');
    if (e === holder && !ball.free) {
      const p = proj(e.x, e.z, e.h);
      g.fillStyle = INK; g.fillRect(Math.round(p.x) - 2, Math.round(p.y) - 47, 5, 3);
      g.fillStyle = '#ff9f1c'; g.fillRect(Math.round(p.x) - 1, Math.round(p.y) - 47, 3, 1); g.fillRect(Math.round(p.x), Math.round(p.y) - 46, 1, 1);
    }
  });
  if (planning) {
    D().forEach((d, i) => { const k = intents[i]; tag(g, d, DEF_INFO[k].tag, DEF_COLOR[k], 50, true); if (preview?.beaten[i]) bigX(g, { x: d.x, z: d.z }, '#b9a8d8'); });
    if (!you() && aiPlan) { const h = O()[st.handler]; tag(g, h, '?', '#ffd166', 60, true); }
    // Targets of the selected attacker's orders (tap one on the court).
    if (you()) for (const tg of targets()) {
      const p = proj(tg.x, tg.z);
      for (const [c, o] of [[INK, 1], [tg.color, 0]] as const) { px(g, p.x - 2, p.y - 1 + o, c, 5, 3); px(g, p.x - 1, p.y - 2 + o, c, 3, 5); }
    }
  }
};

// ---------------------------------------------------------------- orders, by tap on the court or the panel
interface Target { x: number; z: number; o: OffOrder; color: string }
/** Tap targets for the selected attacker: spots he can run or drive to, the rim to shoot (pass targets are players). */
function targets(): Target[] {
  if (!you() || !planning) return [];
  return offOptions(st, sel, orders).flatMap((o): Target[] => {
    if (o.k === 'move' || o.k === 'drive') { const p = spotW(o.to); return [{ ...p, o, color: o.k === 'drive' ? C_DRIVE : C_RUN }]; }
    if (o.k === 'shoot') return [{ x: HOOP.x - 0.2, z: HOOP.z + 1.2, o, color: C_BALL }];
    return [];
  });
}
/** Spot names from the attackers' side: facing the hoop, the top of the screen is their left. */
const SN = (s: SpotId) => (s.endsWith('U') ? 'LEFT ' : s.endsWith('D') && s !== 'R' ? 'RIGHT ' : '') + SPOTS[s].name.toUpperCase();
function orderName(i: number, o: OffOrder, team: Pl[]): string {
  switch (o.k) {
    case 'stay': return 'Stay';
    case 'hold': return 'Hold the ball';
    case 'shoot': return 'Shoot';
    case 'screen': return `Screen for #${team[st.handler].num}`;
    case 'move': return o.to === 'R' ? 'Cut to the rim' : `Run to the ${SN(o.to).toLowerCase()}`;
    case 'drive': return o.to === 'R' ? 'Drive to the rim' : `Drive to the ${SN(o.to).toLowerCase()}`;
    case 'pass': return `Pass to #${team[o.to].num}`;
  }
  void i;
}
const sameOrder = (a: OffOrder, b: OffOrder) => JSON.stringify(a) === JSON.stringify(b);

function setOrder(i: number, o: OffOrder) {
  orders[i] = o;
  // Orders that no longer fit (two players on one spot, a pass to the screener) go back to the default.
  for (let j = 0; j < 3; j++) if (j !== i && !offOptions(st, j, orders).some((x) => sameOrder(x, orders[j]))) orders[j] = defaultOrders(st)[j];
  sfx.tick();
  refresh();
}
function setIntent(i: number, k: DefK) { intents[i] = k; sfx.tick(); refresh(); }

function refresh() {
  if (!planning) return;
  preview = you() ? resolve(st, orders, intents) : resolve(st, aiPlan!.map((o, i) => (i === st.handler ? { k: 'hold' } as OffOrder : o)), intents);
  const team = TEAMS[you() ? 0 : 1];
  const mine = TEAMS[0];
  // Rows: one per player of yours, with his order.
  $('prows').innerHTML = mine.map((p, i) => {
    const what = you() ? orderName(i, orders[i], team) : DEF_INFO[intents[i]].name + ` <small>on #${TEAMS[1][i].num}</small>`;
    const ballMark = you() && i === st.handler ? '<i class="bl" aria-label="has the ball"></i>' : '';
    return `<button class="pl-row ${i === sel ? 'cur' : ''}" data-i="${i}"><b>#${p.num} ${p.name}</b>${ballMark}<span>${what}</span></button>`;
  }).join('');
  // Chips: the options of the selected player.
  if (you()) {
    $('chips').innerHTML = offOptions(st, sel, orders).map((o, k) => `<button class="chip ${sameOrder(o, orders[sel]) ? 'on' : ''} k-${o.k}" data-k="${k}">${orderName(sel, o, team)}</button>`).join('');
  } else {
    $('chips').innerHTML = defOptions(st, sel).map((k) => `<button class="chip ${k === intents[sel] ? 'on' : ''} d-${k}" data-d="${k}" title="${DEF_INFO[k].line}">${DEF_INFO[k].name}</button>`).join('');
  }
  // The outcome line.
  const r = preview;
  let out = '';
  if (you()) {
    const fire = heat[0] >= HEAT_MAX;
    if (r.kind === 'shot') {
      const q = fire ? cleaner(r.q) : r.q;
      const what = r.zone === 'rim' ? (q === 'open' ? 'DUNK' : 'LAYUP') : r.zone === 'three' ? 'THREE' : 'JUMPER';
      out = `<span class="q q-${q}">${Q_WORD[q]} ${what}</span> #${team[r.shooter].num} · ${Math.round(makeChance(r.zone, q) * 100)}% for ${r.pts}${fire ? ' <b class="fire">ON FIRE</b>' : ''}`;
    } else if (r.kind === 'steal') out = `<span class="q q-tough">STOLEN</span> #${TEAMS[1][r.thief].num} is in that lane`;
    else if (r.kind === 'strip') out = `<span class="q q-tough">STRIPPED</span> two men on the ball`;
    else if (r.kind === 'clock') out = `<span class="q q-tough">SHOT CLOCK</span> last turn: shoot!`;
    else out = r.hot ? `<span class="q q-open">OPEN CATCH</span> #${team[r.newHandler].num} will be open next turn` : `<span class="q q-contested">KEEP IT</span> nobody gets free`;
    if (r.tags.length) out += ` <b class="tagx">${r.tags[0]}!</b>`;
  } else {
    const holes = r.open.map((o, i) => (o ? `#${TEAMS[1][i].num}` : '')).filter(Boolean);
    out = holes.length ? `<span class="q q-tough">LEFT OPEN</span> ${holes.join(' ')}` : '<span class="q q-open">ALL COVERED</span> nobody is free';
    out += ` · <small>${DEF_INFO[intents[sel]].line}</small>`;
  }
  $('pout').innerHTML = out;
  pips();
}
function pips() {
  $('pips').innerHTML = Array.from({ length: TURNS }, (_, i) => `<i class="${i < st.turn - 1 ? 'used' : i === st.turn - 1 ? 'now' : ''}"></i>`).join('');
  $('heat').innerHTML = [0, 1].map((k) => `<span class="ht ${k ? 'them' : 'you'} ${heat[k] >= HEAT_MAX ? 'fire' : ''}">${Array.from({ length: HEAT_MAX }, (_, i) => `<i class="${i < heat[k] ? 'on' : ''}"></i>`).join('')}</span>`).join('');
}
$('prows').addEventListener('click', (e) => {
  unlockAudio();
  const b = (e.target as HTMLElement).closest<HTMLElement>('.pl-row');
  if (b && planning) { sel = +b.dataset.i!; sfx.tick(); refresh(); }
});
$('chips').addEventListener('click', (e) => {
  unlockAudio();
  const b = (e.target as HTMLElement).closest<HTMLElement>('.chip');
  if (!b || !planning) return;
  if (b.dataset.d) setIntent(sel, b.dataset.d as DefK);
  else setOrder(sel, offOptions(st, sel, orders)[+b.dataset.k!]);
});
let goResolve: (() => void) | null = null;
$('go').addEventListener('click', () => { unlockAudio(); if (goResolve) { const f = goResolve; goResolve = null; sfx.tap(); f(); } });
addEventListener('keydown', (e) => {
  if (!planning) return;
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('go').click(); }
  else if (e.key === 'Tab') { e.preventDefault(); sel = (sel + (e.shiftKey ? 2 : 1)) % 3; sfx.tick(); refresh(); }
});
// Taps on the court: a player of yours selects him; a target or a teammate gives the selected one that order.
const toScene = (e: PointerEvent) => { const r = canvas.getBoundingClientRect(); return { x: ((e.clientX - r.left) * W) / r.width, y: ((e.clientY - r.top) * H) / r.height }; };
function entAt(x: number, y: number, list: Ent[]) {
  let best = -1, bd = 1e9;
  list.forEach((e, i) => { const p = proj(e.x, e.z, e.h); if (x >= p.x - 9 && x <= p.x + 9 && y >= p.y - 34 && y <= p.y + 3) { const d = Math.abs(p.y - y); if (d < bd) { bd = d; best = i; } } });
  return best;
}
canvas.addEventListener('pointerdown', (e) => {
  if (!planning) return;
  unlockAudio();
  const q = toScene(e);
  if (you()) {
    // Targets first (a spot, the rim).
    for (const tg of targets()) { const p = proj(tg.x, tg.z); if (Math.abs(p.x - q.x) <= 6 && Math.abs(p.y - q.y) <= 6) { setOrder(sel, tg.o); return; } }
    const i = entAt(q.x, q.y, O());
    if (i >= 0) {
      // The ball handler selected and a teammate tapped: pass to him.
      if (sel === st.handler && i !== sel && offOptions(st, sel, orders).some((o) => o.k === 'pass' && o.to === i)) { setOrder(sel, { k: 'pass', to: i }); return; }
      sel = i; sfx.tick(); refresh(); return;
    }
  } else {
    const i = entAt(q.x, q.y, D());
    if (i >= 0) {
      // Tapping the selected defender again cycles his intent.
      if (i === sel) { const ks = defOptions(st, i); setIntent(i, ks[(ks.indexOf(intents[i]) + 1) % ks.length]); }
      else { sel = i; sfx.tick(); refresh(); }
    }
  }
});

// ---------------------------------------------------------------- playing a turn out
async function playTurn(ord: OffOrder[], ints: DefK[]): Promise<'go' | 'end'> {
  const r = resolve(st, ord, ints);
  const team = off;
  const Oe = O(), De = D();
  const slow = r.tags.length > 0;
  if (slow) view.speed = view.reduce ? speedBase : speedBase * 0.55;
  // On fire before this turn: its shot is one step cleaner (the preview showed it so).
  const fire = heat[team] >= HEAT_MAX;
  // 1. Everyone runs: cuts, screens, the drive; the defenders do what they showed.
  const moves: Promise<void>[] = [];
  ord.forEach((o, i) => {
    if (o.k === 'move' || o.k === 'drive') { const p = spotW(o.to); moves.push(go(Oe[i], p.x, p.z, { speed: o.k === 'drive' ? 7.5 : 7 })); }
    if (o.k === 'screen') { const p = screenSpot(st); moves.push(go(Oe[i], p.x, p.z, { speed: 7 })); }
  });
  r.defEnd.forEach((p, i) => { const w = wp(p); moves.push(go(De[i], w.x, w.z, { def: true, speed: r.beaten[i] ? 4.5 : 7 })); });
  if (ord.some((o) => o.k === 'screen')) setTimeout(() => sfx.clash(), 350);
  if (r.tags.includes('BLOW-BY') || r.tags.includes('PICK')) pxsfx.squeak();
  await Promise.all(moves);
  ord.forEach((o, i) => { if (o.k === 'screen') anim(Oe[i], 'Idle_2', 110, true); });
  if (r.tags.length && r.kind !== 'steal' && r.kind !== 'strip') { say(r.tags[0] + '!'); pxsfx.crowd(0.5); }
  // 2. The ball.
  const ho = ord[st.handler];
  const handler = Oe[st.handler];
  if (r.kind === 'steal' || r.kind === 'strip') {
    const thief = De[r.thief];
    if (r.kind === 'steal') {
      const tp = wp(r.defEnd[r.thief]);
      anim(handler, 'Jab', 60);
      await new Promise<void>((res) => throwBall(handler, tp.x, tp.z, 1.2, 0.2, 0.32, () => res()));
    }
    anim(thief, 'Steal', 60); give(thief);
    sfx.steal(); pxsfx.ooh(); shake(0.15);
    say(r.kind === 'steal' ? 'PICKED OFF!' : 'STRIPPED!');
    view.speed = speedBase;
    addHeat(1 - team as 0 | 1);
    await wait(1.0);
    return 'end';
  }
  if (ho.k === 'pass') await pass(handler, Oe[ho.to], r.end[ho.to] === 'R');
  view.speed = speedBase;
  if (r.kind === 'shot') {
    const q = fire ? cleaner(r.q) : r.q;
    if (fire) { say('ON FIRE!'); await wait(0.5); }
    const made = rnd() < makeChance(r.zone, q);
    await shot(Oe[r.shooter], r.zone, made, De[r.shooter], q);
    if (fire) heat[team] = 0;
    if (r.tags.length) addHeat(team);
    if (made) { score[team] += r.pts; $(`s${team}`).textContent = String(score[team]); }
    pips();
    return 'end';
  }
  if (r.tags.length) addHeat(team);
  if (r.kind === 'clock') { say('SHOT CLOCK!'); sfx.buzzer(); await wait(1.0); return 'end'; }
  st = next(st, r);
  return 'go';
}
function addHeat(k: 0 | 1) {
  if (heat[k] < HEAT_MAX) { heat[k]++; if (heat[k] === HEAT_MAX) { sfx.levelUp(); } else sfx.coin(); }
  pips();
}

/** Wait for GO while the player plans. */
function plan(): Promise<void> {
  planning = true;
  sel = st.handler;
  refresh();
  $('cmd').classList.add('live');
  return new Promise((res) => { goResolve = () => { planning = false; preview = null; $('cmd').classList.remove('live'); res(); }; });
}

async function possession() {
  const mk = `<span class="mk ${you() ? 'home' : 'away'}"></span>`;
  st = { spots: SETS[Math.floor(rnd() * SETS.length)], handler: 0, hot: false, turn: 1 };
  $('possn').textContent = `${Math.min(POSS, Math.max(possN[0], possN[1]) + (possN[0] === possN[1] ? 1 : 0))}/${POSS}`;
  give(O()[st.handler]);
  $('ctitle').innerHTML = `${mk}${you() ? 'YOUR BALL' : 'THEIR BALL'}`;
  $('cread').textContent = '';
  $('prows').innerHTML = ''; $('chips').innerHTML = ''; $('pout').innerHTML = '';
  await setUp();
  for (;;) {
    st.spots.forEach((_, i) => settle(O()[i], false));
    D().forEach((d) => settle(d, true));
    if (you()) {
      intents = aiIntents(st, rnd());
      orders = defaultOrders(st);
      $('ctitle').innerHTML = `${mk}YOUR BALL · TURN ${st.turn}/${TURNS}`;
      $('cread').innerHTML = 'They show what they will do (tags over them). Give each player an order: the court shows what happens. Then <b>GO</b>.';
    } else {
      aiPlan = aiOrders(st, rnd());
      intents = defaultIntents(st);
      orders = aiPlan;
      const runs = aiPlan.map((o, i) => (o.k === 'move' ? `#${TEAMS[1][i].num} ${o.to === 'R' ? 'cuts to the rim' : 'runs to the ' + SN(o.to).toLowerCase()}` : o.k === 'screen' ? `#${TEAMS[1][i].num} screens` : '')).filter(Boolean);
      $('ctitle').innerHTML = `${mk}DEFENSE · TURN ${st.turn}/${TURNS}`;
      $('cread').innerHTML = `${runs.length ? 'Their runs: <b>' + runs.join(' · ') + '</b>.' : 'Nobody moves off the ball.'} Their ball handler (<b>?</b>) decides blind, like you.`;
    }
    await plan();
    const res = await playTurn(you() ? orders : aiPlan!, intents);
    if (res === 'end') break;
    await setUp();
  }
  possN[off]++;
}

async function matchLoop() {
  for (;;) {
    score[0] = score[1] = 0; possN[0] = possN[1] = 0; heat[0] = heat[1] = 0;
    $('s0').textContent = '0'; $('s1').textContent = '0';
    off = 0;
    for (;;) {
      await possession();
      off = (1 - off) as 0 | 1;
      if (possN[0] >= POSS && possN[1] >= POSS && score[0] !== score[1]) break;
      await wait(0.4);
    }
    const won = score[0] > score[1];
    say(won ? 'YOU WIN!' : 'YOU LOSE');
    if (won) { sfx.levelUp(); cheer(); } else sfx.buzzer();
    $('ctitle').innerHTML = won ? 'VICTORY' : 'DEFEAT';
    $('cread').textContent = `${score[0]} - ${score[1]}`;
    $('prows').innerHTML = ''; $('chips').innerHTML = ''; $('pout').innerHTML = '';
    $('go').textContent = 'PLAY AGAIN';
    await new Promise<void>((res) => { goResolve = res; });
    $('go').innerHTML = 'GO &#9658;';
  }
}

// Hook for automated checks.
(window as unknown as { __plan: unknown }).__plan = {
  get planning() { return planning; },
  get state() { return { st, orders, intents, off, preview, score, heat }; },
  options: (i: number) => (you() ? offOptions(st, i, orders) : defOptions(st, i)),
  order: (i: number, o: OffOrder) => setOrder(i, o),
  intent: (i: number, k: DefK) => setIntent(i, k),
  select: (i: number) => { sel = i; refresh(); },
  go: () => $('go').click(),
  setSpeed: (k: number) => { speedBase = k; view.speed = k; },
};

loadAtlas().then(() => {
  startScene(canvas, app.querySelector<HTMLElement>('.word')!);
  ents.forEach((es) => es.forEach((e) => anim(e, 'Idle', 120, true)));
  matchLoop();
}).catch(() => { app.innerHTML = '<p style="padding:24px">Could not load the game art. Reload to try again.</p>'; });

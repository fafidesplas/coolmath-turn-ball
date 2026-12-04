// Turn Ball 3v3 (page /3v3/): the 3x3 pixel edition's look (its renderer, court, HUD and command window), playing the
// turn system of Tactics (/atb/): you decide what the ball handler does; each option is a whole PLAY (his move plus
// how the other two react), told in the info box and drawn on the court before you pick (runs as arrowheads, the
// numbers where they will be, a ring on whoever will be open). Then one BEAT plays: everybody moves at once, on the
// same fixed steps as the look-ahead, so the preview is exactly what happens; only drives and shots roll.
// Gifts (special moves, inside their verb): #3 no-look pass, #11 step-back three and juke, #55 pick and roll and lead lob.
// Court meters as in the pixel edition: x 0..15 across, y 0..11 from the baseline, hoop at (7.5, 1.575).
import '@fontsource/press-start-2p/400.css';
import '../pixel/style.css';
import './style.css';
import { LineCurve3, Vector3, type Curve } from 'three';
import { sfx, unlockAudio } from '../audio';
import { RIVALS, USER_TEAM } from '../data';
import { ArcCurve, HOOP, w3 } from '../pixel/court';
import { icon, initIcons } from '../pixel/pxicons';
import { pxsfx } from '../pixel/pxsfx';
import { loadAtlas, mix, releaseIndex, tagLen, type Kit } from '../pixel/sprites';
import { PixelWorld, project, type PixelLook, type ScenePt } from '../pixel/world';

// ---------------------------------------------------------------- tuning
const POSSESSIONS = 10;
const TURNS = 8;
const BEAT = 1.0;
const STEP = 1 / 60;
const RUN = 7.6, DEF_SPEED = 5.6;
const OPEN_R = 1.95;
const GUARD = 1.3;
const LANE_R = 0.75;
const COMBO_PIPS = 5;

// ---------------------------------------------------------------- the court and the players
interface P { x: number; y: number }
const H: P = { x: HOOP.x, y: HOOP.y };
const dist = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y);
/** The five spots around the arc of the pixel edition (its zones): corners, wings, top. */
const SPOTS: P[] = [{ x: 0.75, y: 1.3 }, { x: 2.2, y: 6.7 }, { x: 7.5, y: 9.0 }, { x: 12.8, y: 6.7 }, { x: 14.25, y: 1.3 }];
/** Its opening setups (spot of #3, #11, #55): the ball starts at the first one. */
const SETUPS = [[2, 1, 3], [2, 0, 3], [2, 1, 4], [1, 2, 4], [3, 2, 0]];
const RIMS: P[] = [{ x: 6.5, y: 2.6 }, { x: 8.5, y: 2.6 }, { x: 7.5, y: 3.2 }];
const inDunk = (p: P) => Math.abs(p.x - H.x) <= 2.1 && p.y <= 3.8;
const nearPaint = (p: P) => Math.abs(p.x - H.x) <= 3.2 && p.y <= 6.2;
const isThree = (p: P) => dist(p, H) > 6.3;
const PG = 0, SG = 1, C = 2;
const TEAM = [PG, SG, C];
const NUMS = [3, 11, 55];
const POS = ['PG', 'SG', 'C'];
const N = (i: number) => `#${NUMS[i]}`;
/** How late each defender reads his man (s). */
const LAG = [0.45, 0.6, 0.7];

// ---------------------------------------------------------------- the simulation (pure data: it can be cloned to look ahead)
interface Mover { to: P | null; then: P | null; pause: number; speed: number; spot: number }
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
  drive: { ok: boolean } | null;
  deny: { d: number; until: number } | null;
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
    const t = ((q.x - h.x) * (a.x - h.x) + (q.y - h.y) * (a.y - h.y)) / L;
    if (t < 1.0 || t > L - 1.0) continue;
    const px = h.x + ((a.x - h.x) * t) / L, py = h.y + ((a.y - h.y) * t) / L;
    if (Math.hypot(q.x - px, q.y - py) < LANE_R) return true;
  }
  return false;
}
const room = (s: Sim) => nearestDef(s, s.off[s.holder]);
function driveChance(s: Sim): number {
  if (s.frozen[s.holder] > s.t) return 1;
  const h = s.off[s.holder];
  const mid = { x: (h.x + H.x) / 2, y: (h.y + H.y) / 2 };
  const helpers = s.def.filter((d, k) => k !== s.holder && dist(d, mid) < 2.2).length;
  return Math.max(0.15, Math.min(0.9, 0.55 + (room(s) - GUARD) * 0.35 - helpers * 0.2 - (s.trap ? 0.15 : 0)));
}
function shotChance(s: Sim, stepBack = false): number {
  const h = s.off[s.holder];
  const base = inDunk(h) ? 0.55 : isThree(h) || stepBack ? 0.28 : 0.38;
  return Math.max(0.08, Math.min(0.85, base + (room(s) - GUARD) * 0.12 + (stepBack ? 0.2 : 0)));
}
function freeSpot(s: Sim, except: number): number {
  const taken = new Set(s.mv.map((m, i) => (i === except ? -1 : m.spot)));
  const free = SPOTS.map((_, k) => k).filter((k) => !taken.has(k));
  return free[Math.floor(rnd(s) * free.length)] ?? 0;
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
  const dx = to.x - p.x, dy = to.y - p.y, d = Math.hypot(dx, dy);
  if (d < 0.08) return false;
  const k = Math.min(1, (speed * dt) / d);
  p.x += dx * k; p.y += dy * k;
  return true;
}
function tick(s: Sim, dt: number) {
  s.t += dt;
  s.off.forEach((p, i) => {
    const tr = s.trail[i];
    tr.push({ t: s.t, x: p.x, y: p.y });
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
    if (s.trap && s.trap.d === d) { stepP(p, { x: h.x + (h.x < H.x ? -0.5 : 0.5), y: h.y + 0.5 }, DEF_SPEED + 0.8, dt); return; }
    if (s.help && s.help.d === d && s.help.until > s.t) { stepP(p, { x: H.x, y: H.y + 1.2 }, DEF_SPEED + 1, dt); return; }
    if (s.deny && s.deny.d === d && s.deny.until > s.t) { const a = s.off[d]; stepP(p, { x: a.x + (h.x - a.x) * 0.45, y: a.y + (h.y - a.y) * 0.45 }, DEF_SPEED + 1.5, dt); return; }
    const onBall = d === s.holder && !s.drive;
    const late = onBall ? 0.1 : LAG[d];
    const old = s.trail[d].find((q) => q.t >= s.t - late) ?? s.trail[d][0] ?? { x: s.off[d].x, y: s.off[d].y };
    const dx = H.x - old.x, dy = H.y - old.y, l = Math.hypot(dx, dy) || 1;
    const gap = s.sag[d] > s.t ? Math.min(2.4, l * 0.6) : Math.min(GUARD, l * 0.5);
    stepP(p, { x: old.x + (dx / l) * gap, y: old.y + (dy / l) * gap }, onBall ? DEF_SPEED + 2 : DEF_SPEED, dt);
  });
}
function runBeat(s: Sim) { for (let k = 0; k < Math.round(BEAT / STEP); k++) tick(s, STEP); }

// ---------------------------------------------------------------- the team's reactions
function pickMotion(s: Sim) {
  const idle = TEAM.filter((i) => i !== s.holder && !s.mv[i].to && !nearPaint(s.off[i]));
  const paintBusy = TEAM.some((i) => i !== s.holder && (nearPaint(s.off[i]) || RIMS.includes(s.mv[i].to as P)));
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
function spacing(s: Sim, skip: number[], half = false): number[] {
  const moved: number[] = [];
  for (const i of TEAM) {
    if (i === s.holder || skip.includes(i) || !nearPaint(s.off[i])) continue;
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
  | { k: 'drive'; how: 'plain' | 'pnr'; ok?: boolean }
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
      m.to = { x: p.x + ((q.x - p.x) / l) * 1.5, y: p.y + ((q.y - p.y) / l) * 1.5 }; m.pause = 0; m.speed = RUN;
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
    m.to = ok ? { x: H.x + Math.max(-1, Math.min(1, (p.x - H.x) * 0.3)), y: 3.0 } : { x: p.x + (H.x - p.x) * 0.3, y: p.y + (H.y - p.y) * 0.3 };
    m.then = null; m.speed = RUN + 0.8; m.pause = 0;
    s.drive = { ok };
    const skip: number[] = [];
    if (a.how === 'pnr') {
      const d = s.def[h];
      const c = s.mv[C];
      c.to = { x: d.x + (d.x < H.x ? 0.6 : -0.6), y: d.y - 0.4 }; c.then = RIMS[2]; c.speed = RUN + 3; c.pause = 0; c.spot = freeSpot(s, C);
      s.frozen[h] = s.t + 1.6;
      if (s.trap) s.frozen[s.trap.d] = s.t + 1.6;
      s.notes.push(`${N(C)} screens & rolls`);
      skip.push(C);
    }
    if (ok) {
      s.frozen[h] = Math.max(s.frozen[h], s.t + 0.9);
      const cands = TEAM.filter((d) => d !== h && !skip.includes(d) && s.frozen[d] <= s.t);
      const hd = cands.sort((x, y) => dist(s.def[x], H) - dist(s.def[y], H))[0];
      if (hd !== undefined && rnd(s) < 0.7) { s.help = { d: hd, until: s.t + 2.2 }; s.notes.push(`help leaves ${N(hd)} open`); }
      s.trap = null;
    }
    spacing(s, skip);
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
    help: null, trap: null, drive: null, deny: null, motion: { cut: null, reloc: null }, notes: [],
  };
  const setup = SETUPS[Math.floor(rnd(s) * SETUPS.length)];
  for (const i of TEAM) {
    const a = SPOTS[setup[i]];
    s.off.push({ ...a });
    s.mv.push({ to: null, then: null, pause: 0, speed: RUN, spot: setup[i] });
    const dx = H.x - a.x, dy = H.y - a.y, l = Math.hypot(dx, dy);
    s.def.push({ x: a.x + (dx / l) * GUARD, y: a.y + (dy / l) * GUARD });
  }
  pickMotion(s);
  return s;
}

// ---------------------------------------------------------------- page: the pixel edition's match screen
const app = document.getElementById('app')!;
const HOME_KIT: Kit = { jersey: '#f4efe6', shade: '#b9ae9f', stripe: USER_TEAM.color, stripe2: '#1b1029', band: null };
const FOE = RIVALS[0];
const AWAY_KIT: Kit = { jersey: mix(FOE.color, '#000000', 0.5), shade: mix(FOE.color, '#000000', 0.7), stripe: null, stripe2: null, band: FOE.accent };
const mark = (m: 'home' | 'away') => `<i class="mark ${m}"></i>`;
const pips = () => `<span class="fpips">${Array.from({ length: COMBO_PIPS }, () => `<i>${icon('fire', 16)}</i>`).join('')}</span>`;

/** Pixel bitmap to a crisp SVG (X = outline, W = fill): the command cursor's glove. */
function bitmap(rows: string[], cls: string) {
  const path = (ch: string) => {
    let d = '';
    rows.forEach((r, y) => { for (let x = 0; x < r.length; x++) if (r[x] === ch) { const x0 = x; while (r[x + 1] === ch) x++; d += `M${x0} ${y}h${x - x0 + 1}v1h-${x - x0 + 1}z`; } });
    return d;
  };
  const w = rows[0].length, h = rows.length;
  return `<svg class="${cls}" viewBox="0 0 ${w} ${h}" width="${w * 2}" height="${h * 2}" shape-rendering="crispEdges" aria-hidden="true"><path fill="#1b1029" d="${path('X')}"/><path fill="#fff7ea" d="${path('W')}"/></svg>`;
}
const HAND = bitmap(['..XXXX......', '.XWWWWXXXXX.', 'XWWWWWWWWWWX', 'XWWWWWXXXXX.', 'XWWWWWWX....', 'XWWWWWX.....', '.XWWWWWX....', '..XXXXX.....'], 'hand');

let world: PixelWorld;
let root: HTMLElement;
const $ = (id: string) => root.querySelector<HTMLElement>(`#${id}`)!;
function mountScreen() {
  app.innerHTML = `<div class="screen match-screen trio">
    <div class="stage" id="stage"></div>
    <div class="hud" id="hud">
      <div class="hteam home poss" id="t0">${mark('home')}<span class="hn">${USER_TEAM.short}</span>${pips()}<b class="hs" id="s0">0</b></div>
      <div class="hmid"><span id="possn"></span><span class="moves" id="moves"></span></div>
      <div class="hteam away" id="t1" style="--c:${mix(FOE.color, '#000000', 0.5)}"><b class="hs" id="s1">0</b><span class="hn">BEST</span>${mark('away')}</div>
      <a class="btn small ghost pausebtn icon-btn" href="../menu/" aria-label="Modes">${icon('back', 16)}</a>
    </div>
    <div class="win" id="win"><div class="w-list"><div class="w-title"></div><div class="w-rows" role="menu"></div></div><div class="w-info"></div></div>
    <div class="banner" id="banner"></div>
    <div class="tb-start show" id="start">
      <h1>TURN BALL <b>3v3</b></h1>
      <ul>
        <li>Turn by turn: the court <b>waits</b> for you.</li>
        <li>Pick what the <b>ball handler</b> does. The other two react: the court shows where they will be.</li>
        <li><i class="dot g"></i>Ring = open for a pass. <i class="dot y"></i>Gold = open at the rim: <b>ALLEY-OOP</b>.</li>
        <li><b class="spc">Striped</b> moves are a player's gift: #3 no-look, #11 step-back and juke, #55 pick &amp; roll and lead lob.</li>
        <li>Dunk = <b>2 &times; COMBO</b> (passes in a row).</li>
      </ul>
      <p id="res"></p>
      <button class="btn big primary" id="go">${icon('play', 26)} PLAY</button>
    </div>
  </div>`;
  root = app.firstElementChild as HTMLElement;
  const looks: PixelLook[] = [
    ...LOOKS.map((l, i) => ({ ...l, kit: HOME_KIT, marker: 'home' as const, num: NUMS[i] })),
    ...DLOOKS.map((l, i) => ({ ...l, kit: AWAY_KIT, marker: 'away' as const, num: [4, 8, 33][i] })),
  ];
  world = new PixelWorld($('stage'), looks);
  // The pixel edition's camera (soft: one gentle zoom on the ball handler, previews open it up when needed).
  world.camMode = 'soft';
  world.reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  world.setFans([0, 1, 2, 1, 0].map((k) => ({ ...DLOOKS[k], kit: FAN_KITS[k], marker: 'home' as const, num: 0 })));
  world.canvas.addEventListener('pointerdown', onCourtDown);
  world.canvas.addEventListener('pointermove', onCourtMove);
  world.canvas.addEventListener('pointerleave', () => { if (courtHover !== null) { courtHover = null; if (live && !busy) setCur(cur, true); } });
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
const att = (i: number) => ents[i];
const dfn = (i: number) => ents[3 + i];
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
let score = 0;
let ended: (() => void) | null = null;
let beatLeft = 0;
let beatAcc = 0;
let beatDone: (() => void) | null = null;
const timers: { t: number; fn: () => void }[] = [];
const later = (t: number, fn: () => void) => { timers.push({ t, fn }); };
const wait = (t: number) => new Promise<void>((res) => later(t, res));

/** Play one beat on the same fixed steps as the look-ahead. */
function beat(): Promise<void> {
  beatLeft = Math.round(BEAT / STEP); beatAcc = 0;
  return new Promise((res) => { beatDone = res; });
}

// ---------------------------------------------------------------- frame loop
let last = performance.now();
function frame(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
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
  if (flight) {
    flight.t += dt;
    if (flight.t >= flight.dur) { const f = flight; flight = null; loose = f.curve.getPoint(1); f.done(); }
  }
  sync(dt);
  requestAnimationFrame(frame);
}
function sync(dt: number) {
  if (!world || !sim) return;
  const deciding = live && !busy;
  // The ball.
  if (flight) flight.curve.getPoint(Math.min(1, flight.t / flight.dur), ballPos);
  else if (carrier) {
    const moving = Math.hypot(carrier.x - carrier.px, carrier.y - carrier.py) > 0.004;
    const tgt = deciding || carrier.jumpT > 0 || carrier.act ? hand(carrier, carrier.jumpT > 0 ? 2.0 : 1.2) : hand(carrier, 0.22 + Math.abs(Math.sin((performance.now() / 1000) * (moving ? 8 : 5))) * 0.85);
    if (ballPos.distanceTo(tgt) > 4) ballPos.copy(tgt); else ballPos.lerp(tgt, 1 - Math.exp(-dt * 28));
  } else if (loose) ballPos.copy(loose);
  world.setBall(ballPos, flight ? 0.25 : 0.05);
  const now = deciding ? sim : null;
  ents.forEach((e, k) => {
    const def = k >= 3, i = def ? k - 3 : k;
    const moving = Math.hypot(e.x - e.px, e.y - e.py) > 0.004;
    if (moving && !e.act) e.face = Math.atan2(e.x - e.px, e.y - e.py);
    else if (!e.act && !e.glide) { if (def) faceTo(e, att(i).x, att(i).y); else faceTo(e, H.x, H.y); }
    const speed = dt > 0 ? Math.hypot(e.x - e.px, e.y - e.py) / dt : 0;
    e.px = e.x; e.py = e.y;
    const o = now && !def ? openness(now, i) : 'covered';
    world.setPlayer(k, {
      x: e.x, y: e.y, face: e.face, moving, fast: speed > 5.2 || e.fast, run: speed > 3, daze: !!sim && def && sim.frozen[i] > sim.t && deciding,
      carry: e === carrier, defending: def, deciding, act: e.act ? { tag: e.act.tag, t: e.act.t, ms: e.act.ms } : null,
      open: !!now && !def && i !== now.holder && o !== 'covered', showNum: deciding, style: e.style,
    }, dt);
  });
  world.setHandler(carrier && carrier === att(sim.holder) && !flight ? w3(carrier.x, carrier.y) : null);
  // Who guards whom (the pixel edition's marking lines), while you decide.
  world.setTethers(deciding ? TEAM.map((j) => ({ ax: dfn(j).x, ay: dfn(j).y, bx: att(j).x, by: att(j).y, strong: j === sim.holder, mine: false })) : null);
  world.render(dt);
}

// ---------------------------------------------------------------- camera (as in the pixel edition)
/** A player (or a court point) as scene points: the feet and the top of the head, so the frame holds him whole. */
function pts(p: P): ScenePt[] { const f = world.screenOf(p.x, p.y); return [f, { x: f.x - 10, y: f.y - 44 }, { x: f.x + 10, y: f.y - 44 }]; }
const rimPts = (): ScenePt[] => { const r = world.screenOf(H.x, H.y, 3.05); return [r, { x: r.x, y: r.y - 10 }]; };
/** The ball handler and his man: the duel this turn is about. */
const duelPts = () => [...pts(sim.off[sim.holder]), ...pts(sim.def[sim.holder])];
/** A new turn: close on the duel, with the light corner brackets around it. */
function camTurn() {
  world.frame(duelPts(), 2, 16);
  world.setDuelBox(duelPts());
}
/** Frame everything a play involves: the duel, every man who moves (from and to), the ball's target, the rim. */
function playPts(a: Act | undefined, g: Sim | null): ScenePt[] {
  const P = duelPts();
  if (a?.k === 'shoot' || a?.k === 'dunk' || a?.k === 'oop') P.push(...rimPts());
  if (a && (a.k === 'pass' || a.k === 'oop')) P.push(...pts(sim.off[a.to]));
  if (g) {
    g.off.forEach((p, i) => { if (dist(p, sim.off[i]) > 0.8) P.push(...pts(sim.off[i]), ...pts(p)); });
    for (const d of [g.help?.d, g.deny?.d, g.trap?.d]) if (d !== undefined) P.push(...pts(g.def[d]));
  }
  return P;
}

// ---------------------------------------------------------------- the command window: four verbs, each with its plays
type Sub = 'root' | 'pass' | 'drive' | 'shoot' | 'hold';
let sub: Sub = 'root';
let cur = 0;
interface Item { label: string; ic: string; note?: string; pct?: number; sp?: boolean; gold?: boolean; ok: boolean; act?: Act; open?: Sub; who?: number; why?: string }
const SUB_TITLE: Record<Sub, [string, string]> = { root: ['ball', 'ATTACK'], pass: ['pass', 'PASS'], drive: ['dribble', 'DRIVE'], shoot: ['shoot', 'SHOOT'], hold: ['wait', 'HOLD'] };
const VERB_LINE: Record<Exclude<Sub, 'root'>, string> = {
  pass: 'Move the ball. The passer cuts after it (give and go).',
  drive: 'Attack the rim. The others space the floor.',
  shoot: 'Shoot: ends the possession.',
  hold: 'Keep the ball one beat and let the play develop.',
};
function passItem(s: Sim, i: number): Item | null {
  const o = openness(s, i);
  if (o === 'dunk') return { label: `LOB ${N(i)}`, ic: 't_lob', note: 'ALLEY-OOP!', gold: true, ok: true, act: { k: 'oop', to: i }, who: i, why: 'Open at the rim: he catches it in the air and slams.' };
  if (i === C && leadLobOk(s)) return { label: `LEAD LOB ${N(i)}`, ic: 't_lob', note: 'SLAM', sp: true, ok: true, act: { k: 'pass', to: i, how: 'lead' }, who: i, why: '#55 HOPS (after a pass): throw it now, he catches it at the rim.' };
  if (o === 'open') return { label: `TO ${N(i)}`, ic: 'pass', note: 'OPEN', ok: true, act: { k: 'pass', to: i, how: 'plain' }, who: i, why: 'Safe pass: COMBO +1.' };
  if (s.holder === PG && nearestDef(s, s.off[i]) >= OPEN_R && openness(s, i, false) !== 'covered') return { label: `NO-LOOK ${N(i)}`, ic: 't_nolook', note: 'OPEN', sp: true, ok: true, act: { k: 'pass', to: i, how: 'noLook' }, who: i, why: '#3 VISION: a no-look pass through the traffic.' };
  if (i === SG) return { label: `JUKE ${N(i)}`, ic: 't_cross', note: 'GETS FREE', sp: true, ok: true, act: { k: 'pass', to: i, how: 'juke' }, who: i, why: '#11 JUKE: he fakes his man and comes to the ball.' };
  return null;
}
function items(): Item[] {
  const s = sim;
  const out: Item[] = [];
  const h = s.holder;
  if (sub === 'root') {
    if (openness(s, h) === 'dunk') out.push({ label: 'DUNK!', ic: 't_dunk', gold: true, note: 'SLAM', ok: true, act: { k: 'dunk' }, why: 'Nobody between him and the rim.' });
    const passes = TEAM.filter((i) => i !== h).map((i) => passItem(s, i)).filter((x): x is Item => !!x);
    const gold = passes.some((p) => p.gold);
    out.push({ label: 'PASS', ic: 'pass', note: gold ? 'ALLEY-OOP!' : passes.length ? `${passes.length} OPEN` : 'NOBODY OPEN', gold, sp: !gold && passes.some((p) => p.sp), ok: passes.length > 0, open: 'pass' });
    const canDrive = !inDunk(s.off[h]);
    out.push({ label: 'DRIVE', ic: 'dribble', pct: canDrive ? Math.round(driveChance(s) * 100) : undefined, note: canDrive ? undefined : 'AT THE RIM', sp: canDrive && h !== C, ok: canDrive, open: 'drive' });
    out.push({ label: 'SHOOT', ic: 'shoot', pct: Math.round(shotChance(s) * 100), sp: h === SG && !inDunk(s.off[h]), ok: true, open: 'shoot' });
    out.push({ label: 'HOLD', ic: 'wait', note: 'LET IT DEVELOP', ok: true, open: 'hold' });
  } else if (sub === 'pass') {
    for (const i of TEAM) { const it = i !== h ? passItem(s, i) : null; if (it) out.push(it); }
  } else if (sub === 'drive') {
    out.push({ label: 'DRIVE', ic: 'dribble', pct: Math.round(driveChance(s) * 100), ok: true, act: { k: 'drive', how: 'plain' }, why: 'Beat your man. A helper may leave his own man open.' });
    if (h !== C) out.push({ label: `PICK & ROLL ${N(C)}`, ic: 't_pnr', pct: 100, sp: true, ok: true, act: { k: 'drive', how: 'pnr' }, why: '#55 SCREEN: he blocks your man, you get by, he rolls to the rim.' });
  } else if (sub === 'shoot') {
    const p = s.off[h];
    const kind = inDunk(p) ? 'LAYUP' : isThree(p) ? 'SHOOT 3' : 'SHOOT 2';
    out.push({ label: kind, ic: inDunk(p) ? 't_layup' : isThree(p) ? 't_three' : 'shoot', pct: Math.round(shotChance(s) * 100), ok: true, act: { k: 'shoot', stepBack: false }, why: `For ${isThree(p) ? 3 : 2}. More room, better odds.` });
    if (h === SG && !inDunk(p)) out.push({ label: 'STEP-BACK 3', ic: 't_stepback', pct: Math.round(shotChance(s, true) * 100), sp: true, ok: true, act: { k: 'shoot', stepBack: true }, why: '#11 SHOOTER: a step back behind the line, always a three.' });
  } else {
    out.push({ label: 'DRIBBLE', ic: 'wait', note: 'WAIT', ok: true, act: { k: 'hold', how: 'motion' }, why: 'Keep the ball one beat. The team keeps its own motion.' });
    out.push({ label: 'FAKE DRIVE', ic: 't_hesi', note: 'MAKES ROOM', ok: true, act: { k: 'hold', how: 'fake' }, why: 'Show the drive: his man backs off (room to shoot next turn) and the big starts to clear the paint.' });
    const ft = fakeTarget(s);
    if (ft !== null) out.push({ label: `FAKE PASS ${N(ft)}`, ic: 't_backdoor', note: 'BACKDOOR', ok: true, who: ft, act: { k: 'hold', how: 'fakePass', to: ft }, why: `Show the pass to ${N(ft)}: his man jumps the lane and ${N(ft)} cuts behind him.` });
  }
  return out;
}

let shown: Item[] = [];
let ghost: Sim | null = null;
let courtHover: number | null = null;
let lastPointer = 'mouse';
/** The next menu opens a new turn (the camera closes on the duel). */
let freshTurn = true;
function preview(a: Act | null) {
  if (!a || a.k === 'shoot' || a.k === 'dunk' || a.k === 'oop') { ghost = null; return; }
  const g = clone(sim);
  applyAct(g, a);
  runBeat(g);
  ghost = g;
}
const v3 = (p: P, h = 0) => w3(p.x, p.y, h);
const GOOD = '#3ddc97', GOLD = '#ffd166', BAD = '#ff4d6d', LIGHT = '#fff7ea';
/** Draw the play on the court with the pixel edition's preview language. */
function drawPreview(it: Item | undefined) {
  world.clearPreview();
  if (!live || busy) return;
  const s = sim;
  // Open now: gold for a man open at the rim (mint rings come with the players).
  for (const i of TEAM) if (openness(s, i) === 'dunk') world.floorRing(v3(s.off[i]), GOLD, 0.9);
  const act = it?.act;
  // The ball's path.
  if (act && (act.k === 'pass' || act.k === 'oop')) {
    const to = act.k === 'pass' && act.how === 'lead' && ghost ? ghost.off[act.to] : s.off[act.to];
    const lob = act.k === 'oop' || (act.k === 'pass' && act.how === 'lead');
    world.dots(new ArcCurve(v3(s.off[s.holder], 1.3), v3(to, lob ? 2.6 : 1.2), lob ? 2.2 : 0.4), GOLD, 0.08, 0.32, 0.9, lob ? 'ring' : 'dot');
  }
  if (act?.k === 'shoot') world.dots(new ArcCurve(v3(s.off[s.holder], 2.0), w3(H.x, H.y, 3.05), 1.4), GOLD, 0.07, 0.36, 0.8, 'dot');
  if (!ghost) return;
  const G = ghost;
  // Runs: arrowheads to where each man will be, his number there, a ring if he will be open.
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

function rowHTML(x: Item, k: number) {
  return `<button class="row ${x.ok ? '' : 'dis'} ${x.sp ? 'sp' : ''} ${x.gold ? 'gold' : ''}" data-i="${k}" role="menuitem">${HAND}<span class="ri">${icon(x.ic, 32)}</span><span class="rn">${x.label}</span><span class="edge none"></span></button>`;
}
function infoHTML(it: Item | undefined) {
  const back = sub !== 'root';
  const btns = `<div class="wi-btns"><button class="wbtn back" data-back ${back ? '' : 'disabled'} aria-label="Back">${icon('back', 16)}</button><button class="wbtn ok" data-ok ${it?.ok ? '' : 'disabled'} aria-label="OK">OK</button></div>`;
  if (!it) return `<div class="wi-num"></div><div class="wi-line"></div><div class="wi-text"></div>${btns}`;
  const num = it.pct !== undefined ? `<span class="wi-ic">${icon(it.ic, 32)}</span><b>${it.pct}<small>%</small></b>` : `<span class="wi-ic">${icon(it.ic, 32)}</span><b class="w-word ${it.sp ? 'fire' : ''}">${it.note ?? ''}</b>`;
  // The short line only under a number (a word already says it all).
  const line = it.pct === undefined ? '' : it.sp ? 'SPECIAL' : it.note ?? '';
  const team = ghost && (it.act || it.open) ? `<em>TEAM:</em> ${ghost.notes.join(' &middot; ')}` : '';
  const text = it.open && it.open !== 'root' ? VERB_LINE[it.open] : it.why ?? '';
  return `<div class="wi-num ${it.gold ? 'gold' : ''}">${num}</div><div class="wi-line ${it.sp ? 'fire' : ''}">${line}</div><div class="wi-text">${[text, team].filter(Boolean).join('<br>')}</div>${btns}`;
}
/** Move the cursor: only classes, the info box and the court preview change (the window never moves). */
function setCur(k: number, quiet = false) {
  cur = Math.max(0, Math.min(shown.length - 1, k));
  const win = $('win');
  win.querySelectorAll('.row').forEach((b, j) => b.classList.toggle('cur', j === cur));
  const it = shown[cur];
  if (courtHover === null) preview(it?.act ?? (it?.open ? { k: 'hold', how: 'motion' } : null));
  win.querySelector('.w-info')!.innerHTML = infoHTML(it);
  drawPreview(it);
  // The verbs keep the camera on the duel; a concrete play frames its own zone (closer if it fits, wider if not).
  if (courtHover === null) { if (it?.act) world.frame(playPts(it.act, ghost), 2, 14); else world.frame(duelPts(), 2, 16); }
  if (!quiet) sfx.tick();
}
function renderMenu() {
  const win = $('win');
  win.classList.toggle('live', live && !busy);
  if (!live || busy) {
    win.querySelector('.w-title')!.innerHTML = `${icon('ball', 16)}<span>${live ? 'PLAY' : 'ATTACK'}</span>`;
    win.querySelector('.w-rows')!.innerHTML = '';
    win.querySelector('.w-info')!.innerHTML = infoHTML(undefined);
    ghost = null; courtHover = null;
    world?.clearPreview();
    world?.setDuelBox(null);
    return;
  }
  shown = items();
  if (cur >= shown.length) cur = shown.length - 1;
  if (!shown[cur]?.ok) cur = Math.max(0, shown.findIndex((x) => x.ok));
  const [ic, t] = SUB_TITLE[sub];
  win.querySelector('.w-title')!.innerHTML = `${icon(ic, 16)}<span>${sub === 'root' ? `${N(sim.holder)} ${POS[sim.holder]} &middot; TURN ${TURNS - turns + 1}/${TURNS}` : t}</span>`;
  win.querySelector('.w-rows')!.innerHTML = shown.map(rowHTML).join('');
  world.setDuelBox(duelPts());
  if (freshTurn) { freshTurn = false; camTurn(); }
  setCur(cur, true);
}
function back() { if (sub === 'root') return; sfx.tick(); sub = 'root'; cur = 0; renderMenu(); }
async function choose(k: number) {
  const it = shown[k];
  if (!live || busy || !it) return;
  if (!it.ok) { sfx.bad(); return; }
  sfx.tap();
  if (it.open) { sub = it.open; cur = 0; renderMenu(); return; }
  if (it.act) await play(it.act);
}
function bindWindow() {
  const win = $('win');
  win.addEventListener('pointerdown', (e) => { lastPointer = e.pointerType; unlockAudio(); }, { capture: true });
  win.addEventListener('click', (e) => {
    if (!live || busy) return;
    const t = e.target as HTMLElement;
    if (t.closest('[data-back]')) { back(); return; }
    if (t.closest('[data-ok]')) { choose(cur); return; }
    const row = t.closest<HTMLElement>('.row');
    if (!row) return;
    const i = +row.dataset.i!;
    // Touch: the first tap moves the hand (and previews), the second plays it. Mouse: hovering already moved it.
    if (i !== cur) { setCur(i); if (lastPointer === 'mouse') choose(i); return; }
    choose(i);
  });
  win.addEventListener('pointerover', (e) => {
    if (!live || busy || e.pointerType !== 'mouse') return;
    const row = (e.target as HTMLElement).closest<HTMLElement>('.row');
    if (row && +row.dataset.i! !== cur) setCur(+row.dataset.i!);
  });
  addEventListener('keydown', (e) => {
    if (!live || busy) return;
    const n = shown.length;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { e.preventDefault(); setCur((cur + 1) % n); }
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { e.preventDefault(); setCur((cur - 1 + n) % n); }
    else if (e.key === 'Enter' || e.key === ' ' || e.key === 'z' || e.key === 'Z') { e.preventDefault(); choose(cur); }
    else if (e.key === 'Escape' || e.key === 'Backspace' || e.key === 'x' || e.key === 'X') { e.preventDefault(); back(); }
  });
}

// The court: hovering a teammate previews the pass to him, a click plays it.
function nearestMate(e: PointerEvent): number | null {
  const q = world.pickScreen(e.clientX, e.clientY);
  if (!q) return null;
  let best: number | null = null, bd = 18;
  for (const i of TEAM) {
    const p = project(att(i).x, att(i).y);
    const d = Math.hypot(p.x - q.x, p.y - 14 - q.y);
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}
function onCourtDown(e: PointerEvent) {
  unlockAudio();
  if (!live || busy) return;
  const i = nearestMate(e);
  if (i === null) return;
  if (i === sim.holder) { if (openness(sim, i) === 'dunk') { sfx.tap(); play({ k: 'dunk' }); } return; }
  const it = passItem(sim, i);
  if (it?.act) { sfx.tap(); play(it.act); }
}
function onCourtMove(e: PointerEvent) {
  if (!live || busy) return;
  const i = nearestMate(e);
  const h = i !== null && i !== sim.holder && passItem(sim, i) ? i : null;
  world.canvas.style.cursor = h !== null ? 'pointer' : '';
  if (h === courtHover) return;
  courtHover = h;
  if (h === null) { setCur(cur, true); return; }
  const it = passItem(sim, h)!;
  preview(it.act ?? null);
  $('win').querySelector('.w-info')!.innerHTML = infoHTML(it);
  drawPreview(it);
  world.frame(playPts(it.act, ghost), 2, 14);
}

// ---------------------------------------------------------------- playing a turn
function say(text: string, color = GOLD) {
  const b = $('banner');
  b.innerHTML = `<div class="bn-main" style="--c:${color}">${text}</div>`;
  b.classList.remove('show');
  void b.offsetWidth;
  b.classList.add('show');
  clearTimeout(sayT);
  sayT = window.setTimeout(() => b.classList.remove('show'), 1300);
}
let sayT = 0;
function give(i: number) { carrier = att(i); flight = null; loose = null; }
function passBall(from: number, to: P, lob: boolean, then: () => void) {
  const fr = att(from);
  faceTo(fr, to.x, to.y);
  playAnim(fr, lob ? 'Free_Throw' : 'Jab', 60);
  const d = dist(fr, to);
  const dur = lob ? Math.max(0.35, d / 12) : Math.max(0.25, d / 18);
  throwTo(new ArcCurve(hand(fr, 1.3), v3(to, lob ? 2.6 : 1.2), lob ? 1.8 : 0.3), dur).then(then);
}
async function play(a: Act) {
  const framed = playPts(a, ghost);
  busy = true;
  renderMenu();
  world.frame(framed, 2, 14);
  freshTurn = true;
  const s = sim;
  if (a.k === 'shoot') { await shoot(a.stepBack); return; }
  if (a.k === 'dunk') { await slam(s.holder, false); return; }
  if (a.k === 'oop') { combo += 1; hud(); await slam(a.to, true); return; }
  if (a.k === 'drive' && a.how === 'plain') a = { ...a, ok: rnd(s) < driveChance(s) };
  if (a.k === 'drive') pxsfx.squeak();
  if (a.k === 'pass' && a.how !== 'plain') say(a.how === 'noLook' ? 'NO-LOOK!' : a.how === 'juke' ? 'JUKE!' : 'LEAD LOB!', '#ffb02e');
  if (a.k === 'drive' && a.how === 'pnr') { say('PICK &amp; ROLL', '#ffb02e'); sfx.clash(); }
  if (a.k === 'hold' && a.how === 'fake') { say('FAKE!'); playAnim(att(s.holder), 'Crossover', 70); }
  if (a.k === 'hold' && a.how === 'fakePass' && a.to !== undefined) { say('PASS FAKE!'); const e = att(s.holder); faceTo(e, att(a.to).x, att(a.to).y); playAnim(e, 'Jab', 70); }
  const from = s.holder;
  applyAct(s, a);
  if (a.k === 'pass' && a.how !== 'lead') {
    combo += 1; hud();
    const to = a.to;
    // A juke: the ball goes to where he steps.
    const tgt = a.how === 'juke' ? s.mv[to].to ?? s.off[to] : s.off[to];
    passBall(from, tgt, false, () => { give(to); if (combo >= 2) { say(`x${combo}`); sfx.coin(); } });
  }
  if (a.k === 'pass' && a.how === 'lead') {
    combo += 1; hud();
    const g = clone(sim); runBeat(g);
    passBall(from, g.off[a.to], true, () => { flight = null; });
  }
  await beat();
  if (a.k === 'pass' && a.how === 'lead') { await slam(a.to, false, true); return; }
  if (a.k === 'pass' && carrier !== att(a.to)) give(a.to);
  if (s.drive) {
    say(s.drive.ok ? (s.help ? 'HELP COMES!' : 'BLOW BY!') : 'STOPPED!', s.drive.ok ? GOLD : BAD);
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
  hud();
  if (turns <= 0) { await end('SHOT CLOCK!'); return; }
  newTurn();
  busy = false;
  sub = 'root'; cur = 0;
  renderMenu();
}
function newTurn() {
  const s = sim;
  s.help = null;
  if (!s.trap && turns < TURNS && rnd(s) < 0.28) {
    const cands = TEAM.filter((d) => d !== s.holder && s.frozen[d] <= s.t && dist(s.def[d], s.off[s.holder]) < 7);
    if (cands.length) { s.trap = { d: cands[Math.floor(rnd(s) * cands.length)], turns: 2 }; sfx.whistle(); say('TRAP!', BAD); }
  }
  pickMotion(s);
}
async function stolen(d: number) {
  const e = dfn(d);
  playAnim(e, 'Steal', 60);
  carrier = e;
  sfx.bad();
  world.shake = 0.2;
  await end('STOLEN!', BAD);
}
async function end(w: string, color = BAD) {
  say(w, color);
  if (color !== BAD) sfx.buzzer();
  await wait(1.2);
  finishPoss();
}
async function shoot(stepBack: boolean) {
  const s = sim;
  const i = s.holder;
  const e = att(i);
  const h = s.off[i];
  const three = isThree(h) || stepBack;
  const made = rnd(s) < shotChance(s, stepBack);
  if (stepBack) {
    say('STEP-BACK!', '#ffb02e');
    const l = dist(h, H) || 1;
    glide(e, e.x + ((e.x - H.x) / l) * 0.9, e.y + ((e.y - H.y) / l) * 0.9, 0.25);
    playAnim(e, 'Side_Step', 50);
    await wait(0.3);
  }
  const tag = inDunk(h) ? 'Layup' : three ? 'Jumpshot_2' : 'Jumpshot';
  world.frame([...pts(e), ...rimPts()], 2, 14);
  faceTo(e, H.x, H.y);
  playAnim(e, tag, 70);
  const rel = (Math.max(1, releaseIndex(tag)) * 70) / 1000;
  jump(e, 0.5, Math.max(0.5, rel + 0.25));
  await wait(rel);
  const d = dist(e, H);
  const RIM = w3(H.x, H.y, 3.05);
  await throwTo(new ArcCurve(hand(e, 2.0), RIM, 1 + d * 0.15), 0.6 + d * 0.05);
  if (made) {
    world.kickNet(); sfx.swish();
    throwTo(new ArcCurve(RIM, w3(H.x, H.y + 0.4, 0.15), 0), 0.35);
    const pts = three ? 3 : 2;
    score += pts; hud();
    say(`+${pts}`, GOOD); sfx.good(); world.cheer();
  } else {
    world.kickRim(); sfx.rim();
    throwTo(new ArcCurve(RIM, w3(H.x + (Math.random() - 0.5) * 3, H.y + 2.2, 0.15), 0.8), 0.6);
    say('MISS', BAD); sfx.bad();
  }
  await wait(1.2);
  finishPoss();
}
/** A dunk: the holder's own, an alley-oop thrown now, or a lead lob already caught at the end of the beat. */
async function slam(i: number, oop: boolean, caught = false) {
  const e = att(i);
  if (oop) {
    say('ALLEY-OOP!', GOLD);
    await new Promise<void>((res) => passBall(sim.holder, sim.off[i], true, res));
  }
  give(i);
  void caught;
  const mult = Math.max(1, combo);
  const pts = 2 * mult;
  const tag = mult >= 3 ? 'Dunk_1' : 'Dunk_3';
  faceTo(e, H.x, H.y);
  const rel = (Math.max(1, releaseIndex(tag)) * 70) / 1000;
  playAnim(e, tag, 70);
  glide(e, H.x + (e.x < H.x ? -0.3 : 0.3), H.y + 0.5, rel);
  if (!world.reduce) world.cinematic(H.x, H.y + 0.5, 2.0, 1.1);
  jump(e, 1.2, rel + 0.4);
  await wait(rel);
  const RIM = w3(H.x, H.y, 3.05);
  throwTo(new ArcCurve(RIM, w3(H.x, H.y + 0.3, 0.15), 0), 0.35);
  world.kickNet(); world.hitStop(0.1); pxsfx.slam(); sfx.swish(); world.cheer(mult);
  world.shake = mult >= 3 ? 0.5 : 0.3;
  if (mult >= 2) world.burst(H.x, H.y, 3.05, mult >= 4 ? 'bolt' : 'fire', Math.min(2, mult / 2));
  score += pts; hud();
  say(mult >= 4 ? `MEGA SLAM +${pts}` : mult >= 2 ? `SLAM x${mult} +${pts}` : `SLAM +${pts}`, GOLD);
  if (mult >= 3) sfx.levelUp(); else sfx.good();
  await wait(1.4);
  finishPoss();
}
function finishPoss() { live = false; busy = false; renderMenu(); ended?.(); }

// ---------------------------------------------------------------- HUD and the game
function hud() {
  $('s0').textContent = String(score);
  $('s1').textContent = String(Math.max(best(), score));
  $('possn').innerHTML = `${icon('ball', 16)}<b>${Math.max(1, Math.min(poss, POSSESSIONS))}/${POSSESSIONS}</b>`;
  // The shot clock: one square per turn left.
  $('moves').innerHTML = Array.from({ length: TURNS }, (_, i) => `<i class="${i < turns ? 'on' : ''}"></i>`).join('');
  const t0 = $('t0');
  t0.querySelectorAll('.fpips i').forEach((p, k) => p.classList.toggle('on', k < combo));
  t0.classList.toggle('full', combo >= 3);
}
async function possession() {
  sim = newSim();
  for (const e of ents) { e.act = null; e.glide = null; e.jumpT = 0; }
  placeFromSim();
  for (const e of ents) { e.px = e.x; e.py = e.y; }
  give(PG);
  combo = 0; turns = TURNS;
  poss += 1;
  world.overview();
  freshTurn = true;
  hud();
  await wait(0.3);
  say(`BALL ${poss}`, LIGHT);
  sfx.whistle();
  live = true; busy = false; sub = 'root'; cur = 0;
  renderMenu();
  await new Promise<void>((res) => { ended = res; });
  ended = null;
}
function best(): number { try { return Number(localStorage.getItem('trio-best') || 0); } catch { return 0; } }
function saveBest(v: number) { try { localStorage.setItem('trio-best', String(v)); } catch { /* private mode */ } }
async function game() {
  for (;;) {
    $('start').classList.add('show');
    await new Promise<void>((res) => { $('go').onclick = () => { unlockAudio(); sfx.tap(); res(); }; });
    $('start').classList.remove('show');
    score = 0; poss = 0;
    while (poss < POSSESSIONS) await possession();
    const b = best();
    if (score > b) saveBest(score);
    $('res').innerHTML = `FINAL <b>${score}</b>${score > b ? ' &middot; <em>NEW BEST!</em>' : ` &middot; BEST ${b}`}`;
    $('go').innerHTML = `${icon('play', 26)} PLAY AGAIN`;
    sfx.buzzer();
    hud();
  }
}

// Hook for automated checks (same shape as the Tactics one).
(window as unknown as { __tac: unknown }).__tac = {
  get state() {
    return sim ? {
      live, busy, sub, holder: sim.holder, combo, turns, score, poss, trap: sim.trap?.d ?? null,
      open: TEAM.map((i) => openness(sim, i)), items: live && !busy ? shown.map((x) => `${x.label}|${x.note ?? ''}`) : [], notes: ghost?.notes ?? [],
    } : null;
  },
  choose: (label: string) => {
    if (label === '&#9664;') { back(); return 0; }
    const k = shown.findIndex((x) => x.label.startsWith(label));
    if (k >= 0) { setCur(k, true); choose(k); }
    return k;
  },
  ghost: () => ghost && ghost.off.concat(ghost.def).map((p) => `${p.x.toFixed(3)},${p.y.toFixed(3)}`).join(' '),
  real: () => sim.off.concat(sim.def).map((p) => `${p.x.toFixed(3)},${p.y.toFixed(3)}`).join(' '),
  start: () => $('go').click(),
};

app.innerHTML = '<div class="screen boot"><p>LOADING...</p></div>';
Promise.all([loadAtlas(), initIcons(), document.fonts?.load('16px "Press Start 2P"').catch(() => null)]).then(() => {
  mountScreen();
  bindWindow();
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

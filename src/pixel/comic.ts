// Comic panels of the pixel edition: drawings made in code (no sprites, nothing from the court), one per kind of
// moment, so a panel explains what happened instead of repeating the scene: the fingertips that miss the ball, the
// big hand that swats it, the sneakers that give way, the ball through the net. They are drawn like a comic, not
// like the game: smooth shapes with a thick ink outline, flat colors with one shade, halftone, speed and focus
// lines, and the sound word lettered inside the panel. A drawing is 80x60 units, redrawn every frame at the
// panel's size on screen (device pixels), with a short animation, in the skin and kit colors of its players.
import { mix, type Look } from './sprites';

export type ArtId =
  | 'nearmiss' | 'thread' | 'steal' | 'pick' | 'block' | 'ankles' | 'blowby'
  | 'rim' | 'dunk' | 'rebound' | 'charge' | 'held' | 'bite' | 'space';
/** Outcome of a shot panel, once the ball lands (null while it is in the air). */
export type ArtRes = 'make' | 'splash' | 'miss' | null;
export type ArtTone = 'good' | 'bad' | 'mid' | 'gold';
/** Drawing size in units (4:3); a panel scales it to its size on screen. */
export const ART_W = 80, ART_H = 60;
/**
 * What a drawing needs: its clock, the looks of its two players (a: the one who decided it), a shot's result and
 * when it came (rt), the sound word and its tone, and still (reduced motion: one frame, no pops).
 */
export interface ArtCtx { t: number; a: Look | null; b: Look | null; res: ArtRes; rt: number; seed: number; word: string; tone: ArtTone; still: boolean }

type G = CanvasRenderingContext2D;
type V = [number, number];
const TAU = Math.PI * 2;

// ---------------------------------------------------------------- palette
const INK = '#1b1029', WHITE = '#ffffff', YELLOW = '#ffe066';
const BALL = '#f38b2a', BALL_D = '#c4581a', BALL_L = '#ffd6a8';
const RIM = '#ff6a1a', RIM_D = '#b4440f';
const BOARD = '#f2f8ff', BOARD_D = '#c9d6ea', RED = '#e63946', STEEL = '#9aa5bd', STEEL_D = '#647089';
const SHOE = '#f8f6ff', SHOE_D = '#cbc4e2', SOLE = '#3b2f4a';
const SOCK = '#ffffff', SOCK_D = '#d8d2ec';
const FLOOR = '#e3a867', FLOOR_D = '#bf8148', FLOOR_L = '#f6cf9c';
const SWEAT = '#c4ecff', DUST = '#f1e4cb', DUST_D = '#d6c3a0';
const CREAM = '#fff3d6', CREAM_D = '#f1d9a6';
const LILAC = '#f1e8ff', LILAC_D = '#dccbfa';
const NIGHT = '#2a2150', NIGHT_D = '#3d3278';
/** The sound word's fill per tone (the word itself says what happened; the color only adds to it). */
const TONE_FILL: Record<ArtTone, string> = { good: '#8ff0c4', bad: '#ff6b88', mid: WHITE, gold: YELLOW };

/** Ink outline thickness outside every shape, and how far a shape's lit part shifts toward the light (units). */
const IW = 0.62, SH = 0.8;

interface Cols { skin: string; skinD: string; jersey: string; jerseyD: string; band: string; bandD: string; trim: string; hair: string; hairD: string }
const FALLBACK: Look = { skin: '#c68642', hair: '#2e222f', hairStyle: 0, kit: { jersey: '#3a86ff', shade: '#2552a8', stripe: null, stripe2: null, band: '#ffd166' } };
const colCache = new WeakMap<Look, Cols>();
/** A player's colors for the drawings: skin, jersey, the wristband (his kit's band or stripe), hair; each with a shade. */
function cols(l: Look | null): Cols {
  const L = l ?? FALLBACK;
  let k = colCache.get(L);
  if (!k) {
    const band = L.kit.band ?? L.kit.stripe ?? L.kit.shade;
    k = {
      skin: L.skin, skinD: mix(L.skin, INK, 0.3), jersey: L.kit.jersey, jerseyD: L.kit.shade, band, bandD: mix(band, INK, 0.32),
      trim: L.kit.stripe ?? L.kit.band ?? WHITE, hair: L.hair, hairD: mix(L.hair, INK, 0.35),
    };
    colCache.set(L, k);
  }
  return k;
}

// ---------------------------------------------------------------- helpers
const cl = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
/** Ease out (cubic). */
const eo = (k: number) => 1 - Math.pow(1 - cl(k), 3);
/** 0..1 while t goes from t0 to t1. */
const span = (t: number, t0: number, t1: number) => cl((t - t0) / (t1 - t0));
const hsh = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
/** Steps on and off (blinks) at f per second. */
const blink = (t: number, f: number) => (Math.floor(t * f) & 1) === 1;

function seg(g: G, x1: number, y1: number, x2: number, y2: number) { g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); }
function poly(pts: number[]): Path2D {
  const p = new Path2D();
  p.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) p.lineTo(pts[i], pts[i + 1]);
  p.closePath();
  return p;
}
/** A closed smooth shape through the midpoints of a polygon (its corners become curves). */
function smooth(pts: number[]): Path2D {
  const n = pts.length / 2, p = new Path2D();
  const mid = (i: number): V => { const a = i % n, b = (i + 1) % n; return [(pts[a * 2] + pts[b * 2]) / 2, (pts[a * 2 + 1] + pts[b * 2 + 1]) / 2]; };
  const m0 = mid(n - 1);
  p.moveTo(m0[0], m0[1]);
  for (let i = 0; i < n; i++) { const m = mid(i); p.quadraticCurveTo(pts[i * 2], pts[i * 2 + 1], m[0], m[1]); }
  p.closePath();
  return p;
}
function circle(x: number, y: number, r: number): Path2D { const p = new Path2D(); p.arc(x, y, r, 0, TAU); return p; }

/**
 * A figure: capsules (limbs, fingers) and shapes inked as one silhouette. outline() draws the ink of all of them,
 * fill() their colors: the shade color, then the base color shifted toward the light (top left), so every part
 * keeps a shaded rim on its lower right.
 */
type Part = { c: string; d?: string } & ({ cap: [number, number, number, number]; w: number } | { path: Path2D });
class Fig {
  private ps: Part[] = [];
  cap(a: V, b: V, w: number, c: string, d?: string) { this.ps.push({ cap: [a[0], a[1], b[0], b[1]], w, c, d }); return this; }
  path(p: Path2D, c: string, d?: string) { this.ps.push({ path: p, c, d }); return this; }
  outline(g: G) {
    g.strokeStyle = INK; g.fillStyle = INK;
    for (const q of this.ps) {
      if ('cap' in q) { g.lineWidth = q.w + 2 * IW; seg(g, ...q.cap); }
      else { g.lineWidth = 2 * IW; g.fill(q.path); g.stroke(q.path); }
    }
  }
  fill(g: G) {
    for (const q of this.ps) {
      if ('cap' in q) {
        const [x1, y1, x2, y2] = q.cap;
        g.strokeStyle = q.d ?? q.c; g.lineWidth = q.w; seg(g, x1, y1, x2, y2);
        if (q.d) { const o = q.w * 0.08; g.strokeStyle = q.c; g.lineWidth = q.w * 0.76; seg(g, x1 - o, y1 - o, x2 - o, y2 - o); }
      } else {
        g.fillStyle = q.d ?? q.c; g.fill(q.path);
        if (q.d) { g.save(); g.clip(q.path); g.translate(-SH, -SH); g.fillStyle = q.c; g.fill(q.path); g.restore(); }
      }
    }
  }
  draw(g: G) { this.outline(g); this.fill(g); return this; }
}

// ---------------------------------------------------------------- backgrounds
/** Sunburst: wedges of two colors around a point (impacts). */
function sun(g: G, cx: number, cy: number, c1: string, c2: string, n: number, rot: number) {
  g.fillStyle = c2; g.fillRect(0, 0, ART_W, ART_H);
  g.fillStyle = c1; g.beginPath();
  const R = 140, w = TAU / n;
  for (let i = 0; i < n; i += 2) {
    const a0 = rot + i * w, a1 = a0 + w;
    g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a0) * R, cy + Math.sin(a0) * R); g.lineTo(cx + Math.cos(a1) * R, cy + Math.sin(a1) * R); g.closePath();
  }
  g.fill();
}
/** Halftone: a grid of dots that grow toward one corner (the comic print look). */
function dots(g: G, base: string, dot: string, fx: number, fy: number) {
  g.fillStyle = base; g.fillRect(0, 0, ART_W, ART_H);
  g.fillStyle = dot; g.beginPath();
  const D = Math.hypot(ART_W, ART_H);
  for (let gy = 0, row = 0; gy < ART_H + 3; gy += 3, row++) {
    for (let gx = (row & 1) * 1.5; gx < ART_W + 3; gx += 3) {
      const r = 1.3 * (1 - (Math.hypot(gx - fx, gy - fy) / D) * 1.2);
      if (r > 0.15) { g.moveTo(gx + r, gy); g.arc(gx, gy, r, 0, TAU); }
    }
  }
  g.fill();
}
/** Speed lines: horizontal strokes running across (vx units per second). */
function streaks(g: G, base: string, line: string, t: number, seed: number, vx: number, n = 16) {
  g.fillStyle = base; g.fillRect(0, 0, ART_W, ART_H);
  g.strokeStyle = line; g.lineWidth = 0.7;
  for (let i = 0; i < n; i++) {
    const y = 1 + hsh(seed + i) * (ART_H - 2), len = 8 + hsh(seed + i + 40) * 24;
    const x = (((hsh(seed + i + 80) * 140 + vx * t) % 140) + 140) % 140 - 30;
    seg(g, x, y, x + len, y);
  }
}
/** Manga focus lines: thin ink wedges from the edges toward a clear oval around (cx, cy). They jitter with t. */
function focus(g: G, cx: number, cy: number, rx: number, ry: number, seed: number, n = 44, col = INK) {
  g.fillStyle = col; g.beginPath();
  const R = 120;
  for (let i = 0; i < n; i++) {
    const a = ((i + hsh(seed + i) * 0.7) * TAU) / n, w = 0.012 + hsh(seed + i * 3 + 7) * 0.022, k = 1 + hsh(seed + i * 5 + 13) * 0.45;
    g.moveTo(cx + Math.cos(a - w) * R, cy + Math.sin(a - w) * R);
    g.lineTo(cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k);
    g.lineTo(cx + Math.cos(a + w) * R, cy + Math.sin(a + w) * R);
    g.closePath();
  }
  g.fill();
}
/** Wooden floor from y0 down, with its edge inked. */
function floor(g: G, y0: number) {
  g.fillStyle = FLOOR; g.fillRect(0, y0, ART_W, ART_H - y0);
  g.fillStyle = FLOOR_L; g.fillRect(0, y0, ART_W, 1);
  g.strokeStyle = FLOOR_D; g.lineWidth = 0.45;
  for (let y = y0 + 3.5; y < ART_H; y += 3.5) seg(g, 0, y, ART_W, y);
  for (let i = 0; i < 6; i++) { const x = (i * 17 + (y0 * 3) % 11) % ART_W, y = y0 + 1 + (i % 3) * 3.5; seg(g, x, y, x, y + 3.5); }
  g.strokeStyle = INK; g.lineWidth = 0.7; seg(g, 0, y0, ART_W, y0);
}

// ---------------------------------------------------------------- things
/** The ball: ink outline, shaded body, seams that turn with the spin, a shine. */
function ball(g: G, x: number, y: number, r: number, rot: number) {
  g.fillStyle = INK; g.fill(circle(x, y, r + IW));
  g.fillStyle = BALL_D; g.fill(circle(x, y, r));
  g.save();
  g.clip(circle(x, y, r));
  g.fillStyle = BALL; g.fill(circle(x - r * 0.17, y - r * 0.17, r * 0.93));
  g.translate(x, y); g.rotate(rot);
  g.strokeStyle = INK; g.lineWidth = Math.max(0.45, r * 0.1);
  seg(g, -r, 0, r, 0);
  seg(g, 0, -r, 0, r);
  g.beginPath(); g.arc(-1.6 * r, 0, 1.3 * r, -1, 1); g.stroke();
  g.beginPath(); g.arc(1.6 * r, 0, 1.3 * r, Math.PI - 1, Math.PI + 1); g.stroke();
  g.restore();
  g.fillStyle = BALL_L;
  g.beginPath(); g.ellipse(x - r * 0.45, y - r * 0.5, r * 0.24, r * 0.13, -0.75, 0, TAU); g.fill();
}

/**
 * A hand at palm (x, y), fingers pointing at angle ang, size s; the forearm runs back off the panel with a
 * wristband in the kit color. curl closes the fingers (a grip), mirror puts the thumb on the other side.
 * Each finger has its own outline (so they read apart); the palm covers their roots. Returns the middle fingertip.
 */
function hand(g: G, k: Cols, x: number, y: number, ang: number, s: number, o: { mirror?: boolean; curl?: number; spread?: number } = {}): V {
  const sg = o.mirror ? -1 : 1, curl = o.curl ?? 0, spread = o.spread ?? 0.26;
  const ux = Math.cos(ang), uy = Math.sin(ang), vx = -uy * sg, vy = ux * sg;
  const P = (a: number, b: number): V => [x + (ux * a + vx * b) * s, y + (uy * a + vy * b) * s];
  const ta = 1.0 - 0.5 * curl;
  const body = new Fig()
    .cap(P(-3, 0), P(-70, 0), 7.2 * s, k.skin, k.skinD)
    .cap(P(-7.2, 0), P(-11.2, 0), 8.6 * s, k.band, k.bandD)
    .cap(P(-0.6, -2), P(-0.6, 2.2), 8.4 * s, k.skin, k.skinD)
    .cap(P(-0.6, 3.6), P(-0.6 + Math.cos(ta) * 5.4, 3.6 + Math.sin(ta) * 5.4), 3.1 * s, k.skin, k.skinD);
  body.outline(g);
  const lens = [5.0, 6.8, 7.6, 6.9];
  let tip: V = [x, y];
  for (let i = 0; i < 4; i++) {
    const off = -3.6 + 2.4 * i, a = (i - 1.5) * spread * (1 - curl * 0.7), len = lens[i] * (1 - 0.45 * curl);
    const e = P(2.4 + Math.cos(a) * len, off + Math.sin(a) * len);
    new Fig().cap(P(2.4, off), e, 2.5 * s, k.skin, k.skinD).draw(g);
    if (i === 2) tip = e;
  }
  body.fill(g);
  // The wristband's trim line.
  g.strokeStyle = INK; g.lineWidth = 0.35 * s;
  const m0 = P(-9.2, -4.3), m1 = P(-9.2, 4.3);
  seg(g, m0[0], m0[1], m1[0], m1[1]);
  return tip;
}

/** A sneaker seen from the side, sole point (x, y), toe to dir (+1 right), tilted (radians, clockwise). */
function shoe(g: G, x: number, y: number, dir: number, tilt: number, s: number, accent: string) {
  const cs = Math.cos(tilt), sn = Math.sin(tilt);
  const T = (pts: number[]) => {
    const o: number[] = [];
    for (let i = 0; i < pts.length; i += 2) { const px = pts[i] * dir * s, py = pts[i + 1] * s; o.push(x + px * cs - py * sn, y + px * sn + py * cs); }
    return o;
  };
  const P = (a: number, b: number): V => { const q = T([a, b]); return [q[0], q[1]]; };
  new Fig()
    .path(smooth(T([-8.2, 0.4, -8.8, -4.2, -6.8, -8.2, -1.8, -8.4, 0.8, -6.2, 5.2, -4.8, 9.2, -3.4, 11, -1.2, 11, 0.6])), SHOE, SHOE_D)
    .path(smooth(T([-9, -0.4, 11.4, -0.4, 11.8, 1.9, -9, 1.9])), SOLE)
    .draw(g);
  new Fig().cap(P(-5.6, -3.4), P(4.6, -2.3), 2.0 * s, accent).draw(g);
  g.strokeStyle = INK; g.lineWidth = 0.4 * s;
  for (const [a, b] of [[0.4, -6.8], [2.4, -5.8], [4.4, -4.9]] as const) { const p = P(a - 0.8, b - 0.2), q = P(a + 0.8, b + 0.6); seg(g, p[0], p[1], q[0], q[1]); }
}
/** A leg from the hip (usually off the panel) down to a sneaker at (fx, fy); bend pushes the knee sideways. */
function legShoe(g: G, k: Cols, hx: number, hy: number, fx: number, fy: number, dir: number, tilt: number, s: number, bend = 0): V {
  const px = -3.6 * dir * s, py = -7.4 * s;
  const ax = fx + px * Math.cos(tilt) - py * Math.sin(tilt), ay = fy + px * Math.sin(tilt) + py * Math.cos(tilt);
  const dx = ax - hx, dy = ay - hy, l = Math.hypot(dx, dy) || 1;
  const kx = (hx + ax) / 2 - (dy / l) * bend, ky = (hy + ay) / 2 + (dx / l) * bend;
  const kl = Math.hypot(kx - ax, ky - ay) || 1;
  new Fig()
    .cap([hx, hy], [kx, ky], 8.2 * s, k.skin, k.skinD)
    .cap([kx, ky], [ax, ay], 6.6 * s, k.skin, k.skinD)
    .cap([ax, ay], [ax + ((kx - ax) / kl) * 6 * s, ay + ((ky - ay) / kl) * 6 * s], 7.0 * s, SOCK, SOCK_D)
    .draw(g);
  shoe(g, fx, fy, dir, tilt, s, k.band);
  return [ax, ay];
}
/** The bottom of a pair of shorts across the top of the panel (legs come out of it). */
function shorts(g: G, k: Cols, x0: number, x1: number, yb: number) {
  const m = (x0 + x1) / 2;
  new Fig().path(poly([x0 - 2, -3, x1 + 2, -3, x1, yb, m + 3, yb - 2, m - 3, yb - 2, x0, yb]), k.jersey, k.jerseyD).draw(g);
  g.strokeStyle = k.trim; g.lineWidth = 1.1;
  seg(g, x0 + 1.2, yb - 1.6, m - 3.6, yb - 3.2); seg(g, m + 3.6, yb - 3.2, x1 - 1.2, yb - 1.6);
}
/** One leg of a pair of shorts at the top of the panel (a single leg seen close). */
function shortLeg(g: G, k: Cols, hx: number, yb: number, lean = 0) {
  new Fig().path(poly([hx - 7, -3, hx + 7, -3, hx + 8 + lean, yb, hx - 8 + lean, yb]), k.jersey, k.jerseyD).draw(g);
  g.strokeStyle = k.trim; g.lineWidth = 1.1;
  seg(g, hx - 6.6 + lean, yb - 1.6, hx + 6.6 + lean, yb - 1.6);
}
/** A head (close-up bodies): face, hair on top, an ear, eyes by mood (dir: where it looks). */
function head(g: G, k: Cols, x: number, y: number, dir: number, mood: 'focus' | 'ouch' | 'calm') {
  new Fig()
    .path(circle(x, y, 7), k.skin, k.skinD)
    .path(circle(x - dir * 5.8, y + 0.8, 1.8), k.skin, k.skinD)
    .path(smooth([x - 8, y - 1, x - 7.5, y - 8, x, y - 10.5, x + 7.5, y - 8, x + 8, y - 1, x + dir * 2, y - 5]), k.hair, k.hairD)
    .draw(g);
  const ex = x + dir * 2.6;
  g.strokeStyle = INK; g.fillStyle = INK; g.lineWidth = 0.7;
  if (mood === 'ouch') {
    // Squeezed shut: > <
    g.beginPath(); g.moveTo(ex - 4, y - 1.6); g.lineTo(ex - 2.2, y - 0.3); g.lineTo(ex - 4, y + 1); g.stroke();
    g.beginPath(); g.moveTo(ex + 4, y - 1.6); g.lineTo(ex + 2.2, y - 0.3); g.lineTo(ex + 4, y + 1); g.stroke();
    g.beginPath(); g.ellipse(ex, y + 4, 1.6, 1.1, 0, 0, TAU); g.fill();
  } else {
    g.beginPath(); g.ellipse(ex - 2.4, y - 0.2, 0.7, 1.2, 0, 0, TAU); g.ellipse(ex + 2.4, y - 0.2, 0.7, 1.2, 0, 0, TAU); g.fill();
    if (mood === 'focus') { seg(g, ex - 4, y - 3.2, ex - 1.4, y - 2.2); seg(g, ex + 4, y - 3.2, ex + 1.4, y - 2.2); }
    seg(g, ex - 1.2, y + 4, ex + 1.2, y + 4);
  }
}

// ---------------------------------------------------------------- effects
/** An impact star: ink outline, white, a yellow core. */
function impact(g: G, x: number, y: number, R: number, rot: number) {
  const pts = (rr: number, k: number) => {
    const o: number[] = [];
    for (let i = 0; i < 16; i++) { const a = rot + (i * Math.PI) / 8, q = i & 1 ? rr * k : rr; o.push(x + Math.cos(a) * q, y + Math.sin(a) * q); }
    return poly(o);
  };
  const out = pts(R, 0.48);
  g.strokeStyle = INK; g.lineWidth = 2 * IW; g.lineJoin = 'miter'; g.stroke(out); g.lineJoin = 'round';
  g.fillStyle = WHITE; g.fill(out);
  g.fillStyle = YELLOW; g.fill(pts(R * 0.55, 0.5));
}
/** A drop of sweat. */
function drop(g: G, x: number, y: number) {
  const p = new Path2D();
  p.moveTo(x, y - 5.4); p.quadraticCurveTo(x + 2.6, y - 1.4, x + 2.2, y + 0.4); p.arc(x, y + 0.2, 2.2, 0.1, Math.PI - 0.1); p.quadraticCurveTo(x - 2.6, y - 1.4, x, y - 5.4);
  new Fig().path(p, SWEAT).draw(g);
  g.fillStyle = WHITE; g.beginPath(); g.ellipse(x - 0.8, y - 0.4, 0.5, 0.9, 0.3, 0, TAU); g.fill();
}
/** A little cloud of dust. */
function puff(g: G, x: number, y: number, r: number) {
  if (r < 0.6) return;
  new Fig().path(circle(x, y, r), DUST, DUST_D).path(circle(x + r * 0.8, y + r * 0.25, r * 0.7), DUST, DUST_D).path(circle(x - r * 0.75, y + r * 0.3, r * 0.6), DUST, DUST_D).draw(g);
}
/** A four-point sparkle. */
function twinkle(g: G, x: number, y: number, r: number, c: string) {
  const q = r * 0.28;
  new Fig().path(poly([x, y - r, x + q, y - q, x + r, y, x + q, y + q, x, y + r, x - q, y + q, x - r, y, x - q, y - q]), c).draw(g);
}
/** A crack (a zigzag): something gave way. */
function crack(g: G, x: number, y: number) {
  const z = [x - 5, y - 4, x - 1, y - 2, x - 3, y + 1, x + 2, y + 3, x + 1, y + 6];
  for (const [w, c] of [[1.9, INK], [0.6, WHITE]] as const) {
    g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(z[0], z[1]);
    for (let i = 2; i < z.length; i += 2) g.lineTo(z[i], z[i + 1]);
    g.stroke();
  }
}
/** A double arrow (the room he made). */
function arrow2(g: G, x1: number, x2: number, y: number) {
  if (x2 - x1 < 12) return;
  new Fig().path(poly([x1, y, x1 + 6, y - 5, x1 + 6, y - 1.8, x2 - 6, y - 1.8, x2 - 6, y - 5, x2, y, x2 - 6, y + 5, x2 - 6, y + 1.8, x1 + 6, y + 1.8, x1 + 6, y + 5]), WHITE).draw(g);
}
/** Short strokes around a point (a grip, a shake). */
function burstLines(g: G, x: number, y: number, r0: number, r1: number, angs: number[], c: string) {
  for (const [w, col] of [[1.6, INK], [0.55, c]] as const) {
    g.strokeStyle = col; g.lineWidth = w;
    for (const a of angs) seg(g, x + Math.cos(a) * r0, y + Math.sin(a) * r0, x + Math.cos(a) * r1, y + Math.sin(a) * r1);
  }
}
/** Motion lines: short ink strokes (x, y, length) behind something fast. */
function motion(g: G, ls: number[][], w = 0.6) {
  g.strokeStyle = INK; g.lineWidth = w;
  for (const [x, y, l] of ls) seg(g, x, y, x + l, y);
}

// ---------------------------------------------------------------- the drawings
/** A pass his fingertips just miss (two hands: it went through the gap). Slow motion: the ball crawls by. */
function nearmiss(g: G, c: ArtCtx, two: boolean) {
  const t = c.t, k = cols(c.a);
  streaks(g, CREAM, CREAM_D, t, c.seed, -220);
  const by = two ? 31 : 21, bx = 8 + t * 48;
  motion(g, [[bx - 32, by - 5, 16], [bx - 38, by, 24], [bx - 30, by + 5, 14]]);
  ball(g, bx, by, 7.5, t * 4);
  const inK = eo(span(t, 0, 0.16)), jit = blink(t, 16) ? 0.5 : 0;
  const hx = 52 + (1 - inK) * 18 + jit, hy = (two ? 57 : 46) + (1 - inK) * 18;
  const tip = hand(g, k, hx, hy, -1.95, 1.25);
  if (two) hand(g, k, 25 - (1 - inK) * 18 - jit, 5 - (1 - inK) * 18, 1.2, 1.2, { mirror: true });
  if (t > 0.16) {
    // Straining: little shake strokes at the fingertips, a drop of sweat.
    const f = blink(t, 10) ? 0.6 : 0;
    motion(g, [[tip[0] - 8, tip[1] + f, 3], [tip[0] + 5, tip[1] + 2 - f, 3]], 0.7);
    drop(g, hx + 14, hy - 12 - (t - 0.16) * 14);
  }
}

/** A steal off the dribble: his hand slaps the ball away from under the dribbler's hand. */
function steal(g: G, c: ArtCtx) {
  const t = c.t, ka = cols(c.a), kb = cols(c.b), T0 = 0.18, u = t - T0;
  const flash = u >= 0 && u < 0.05;
  sun(g, 40, 32, flash ? WHITE : '#ffe39a', flash ? '#fff6cf' : '#ffd06a', 18, t * 0.4);
  if (u > 0) focus(g, 42, 32, 24, 17, c.seed + (c.still ? 0 : Math.floor(t * 12)));
  const jx = u > 0 && u < 0.4 && blink(t, 20) ? 0.6 : 0;
  hand(g, kb, 17 + jx, 13, 0.7, 1.15, { spread: u > 0 ? 0.38 : 0.2 });
  let bx = 34, by = 33 - Math.abs(Math.sin(t * 9)) * 2;
  if (u > 0) { bx = 34 + u * 70; by = 33 + u * 30 + u * u * 40; }
  if (u <= 0) ball(g, bx, by, 8, t * 4);
  const sw = u < 0 ? eo(t / T0) : 1 + eo(u / 0.25) * 0.25;
  const hx = 92 - 35 * sw, hy = 44 - 6.5 * sw;
  if (u < 0) motion(g, [[hx + 9, hy - 6, 9], [hx + 9, hy - 1, 12], [hx + 9, hy + 4, 15]]);
  hand(g, ka, hx, hy, Math.PI + 0.25, 1.3, { spread: 0.22 });
  if (u > 0 && u < 0.3) impact(g, 41, 33, 11 * (1 - u / 0.3) + 3, c.seed);
  if (u > 0) {
    motion(g, [1, 2, 3].map((i) => [bx - 12 - i * 6, by - 6 + i * 3, 7]));
    ball(g, bx, by, 8, t * 14);
  }
  if (u > 0.1) drop(g, 33, 6 + (u - 0.1) * 8);
}

/** A pass picked off: the ball flies in and his hand closes on it. */
function pick(g: G, c: ArtCtx) {
  const t = c.t, ka = cols(c.a), T0 = 0.2, u = t - T0;
  if (u < 0) streaks(g, CREAM, CREAM_D, t, c.seed, -260);
  else { sun(g, 52, 34, u < 0.05 ? WHITE : '#ffe39a', u < 0.05 ? '#fff6cf' : '#ffd06a', 18, t * 0.4); focus(g, 52, 34, 20, 15, c.seed + (c.still ? 0 : Math.floor(t * 12))); }
  const bx = u < 0 ? -10 + (62 * t) / T0 : 52, by = u < 0 ? 22 + (12 * t) / T0 : 34;
  if (u < 0) motion(g, [[bx - 30, by - 5, 16], [bx - 36, by, 24], [bx - 28, by + 5, 14]]);
  ball(g, bx, by, 8, t * 6);
  const k = eo(span(t, 0, T0));
  hand(g, ka, 63 + (1 - k) * 16, 47 + (1 - k) * 12, -2.3, 1.3, { curl: u > 0 ? 0.55 : 0, spread: u > 0 ? 0.2 : 0.3 });
  if (u > 0 && u < 0.35) burstLines(g, 52, 34, 12, 17, [-2.6, -1.6, -0.6, 2.8], WHITE);
}

/** A block: the shooter's hand lets it go, a big hand comes up and swats it away. */
function block(g: G, c: ArtCtx) {
  const t = c.t, ka = cols(c.a), kb = cols(c.b), T0 = 0.14, u = t - T0;
  const flash = u >= 0 && u < 0.05;
  sun(g, 46, 22, flash ? WHITE : '#ffc98f', flash ? '#fff3d0' : '#ffab66', 18, -t * 0.3);
  if (u >= 0) focus(g, 46, 24, 22, 16, c.seed + (c.still ? 0 : Math.floor(t * 12)));
  hand(g, kb, 13, 51, -1.05, 1.1);
  let bx: number, by: number;
  if (u < 0) { const k = t / T0; bx = 24 + 20 * k; by = 37 - 15 * k; }
  else { bx = 44 - u * 110; by = 22 + u * 30 + u * u * 60; }
  if (u >= 0) motion(g, [0, 1, 2].map((i) => [bx + 10, by - 4 + i * 4, 10 + i * 4]));
  ball(g, bx, by, 8, t * 9);
  const sw = u < 0 ? eo(t / T0) : 1 + eo(u / 0.2) * 0.3;
  hand(g, ka, 74 - 17 * sw, 44 - 17 * sw, -2.2, 1.45, { spread: 0.3 });
  if (u >= 0 && u < 0.35) impact(g, 48, 20, 14 * (1 - u / 0.35) + 4, c.seed * 3);
}

/** Ankle breaker: the defender's feet slide out, his legs tangle, the ball crosses over in front. */
function ankles(g: G, c: ArtCtx) {
  const t = c.t, kb = cols(c.b);
  dots(g, LILAC, LILAC_D, 80, 0);
  floor(g, 50);
  const k = eo(span(t, 0.08, 0.38)), d7 = 7 * k;
  if (t > 0.12 && t < 0.75) { const q = span(t, 0.12, 0.75); puff(g, 24 - 12 * k, 48, 4 * Math.sin(q * Math.PI)); puff(g, 42 - 10 * k, 49, 3 * Math.sin(q * Math.PI)); }
  const ank = legShoe(g, kb, 30 + 6 * k, 6 + d7, 26 - 14 * k, 50, -1, -0.6 * k, 1.05, -5 * k);
  legShoe(g, kb, 48 + 6 * k, 6 + d7, 52 - 26 * k, 50 - k, 1, 0.35 * k, 1.05, 9 * k);
  shorts(g, kb, 22 + 6 * k, 56 + 6 * k, 10 + d7);
  if (t > 0.3) {
    crack(g, ank[0] + 2, ank[1] + 2);
    for (let i = 0; i < 3; i++) {
      const a = t * 6 + (i * TAU) / 3;
      twinkle(g, ank[0] + 3 + Math.cos(a) * 12, ank[1] - 5 + Math.sin(a) * 3.5, 2.6, YELLOW);
    }
  }
  const q = span(t, 0, 0.55);
  if (q < 1) {
    const bx = 76 - 88 * q, by = 45 - Math.abs(Math.sin(q * Math.PI * 2)) * 12;
    motion(g, [[bx + 9, by - 3, 12], [bx + 9, by + 2, 8]]);
    ball(g, bx, by, 6, t * 10);
  }
}

/** Blown by: his sneaker streaks past the defender's, who turns too late. */
function blowby(g: G, c: ArtCtx) {
  const t = c.t, ka = cols(c.a), kb = cols(c.b);
  streaks(g, CREAM, CREAM_D, t, c.seed, -320);
  floor(g, 50);
  const turned = t > 0.28;
  legShoe(g, kb, 19, 10, 22, 50, turned ? -1 : 1, turned ? 0.1 : -0.1, 1.0, turned ? 3 : 0);
  shortLeg(g, kb, 18, 13);
  const k = eo(span(t, 0, 0.3)), fx = -14 + 76 * k;
  motion(g, [0, 1, 2, 3].map((i) => [fx - 22 - i * 5, 30 + i * 5, 12 + i * 3]));
  if (k > 0.2 && k < 1) { puff(g, fx - 16, 48, 2.6); puff(g, fx - 23, 47, 1.9); }
  legShoe(g, ka, fx - 10, 10, fx, 50, 1, 0, 1.05, -3);
  shortLeg(g, ka, fx - 12, 13, 2);
  ball(g, Math.min(74, fx + 15), 44 - Math.abs(Math.sin(t * 9)) * 8, 6, t * 10);
  if (turned) drop(g, 33, 18 + (t - 0.28) * 6);
}

/** The rim: the ball comes down (does it go in?), then through the net, or off the iron; a dunk, a hand slams it. */
function hoop(g: G, c: ArtCtx, dunk: boolean) {
  const t = c.t, r = c.res, u = r ? Math.max(0, t - c.rt) : 0, ka = cols(c.a);
  const made = r === 'make' || r === 'splash';
  const slam = dunk && made;
  if (slam && u > 0.08) {
    sun(g, 40, 24, u < 0.14 ? WHITE : '#ff9a4d', u < 0.14 ? '#fff3d0' : '#ffbf66', 18, t * 0.4);
    focus(g, 40, 26, 26, 16, c.seed + (c.still ? 0 : Math.floor(t * 12)));
  } else dots(g, NIGHT, NIGHT_D, 40, 0);
  // Backboard and bracket.
  new Fig().path(poly([5, -2, 75, -2, 75, 9, 5, 9]), BOARD, BOARD_D).draw(g);
  g.strokeStyle = RED; g.lineWidth = 1.6;
  g.strokeRect(29.6, -1, 20.8, 8);
  new Fig().path(poly([36.5, 9, 43.5, 9, 43.5, 21, 36.5, 21]), STEEL, STEEL_D).draw(g);
  const cx = 40, rx = 16.5, ry = 4.4;
  let cy = 26, bend = 0;
  if (r === 'miss' && u > 0.1) cy += Math.sin(u * 60) * 1.6 * Math.exp(-(u - 0.1) * 6);
  if (slam && u > 0.08) bend = 4 * Math.exp(-(u - 0.08) * 5) * Math.cos((u - 0.08) * 22);
  const rim = (y: number, a0: number, a1: number) => {
    for (const [w, col] of [[1.9 + 2 * IW, INK], [1.9, RIM]] as const) { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.ellipse(cx, y, rx, ry, 0, a0, a1); g.stroke(); }
    // Shade on the lower edge of the iron.
    g.strokeStyle = RIM_D; g.lineWidth = 0.6; g.beginPath(); g.ellipse(cx, y + 0.55, rx, ry, 0, a0, a1); g.stroke();
  };
  // The ball.
  const ap = (tt: number) => dunk ? { x: 42, y: 4 + 8 * (1 - Math.exp(-tt * 5)) } : { x: 39 - 14 * Math.exp(-tt * 2.2), y: -8 + 19 * (1 - Math.exp(-tt * 2.2)) };
  let b = ap(r ? c.rt : t);
  if (made) { const k = span(u, 0, dunk ? 0.1 : 0.3); b = { x: b.x + (cx - b.x) * k, y: b.y + (cy + 52 - b.y) * k * k }; }
  else if (r === 'miss') {
    const hitP = { x: cx + 13, y: cy - 9 };
    if (u < 0.1) { const k = u / 0.1; b = { x: b.x + (hitP.x - b.x) * k, y: b.y + (hitP.y - b.y) * k }; }
    else { const w = u - 0.1; b = { x: hitP.x + w * 80, y: hitP.y - w * 70 + w * w * 160 }; }
  }
  rim(cy, Math.PI, TAU);
  if (b.y < ART_H + 10) {
    if (r === 'miss' && u > 0.1) motion(g, [[b.x - 18, b.y + 3, 8], [b.x - 16, b.y + 7, 6]]);
    ball(g, b.x, b.y, 8, t * 5);
  }
  // The net, in front of the ball: it flares and sways as the ball goes through.
  const fl = made ? Math.sin(span(u, dunk ? 0.04 : 0.08, 0.5) * Math.PI) : 0;
  const sway = made ? Math.sin(u * 25) * 2 * Math.exp(-u * 4) : 0;
  const N = 6, topW = 15, botW = 8 + fl * 6, nb = cy + 21 + fl * 2 + bend;
  const tx = (i: number) => cx - topW + (2 * topW * i) / N, bxf = (i: number) => cx - botW + (2 * botW * i) / N + sway;
  const net = new Path2D();
  for (let i = 0; i < N; i++) { net.moveTo(tx(i), cy + 2); net.lineTo(bxf(i + 1), nb); net.moveTo(tx(i + 1), cy + 2); net.lineTo(bxf(i), nb); }
  net.moveTo(tx(0), cy + 2); net.lineTo(bxf(0), nb); net.moveTo(tx(N), cy + 2); net.lineTo(bxf(N), nb);
  net.moveTo(bxf(0), nb); net.lineTo(bxf(N), nb);
  g.strokeStyle = INK; g.lineWidth = 1.3; g.stroke(net);
  g.strokeStyle = WHITE; g.lineWidth = 0.55; g.stroke(net);
  rim(cy + bend, 0, Math.PI);
  // The dunker's hand: on top of the ball, then down on the rim.
  if (dunk) {
    const k = slam ? span(u, 0, 0.1) : 0;
    const hx = b.x + 7 + (cx + 9 - (b.x + 7)) * k, hy = (slam ? Math.min(b.y, cy) : b.y) - 9 + (k ? (cy - 3 - (Math.min(b.y, cy) - 9)) * k : 0);
    hand(g, ka, hx, hy, 2.3, 1.25, { curl: slam && u > 0.1 ? 0.6 : 0.25 });
  }
  // Results: swish strokes (and sparkles from deep), or the clank.
  if (made && u > 0.1 && u < 0.8) {
    const f = blink(t, 12) ? 1 : 0;
    burstLines(g, cx, cy + 12, 19 + f, 25 + f, [Math.PI - 0.35, Math.PI - 0.75, 0.35, 0.75], WHITE);
  }
  if (slam && u > 0.08 && u < 0.4) impact(g, cx, cy + bend, 12 * (1 - (u - 0.08) / 0.32) + 4, c.seed);
  if (r === 'splash' && u > 0.1) {
    for (let i = 0; i < 4; i++) if (c.still || blink(t + i * 0.13, 6)) twinkle(g, cx + [-27, 28, -21, 23][i], cy + [-8, -4, 12, 16][i], 3, YELLOW);
  }
  if (r === 'miss' && u > 0.08 && u < 0.35) impact(g, cx + 13, cy - 2, 9 * (1 - (u - 0.08) / 0.27) + 3, c.seed);
  if (r === 'miss' && u > 0.1 && u < 0.7 && (c.still || blink(t, 14))) {
    burstLines(g, cx, cy, rx + 3, rx + 7, [-0.2, 0.1, Math.PI + 0.2, Math.PI - 0.1], WHITE);
  }
}

/** A rebound: the ball drops into two hands that close on it; the rival's hand comes up short. */
function rebound(g: G, c: ArtCtx) {
  const t = c.t, ka = cols(c.a), kb = cols(c.b), T0 = 0.14, u = t - T0;
  sun(g, 40, 24, '#d6f5ff', '#b0e6f7', 18, t * 0.25);
  const rin = eo(span(t, 0, 0.2));
  hand(g, kb, 61 + (1 - rin) * 14, 7 - (1 - rin) * 12, 2.55, 1.15, { spread: 0.32 });
  const by = u < 0 ? -10 + 34 * eo(t / T0) : 24 + (u < 0.3 && blink(t, 14) ? 0.6 : 0);
  ball(g, 40, by, 8.5, t * 3);
  const k = eo(span(t, 0, T0)), curl = u > 0 ? 0.4 : 0;
  hand(g, ka, 26 - (1 - k) * 8, 41 + (1 - k) * 24, -1.0, 1.2, { curl, spread: 0.22 });
  hand(g, ka, 54 + (1 - k) * 8, 41 + (1 - k) * 24, -2.14, 1.2, { curl, spread: 0.22, mirror: true });
  if (u > 0 && u < 0.4) burstLines(g, 40, 24, 12, 16, [-2.4, -1.57, -0.74], WHITE);
}

/** Taking a charge: the driver's shoulder into the planted defender's chest; he goes back, eyes shut. */
function charge(g: G, c: ArtCtx) {
  const t = c.t, kd = cols(c.a), ko = cols(c.b), T0 = 0.2, u = t - T0;
  const flash = u >= 0 && u < 0.05;
  sun(g, 44, 28, flash ? WHITE : '#ffb3a3', flash ? '#fff3d0' : '#ffcf9a', 18, t * 0.3);
  if (u > 0) focus(g, 44, 30, 22, 18, c.seed + (c.still ? 0 : Math.floor(t * 12)), 34);
  const hit = u > 0 ? eo(span(u, 0, 0.2)) : 0;
  // The defender, arms crossed over the chest.
  const dx = 59 + 7 * hit, lean = 7 * hit;
  new Fig().cap([dx + lean, 31], [dx, 72], 24, kd.jersey, kd.jerseyD).cap([dx + lean - 11, 31], [dx + lean + 11, 31], 10, kd.jersey, kd.jerseyD).draw(g);
  head(g, kd, dx + lean + 1, 17, -1, u > 0 ? 'ouch' : 'calm');
  new Fig().cap([dx + lean - 9, 36], [dx + lean + 8, 43], 6, kd.skin, kd.skinD).draw(g);
  new Fig().cap([dx + lean - 9, 43], [dx + lean + 8, 36], 6, kd.skin, kd.skinD).draw(g);
  // The driver, shoulder first, the ball tucked under his arm.
  const ax = u < 0 ? -18 + 40 * eo(t / T0) : 22 - 3 * hit;
  new Fig().cap([ax + 6, 31], [ax - 4, 72], 24, ko.jersey, ko.jerseyD).cap([ax - 5, 31], [ax + 16, 33], 10, ko.jersey, ko.jerseyD).draw(g);
  head(g, ko, ax + 7, 17, 1, 'focus');
  ball(g, ax - 9, 45, 7, 0.4);
  new Fig().cap([ax - 16, 38], [ax - 2, 50], 6, ko.skin, ko.skinD).draw(g);
  if (u < 0) motion(g, [0, 1, 2].map((i) => [ax - 26 - i * 4, 22 + i * 8, 10]));
  if (u > 0 && u < 0.35) impact(g, 45, 31, 12 * (1 - u / 0.35) + 3, c.seed);
  if (u > 0.08) { drop(g, dx + lean + 12, 6 + (u - 0.08) * 10); drop(g, dx + lean + 16, 14 + (u - 0.08) * 16); }
}

/** Held: he holds on to the ball, a wall of two hands right in front of it. */
function held(g: G, c: ArtCtx) {
  const t = c.t, kd = cols(c.a), ko = cols(c.b);
  dots(g, CREAM, CREAM_D, 0, 60);
  const k = eo(span(t, 0, 0.16)), back = eo(span(t, 0.16, 0.4)) * 4;
  ball(g, 27 - back, 30, 9, 0.6);
  hand(g, ko, 15 - back, 45, -0.75, 1.15, { curl: 0.35, spread: 0.22 });
  hand(g, kd, 71 + (1 - k) * 30, 38, -1.45, 1.2, { spread: 0.3, mirror: true });
  hand(g, kd, 53 + (1 - k) * 30, 34, -1.72, 1.2, { spread: 0.3 });
  if (t > 0.16) {
    const f = blink(t, 10) ? 0.6 : 0;
    burstLines(g, 50 + f, 30, 7, 10, [Math.PI - 0.5, Math.PI, Math.PI + 0.5], WHITE);
    drop(g, 20 - back, 14 - (t - 0.16) * 6);
  }
}

/** A pump fake that worked: the defender's sneakers fly up off the floor, the ball stays down. */
function bite(g: G, c: ArtCtx) {
  const t = c.t, ka = cols(c.a), kb = cols(c.b);
  dots(g, LILAC, LILAC_D, 0, 0);
  floor(g, 52);
  const k = eo(span(t, 0.02, 0.35)), lift = 26 * k;
  g.fillStyle = FLOOR_D; g.beginPath(); g.ellipse(26, 53.8, 14 - 6 * k, 1.8, 0, 0, TAU); g.fill();
  if (k > 0.1) { g.strokeStyle = INK; g.lineWidth = 0.6; for (const x of [12, 19, 29, 36]) seg(g, x, 54 - lift, x, 54 - lift * 0.3); }
  legShoe(g, kb, 17, 6 - lift, 18, 51 - lift, 1, 0.5 * k, 1.0);
  legShoe(g, kb, 34, 6 - lift, 33, 49 - lift, 1, 0.45 * k, 1.0);
  shorts(g, kb, 9, 42, 9 - lift);
  ball(g, 60, 41, 8.5, 0.3);
  hand(g, ka, 73, 28, 2.3, 1.15, { curl: 0.35 });
  if (t > 0.3) twinkle(g, 48, 27, c.still || blink(t, 8) ? 3.6 : 2.6, YELLOW);
}

/** A step-back: his sneaker skids back, a gap opens between him and the defender's. */
function space(g: G, c: ArtCtx) {
  const t = c.t, ka = cols(c.a), kb = cols(c.b);
  dots(g, CREAM, CREAM_D, 80, 0);
  floor(g, 50);
  const k = eo(span(t, 0.04, 0.32)), fx = 40 - 24 * k;
  if (k > 0.05) {
    g.strokeStyle = FLOOR_D; g.lineWidth = 0.8;
    seg(g, fx + 8, 51.5, fx + 8 + 22 * k, 51.5); seg(g, fx + 10, 53.5, fx + 10 + 16 * k, 53.5);
    puff(g, fx - 8, 47, 4 * Math.sin(span(t, 0.06, 0.7) * Math.PI));
  }
  legShoe(g, kb, 68, 10, 61, 50, -1, 0, 1.05, -3);
  shortLeg(g, kb, 69, 13, -1);
  legShoe(g, ka, fx + 7, 10, fx, 50, 1, -0.15 * (1 - k), 1.05, -2);
  shortLeg(g, ka, fx + 8, 13, -1);
  if (t > 0.2) arrow2(g, fx + 13, 48, 31);
}

// ---------------------------------------------------------------- the sound word
/** Where each drawing letters its word (center, angle), in the space its picture leaves free. */
const WORD_AT: Record<ArtId, [number, number, number]> = {
  nearmiss: [27, 53, -0.06], thread: [55, 8, -0.05], steal: [25, 53, -0.07], pick: [30, 8, -0.06], block: [30, 7, -0.06],
  ankles: [57, 55, -0.05], blowby: [40, 26, -0.08], rim: [40, 54, -0.05], dunk: [40, 54, -0.05], rebound: [21, 9, -0.08],
  charge: [40, 5, -0.04], held: [21, 9, -0.08], bite: [62, 10, -0.08], space: [46, 12, -0.06],
};
/** When the word comes in (seconds into the panel); shots: when the ball lands. */
const WORD_T: Record<ArtId, number> = {
  nearmiss: 0.3, thread: 0.3, steal: 0.2, pick: 0.22, block: 0.16, ankles: 0.3, blowby: 0.22, rim: 0, dunk: 0,
  rebound: 0.16, charge: 0.22, held: 0.18, bite: 0.25, space: 0.22,
};
/** The word in big comic letters (the game's pixel font), ink outline and drop, popping in with a little overshoot. */
function letter(g: G, art: ArtId, c: ArtCtx) {
  if (!c.word) return;
  const t0 = art === 'rim' || art === 'dunk' ? c.rt : WORD_T[art];
  const u = c.still ? 1 : c.t - t0;
  if (u < 0) return;
  const size = Math.min(art === 'ankles' ? 6.2 : 7.4, 70 / c.word.length);
  g.font = `${size}px 'Press Start 2P', monospace`;
  const w = g.measureText(c.word).width;
  const [x0, y, rot] = WORD_AT[art];
  const x = cl(x0, w / 2 + 2.5, ART_W - w / 2 - 2.5);
  const pop = u < 0.06 ? 1.4 - (u / 0.06) * 0.5 : u < 0.12 ? 0.9 + ((u - 0.06) / 0.06) * 0.1 : 1;
  g.save();
  g.translate(x, y); g.rotate(rot); g.scale(pop, pop);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineJoin = 'round'; g.strokeStyle = INK; g.fillStyle = INK; g.lineWidth = size * 0.34;
  g.strokeText(c.word, 0.7, 0.8); g.fillText(c.word, 0.7, 0.8);
  g.strokeText(c.word, 0, 0);
  g.fillStyle = TONE_FILL[c.tone]; g.fillText(c.word, 0, 0);
  g.restore();
}

/** Draw a panel's picture at its clock (the context's transform maps the 80x60 units to the canvas). */
export function drawArt(g: G, art: ArtId, c: ArtCtx) {
  g.save();
  g.lineCap = 'round'; g.lineJoin = 'round';
  g.beginPath(); g.rect(0, 0, ART_W, ART_H); g.clip();
  switch (art) {
    case 'nearmiss': nearmiss(g, c, false); break;
    case 'thread': nearmiss(g, c, true); break;
    case 'steal': steal(g, c); break;
    case 'pick': pick(g, c); break;
    case 'block': block(g, c); break;
    case 'ankles': ankles(g, c); break;
    case 'blowby': blowby(g, c); break;
    case 'rim': hoop(g, c, false); break;
    case 'dunk': hoop(g, c, true); break;
    case 'rebound': rebound(g, c); break;
    case 'charge': charge(g, c); break;
    case 'held': held(g, c); break;
    case 'bite': bite(g, c); break;
    case 'space': space(g, c); break;
  }
  letter(g, art, c);
  g.restore();
}

/** Reduced motion: the one frame that tells the story (a still picture). */
export function artKey(art: ArtId, res: ArtRes, rt: number) {
  if (art === 'rim' || art === 'dunk') return res ? rt + 0.25 : 0.6;
  const K: Record<string, number> = { nearmiss: 0.6, thread: 0.6, steal: 0.3, pick: 0.35, block: 0.26, ankles: 0.6, blowby: 0.6, rebound: 0.4, charge: 0.3, held: 0.5, bite: 0.5, space: 0.5 };
  return K[art] ?? 0.5;
}

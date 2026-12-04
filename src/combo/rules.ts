// Turn Ball Slam (5v5, page /combo/): the rules. Pure functions, no drawing.
//
// Every possession of yours is a puzzle: get the dunk. The defense is set and every defender shows his trait
// (LOCK, HELP, SWAP, NAP, TALL). You build a combo one link at a time: the ball handler goes first, then any
// teammate who has not acted yet; each link changes who is open and so what the next links can do. Nothing is
// rolled until the end: a dunk (or an alley-oop) always goes in, any other finish is a shot with odds.

export type Trait = 'lock' | 'help' | 'swap' | 'nap' | 'tall';
export const TRAITS: Trait[] = ['lock', 'help', 'swap', 'nap', 'tall'];
export const TRAIT_INFO: Record<Trait, { tag: string; name: string; line: string; color: string }> = {
  lock: { tag: 'LOCK', name: 'Lockdown', line: 'Can not be driven past or screened.', color: '#ff5c7a' },
  help: { tag: 'HELP', name: 'Helper', line: 'Leaves his man to stop the first drive: his man gets free.', color: '#c77dff' },
  swap: { tag: 'SWAP', name: 'Switcher', line: 'Switches screens: the screener rolls to the rim free.', color: '#7ee0ff' },
  nap: { tag: 'NAP', name: 'Ball-watcher', line: 'Loses his man on a cut to the rim.', color: '#3ddc97' },
  tall: { tag: 'TALL', name: 'Rim protector', line: 'No dunks while he is in the paint. Drag him out (space) or screen him.', color: '#ffd166' },
};

export interface Pt { x: number; z: number }
/** Where an attacker is: on his spot, at the rim, or out in the corner. */
export type Loc = 'spot' | 'rim' | 'corner';
export const POS = ['PG', 'SG', 'SF', 'PF', 'C'];
export interface S {
  /** Each attacker's spot (half-court meters: x from the midline to the baseline at 14, z across 0..15). */
  home: Pt[];
  loc: Loc[];
  ball: number;
  /** on[d]: the attacker defender d is on (-1: beaten, screened or left behind). Defender d starts on attacker d. */
  on: number[];
  /** A helper or a rim protector dragged out to the corner by his man: no help, no rim protection. */
  dragged: boolean[];
  acted: boolean[];
  traits: Trait[];
  /** Links played so far. */
  n: number;
}
export type Act =
  | { k: 'drive'; who: number } | { k: 'pass'; who: number; to: number } | { k: 'cut'; who: number }
  | { k: 'screen'; who: number; to: number } | { k: 'space'; who: number }
  | { k: 'dunk'; who: number } | { k: 'oop'; who: number; to: number } | { k: 'layup'; who: number } | { k: 'shoot'; who: number };
export const FINISH = new Set(['dunk', 'oop', 'layup', 'shoot']);
export interface Opt { a: Act; ok: boolean; why?: string }

export const HOOP_L = { x: 12.425, z: 7.5 };
export const isOpen = (s: S, i: number) => !s.on.includes(i);
/** A rim protector still in the game and not dragged out keeps everyone from dunking. */
export const protectedRim = (s: S) => s.traits.some((t, d) => t === 'tall' && s.on[d] !== -1 && !s.dragged[d]);
const defsOn = (s: S, i: number) => s.on.map((m, d) => (m === i ? d : -1)).filter((d) => d >= 0);

/** Every link the next step could be, with the ones that do not work marked (and why). */
export function options(s: S): Opt[] {
  const out: Opt[] = [];
  const h = s.ball;
  const first = s.n === 0;
  // The ball handler.
  if (s.loc[h] !== 'rim' && !s.acted[h]) {
    const lock = defsOn(s, h).some((d) => s.traits[d] === 'lock');
    out.push({ a: { k: 'drive', who: h }, ok: !lock, why: lock ? 'LOCK' : undefined });
  }
  for (let j = 0; j < 5; j++) {
    if (j === h) continue;
    if (!isOpen(s, j)) { out.push({ a: { k: 'pass', who: h, to: j }, ok: false, why: 'COVERED' }); continue; }
    if (s.loc[j] === 'rim' && !protectedRim(s)) out.push({ a: { k: 'oop', who: h, to: j }, ok: true });
    else out.push({ a: { k: 'pass', who: h, to: j }, ok: true });
  }
  if (s.loc[h] === 'rim') {
    if (isOpen(s, h) && !protectedRim(s)) out.push({ a: { k: 'dunk', who: h }, ok: true });
    else out.push({ a: { k: 'layup', who: h }, ok: true });
  } else out.push({ a: { k: 'shoot', who: h }, ok: true });
  // The others (after the first link; a screen for the ball handler is allowed first: he calls for it).
  for (let i = 0; i < 5; i++) {
    if (i === h || s.acted[i]) continue;
    for (let j = 0; j < 5; j++) {
      if (j === i || s.loc[j] === 'rim') continue;
      if (first && j !== h) continue;
      const ds = defsOn(s, j);
      if (!ds.length) continue;
      const lock = ds.some((d) => s.traits[d] === 'lock');
      out.push({ a: { k: 'screen', who: i, to: j }, ok: !lock, why: lock ? 'LOCK' : undefined });
    }
    if (first) continue;
    if (s.loc[i] !== 'rim') {
      const ds = defsOn(s, i);
      const stuck = ds.find((d) => s.traits[d] !== 'nap');
      out.push({ a: { k: 'cut', who: i }, ok: stuck === undefined, why: stuck !== undefined ? TRAIT_INFO[s.traits[stuck]].tag : undefined });
    }
    if (s.loc[i] === 'spot') {
      const drag = defsOn(s, i).some((d) => (s.traits[d] === 'help' || s.traits[d] === 'tall') && !s.dragged[d]);
      if (drag) out.push({ a: { k: 'space', who: i }, ok: true });
    }
  }
  return out;
}

/** The result of a finish (the points if it goes in and the chance it does). */
export interface Finish { kind: 'dunk' | 'oop' | 'layup' | 'three'; shooter: number; pts: number; make: number; links: number; andOne: boolean }
/** Combos of four links or more (the finish counts) earn an and-one. */
export const AND_ONE = 4;
export function finish(s: S, a: Act): Finish {
  const links = s.n + 1;
  if (a.k === 'dunk' || a.k === 'oop') {
    const andOne = links >= AND_ONE;
    return { kind: a.k, shooter: a.k === 'oop' ? a.to : a.who, pts: 2 + (andOne ? 1 : 0), make: 1, links, andOne };
  }
  if (a.k === 'layup') return { kind: 'layup', shooter: a.who, pts: 2, make: isOpen(s, a.who) ? 0.6 : 0.4, links, andOne: false };
  return { kind: 'three', shooter: a.who, pts: 3, make: isOpen(s, a.who) ? 0.4 : 0.22, links, andOne: false };
}

/** Play a (non-finishing) link: the new state. */
export function apply(s0: S, a: Act): S {
  const s: S = { ...s0, loc: s0.loc.slice(), on: s0.on.slice(), dragged: s0.dragged.slice(), acted: s0.acted.slice(), n: s0.n + 1 };
  if (a.k === 'drive') {
    const h = a.who;
    s.acted[h] = true;
    // Past his man...
    for (const d of defsOn(s, h)) s.on[d] = -1;
    s.loc[h] = 'rim';
    // ...and the first helper still in the play leaves his own man to meet him at the rim.
    const helper = s.traits.findIndex((t, d) => t === 'help' && s.on[d] !== -1 && !s.dragged[d]);
    if (helper >= 0) s.on[helper] = h;
  } else if (a.k === 'pass') {
    s.ball = a.to;
  } else if (a.k === 'cut') {
    s.acted[a.who] = true;
    for (const d of defsOn(s, a.who)) if (s.traits[d] === 'nap') s.on[d] = -1;
    s.loc[a.who] = 'rim';
  } else if (a.k === 'screen') {
    s.acted[a.who] = true;
    const ds = defsOn(s, a.to);
    if (ds.some((d) => s.traits[d] === 'swap')) {
      // They switch: the screener's own man is left behind and the screener rolls to the rim.
      for (const d of defsOn(s, a.who)) s.on[d] = -1;
      s.loc[a.who] = 'rim';
    } else for (const d of ds) s.on[d] = -1;
  } else if (a.k === 'space') {
    s.acted[a.who] = true;
    for (const d of defsOn(s, a.who)) if (s.traits[d] === 'help' || s.traits[d] === 'tall') s.dragged[d] = true;
    s.loc[a.who] = 'corner';
  }
  return s;
}

const key = (s: S) => `${s.ball}|${s.loc.join()}|${s.on.join()}|${s.dragged.map(Number).join('')}|${s.acted.map(Number).join('')}`;
/** The shortest combo to a dunk or an alley-oop (the links, finish included), or null. */
export function solve(s0: S, maxLinks = 6): Act[] | null {
  let frontier: { s: S; path: Act[] }[] = [{ s: s0, path: [] }];
  const seen = new Set([key(s0)]);
  for (let depth = 0; depth < maxLinks; depth++) {
    const nextF: typeof frontier = [];
    for (const { s, path } of frontier) {
      for (const o of options(s)) {
        if (!o.ok) continue;
        if (o.a.k === 'dunk' || o.a.k === 'oop') return [...path, o.a];
        if (FINISH.has(o.a.k)) continue;
        const n = apply(s, o.a);
        const k = key(n);
        if (seen.has(k)) continue;
        seen.add(k);
        nextF.push({ s: n, path: [...path, o.a] });
      }
    }
    frontier = nextF;
  }
  return null;
}

// ---------------------------------------------------------------- puzzles
/** Half-court sets (PG, SG, SF, PF, C). */
const SETS: Pt[][] = [
  [{ x: 5.4, z: 7.5 }, { x: 7.4, z: 12.4 }, { x: 7.4, z: 2.6 }, { x: 12.6, z: 3.6 }, { x: 9.4, z: 10.0 }],
  [{ x: 5.4, z: 7.5 }, { x: 12.9, z: 13.4 }, { x: 7.4, z: 2.6 }, { x: 9.4, z: 5.0 }, { x: 11.8, z: 10.2 }],
  [{ x: 6.4, z: 11.2 }, { x: 7.2, z: 3.4 }, { x: 12.9, z: 1.6 }, { x: 12.0, z: 10.6 }, { x: 9.2, z: 6.6 }],
  [{ x: 5.4, z: 7.5 }, { x: 12.9, z: 1.6 }, { x: 12.9, z: 13.4 }, { x: 9.4, z: 4.8 }, { x: 9.4, z: 10.2 }],
];
const W: Record<Trait, number> = { lock: 2, help: 1.5, swap: 1.5, nap: 1.4, tall: 1.2 };
function pickTrait(r: () => number): Trait {
  const t = r() * TRAITS.reduce((a, k) => a + W[k], 0);
  let acc = 0;
  for (const k of TRAITS) { acc += W[k]; if (t <= acc) return k; }
  return 'lock';
}
/**
 * A new puzzle whose shortest dunk takes about `links` links (finish included). Built at random and kept only if
 * the solver finds a dunk of that length (one more or one less when it can not), so every puzzle has an answer.
 */
export function makePuzzle(links: number, r: () => number = Math.random): { s: S; sol: Act[] } {
  let fallback: { s: S; sol: Act[] } | null = null;
  for (let tries = 0; tries < 600; tries++) {
    const home = SETS[Math.floor(r() * SETS.length)];
    const traits = home.map(() => pickTrait(r));
    // At most one rim protector, and the ball handler is never locked and helped at once.
    if (traits.filter((t) => t === 'tall').length > 1) continue;
    const s: S = { home, loc: home.map(() => 'spot'), ball: 0, on: [0, 1, 2, 3, 4], dragged: home.map(() => false), acted: home.map(() => false), traits, n: 0 };
    const sol = solve(s);
    if (!sol) continue;
    if (sol.length === links) return { s, sol };
    if (!fallback || Math.abs(sol.length - links) < Math.abs(fallback.sol.length - links)) fallback = { s, sol };
  }
  return fallback!;
}

/** The match: a running clock; the rival's possessions are simulated, yours are puzzles. */
export const GAME_SECONDS = 180;
export const SHOT_CLOCK = 24;
/** Points the rival scores in one possession. */
export function rivalPossession(r: () => number = Math.random): number {
  const x = r();
  return x < 0.12 ? 3 : x < 0.6 ? 2 : 0;
}

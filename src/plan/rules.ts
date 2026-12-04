// Turn Ball Plan (3v3, page /plan/): the rules. Pure functions, no drawing.
//
// The idea: you always see what the other side is about to do, and the turn plays out exactly as the preview
// shows. Only whether a shot goes in is rolled.
//   - On offense, every defender shows his intent before you move (guard his man, deny the pass, help at the rim,
//     double the ball, press the ball, close out). Each intent leaves a hole: you give an order to each of your
//     three players (move, cut, screen; the ball handler holds, shoots, passes or drives) and press GO.
//   - On defense, the other team's off-ball runs are shown (who cuts where, who screens); you give each defender
//     an intent, and their ball handler does what he planned, blind to your call.
// A possession lasts up to four turns. Exploiting an intent (a backdoor against a deny, a blow-by against a press,
// a kick-out against a double...) builds heat; full heat puts the team on fire: its next shot is one step cleaner.

/** Half-court spots, in half-court meters: x from the midline (0) to the baseline (14), z across (0..15). */
export type SpotId = 'T' | 'WU' | 'WD' | 'CU' | 'CD' | 'EU' | 'ED' | 'BU' | 'BD' | 'R';
export const HOOP_L = { x: 12.425, z: 7.5 };
export const SPOTS: Record<SpotId, { x: number; z: number; pts: 2 | 3; zone: Zone; name: string }> = {
  T: { x: 5.6, z: 7.5, pts: 3, zone: 'three', name: 'Top' },
  WU: { x: 7.3, z: 2.7, pts: 3, zone: 'three', name: 'Wing' },
  WD: { x: 7.3, z: 12.3, pts: 3, zone: 'three', name: 'Wing' },
  CU: { x: 13.1, z: 1.6, pts: 3, zone: 'three', name: 'Corner' },
  CD: { x: 13.1, z: 13.4, pts: 3, zone: 'three', name: 'Corner' },
  EU: { x: 8.9, z: 5.3, pts: 2, zone: 'mid', name: 'Elbow' },
  ED: { x: 8.9, z: 9.7, pts: 2, zone: 'mid', name: 'Elbow' },
  BU: { x: 11.8, z: 4.9, pts: 2, zone: 'mid', name: 'Block' },
  BD: { x: 11.8, z: 10.1, pts: 2, zone: 'mid', name: 'Block' },
  R: { x: 11.5, z: 7.5, pts: 2, zone: 'rim', name: 'Rim' },
};
export type Zone = 'rim' | 'mid' | 'three';
/**
 * Where a player can run (or drive) in one turn. From the elbows and blocks the rim is one step; from the
 * three-point line a drive gets to the elbow or the block first (a cut without the ball goes all the way).
 */
export const ADJ: Record<SpotId, SpotId[]> = {
  T: ['WU', 'WD', 'EU', 'ED'],
  WU: ['T', 'CU', 'EU', 'BU'],
  WD: ['T', 'CD', 'ED', 'BD'],
  CU: ['WU', 'BU'],
  CD: ['WD', 'BD'],
  EU: ['T', 'WU', 'ED', 'BU', 'R'],
  ED: ['T', 'WD', 'EU', 'BD', 'R'],
  BU: ['CU', 'WU', 'EU', 'R'],
  BD: ['CD', 'WD', 'ED', 'R'],
  R: [],
};

export type Quality = 'open' | 'contested' | 'tough';
export const QUALS: Quality[] = ['open', 'contested', 'tough'];
const MAKE: Record<Zone, Record<Quality, number>> = {
  rim: { open: 0.85, contested: 0.45, tough: 0.28 },
  mid: { open: 0.56, contested: 0.41, tough: 0.28 },
  three: { open: 0.46, contested: 0.33, tough: 0.21 },
};
export const makeChance = (z: Zone, q: Quality) => MAKE[z][q];
export const cleaner = (q: Quality): Quality => (q === 'tough' ? 'contested' : 'open');

export type OffOrder =
  | { k: 'stay' } | { k: 'move'; to: SpotId } | { k: 'screen' }
  | { k: 'hold' } | { k: 'shoot' } | { k: 'pass'; to: number } | { k: 'drive'; to: SpotId };
export type DefK = 'guard' | 'deny' | 'help' | 'double' | 'press' | 'closeout';
export const DEF_INFO: Record<DefK, { name: string; tag: string; line: string; leaves: string }> = {
  guard: { name: 'Guard', tag: 'GUARD', line: 'Stays with his man wherever he goes.', leaves: 'A screen frees the ball handler.' },
  deny: { name: 'Deny', tag: 'DENY', line: 'Jumps the passing lane: a pass to his man is stolen if his man stays.', leaves: 'If his man cuts, he is left behind: backdoor.' },
  help: { name: 'Help', tag: 'HELP', line: 'Leaves his man and waits at the rim: every finish there is contested.', leaves: 'His man is wide open.' },
  double: { name: 'Double', tag: 'DOUBLE', line: 'Leaves his man to trap the ball: a drive gets stripped, a shot is tough.', leaves: 'His man is wide open.' },
  press: { name: 'Press', tag: 'PRESS', line: 'Up in the face of the ball: a shot over him is tough.', leaves: 'A drive (or a screen) blows right by him.' },
  closeout: { name: 'Close out', tag: 'CLOSE', line: 'Running at a man who caught it open: he gets there late.', leaves: 'Shoot before he arrives, or drive past him.' },
};

export interface State {
  /** Spot of each attacker (index 0..2). Defender i guards attacker i. */
  spots: SpotId[];
  handler: number;
  /** The handler caught it open (or beat his man): his defender has to close out this turn. */
  hot: boolean;
  /** Turn of the possession, 1..TURNS. */
  turn: number;
}
export const TURNS = 4;

export interface P2 { x: number; z: number }
export interface Result {
  kind: 'shot' | 'steal' | 'strip' | 'clock' | 'continue';
  /** Where every attacker ends (R: at the rim). */
  end: SpotId[];
  /** Where every defender ends (half-court meters). */
  defEnd: P2[];
  /** Defenders who got beaten or stuck (drawn trailing). */
  beaten: boolean[];
  shooter: number;
  q: Quality;
  zone: Zone;
  pts: number;
  make: number;
  newHandler: number;
  hot: boolean;
  thief: number;
  /** The intents this turn exploited ("BACKDOOR", "BLOW-BY"...): the moments that build heat. */
  tags: string[];
  /** Who was open at the end of the turn (no one on him). */
  open: boolean[];
}

const near = (a: P2, b: P2, k: number): P2 => ({ x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k });
const P = (s: SpotId): P2 => ({ x: SPOTS[s].x, z: SPOTS[s].z });
/** A defender's spot on his man: a step toward the rim. */
export function onMan(s: SpotId): P2 {
  const p = P(s);
  if (s === 'R') return { x: p.x - 0.7, z: p.z + 0.6 };
  const dx = HOOP_L.x - p.x, dz = HOOP_L.z - p.z, l = Math.hypot(dx, dz) || 1;
  return { x: p.x + (dx / l) * 0.9, z: p.z + (dz / l) * 0.9 };
}

/** The intents each defender may take (the handler's defender must close out on a hot handler). */
export function defOptions(st: State, i: number): DefK[] {
  if (i === st.handler) return st.hot ? ['closeout'] : ['guard', 'press'];
  return ['guard', 'deny', 'help', 'double'];
}
export const defaultIntents = (st: State): DefK[] => [0, 1, 2].map((i) => (i === st.handler && st.hot ? 'closeout' : 'guard'));

/** The orders a player may get, given the teammates' current orders (no two players end on the same spot). */
export function offOptions(st: State, i: number, orders: OffOrder[]): OffOrder[] {
  const taken = new Set<SpotId>();
  orders.forEach((o, j) => { if (j !== i) taken.add(endOf(st, j, o)); });
  const free = ADJ[st.spots[i]].filter((s) => !taken.has(s));
  if (i === st.handler) {
    const out: OffOrder[] = [{ k: 'shoot' }];
    for (let j = 0; j < 3; j++) if (j !== i && orders[j]?.k !== 'screen') out.push({ k: 'pass', to: j });
    // A drive attacks the rim: to the elbow, the block or the rim, never back out to the line.
    for (const s of free) if (SPOTS[s].zone !== 'three') out.push({ k: 'drive', to: s });
    out.push({ k: 'hold' });
    return out;
  }
  const out: OffOrder[] = [{ k: 'stay' }];
  for (const s of free) out.push({ k: 'move', to: s });
  // A cut to the rim from anywhere (without the ball you go all the way).
  if (!free.includes('R') && !taken.has('R')) out.push({ k: 'move', to: 'R' });
  const ho = orders[st.handler];
  if (ho?.k === 'pass' && ho.to === i) return out;
  if (ADJ[st.spots[i]].includes(st.spots[st.handler]) && orders[st.handler]?.k !== 'drive' && !orders.some((o, j) => j !== i && o.k === 'screen')) out.push({ k: 'screen' });
  return out;
}
/** Where an order leaves its player (a screener stands next to the ball, on his old spot for the rules). */
export function endOf(st: State, i: number, o: OffOrder): SpotId {
  if (o.k === 'move' || o.k === 'drive') return o.to;
  return st.spots[i];
}
export const defaultOrders = (st: State): OffOrder[] => [0, 1, 2].map((i) => (i === st.handler ? { k: 'hold' } : { k: 'stay' }));

/** Play one turn out. Deterministic: the preview shows exactly this (the shot's make is a chance, not a roll). */
export function resolve(st: State, orders: OffOrder[], intents: DefK[]): Result {
  const h = st.handler;
  const ho = orders[h];
  const end = st.spots.map((_, i) => endOf(st, i, orders[i]));
  const screener = orders.findIndex((o, j) => j !== h && o.k === 'screen');
  const hk = intents[h];
  const screened = screener >= 0 && (hk === 'guard' || hk === 'press' || hk === 'closeout');
  const driving = ho.k === 'drive';
  const doubles = [0, 1, 2].filter((i) => i !== h && intents[i] === 'double');
  const helpers = [0, 1, 2].filter((i) => i !== h && intents[i] === 'help');
  const tags: string[] = [];
  const defEnd: P2[] = [];
  const beaten = [false, false, false];
  /** contest[j]: how hard attacker j is guarded where he ends (press counts double). */
  const contest = [0, 0, 0];
  const hp0 = P(st.spots[h]);
  for (let i = 0; i < 3; i++) {
    const k = intents[i];
    if (i === h) {
      const beat = screened || (driving && (k === 'press' || k === 'closeout'));
      if (beat) {
        beaten[i] = true;
        defEnd.push(screened ? { x: hp0.x + 0.4, z: hp0.z - 1.0 } : near(onMan(st.spots[h]), onMan(end[h]), 0.35));
      } else if (k === 'closeout') {
        // Late: he gets there as the shot goes up.
        defEnd.push(near(onMan(end[h]), HOOP_L, 0.35));
      } else {
        defEnd.push(onMan(end[h]));
        contest[h] += k === 'press' ? 2 : 1;
      }
      continue;
    }
    if (k === 'guard' && i === screener) {
      // The screener's man steps out to slow the ball (a hedge): a shot over the screen is still contested,
      // but a drive gets past both of them.
      defEnd.push(near(hp0, HOOP_L, 0.12));
      if (!driving) contest[h] += 1;
    } else if (k === 'guard') { defEnd.push(onMan(end[i])); contest[i] += 1; }
    else if (k === 'deny') {
      const lane = near(hp0, P(st.spots[i]), 0.7);
      defEnd.push(lane);
      if (end[i] === st.spots[i]) contest[i] += 1;
      else beaten[i] = true;
    } else if (k === 'help') defEnd.push({ x: HOOP_L.x - 1.3, z: HOOP_L.z + (i % 2 ? 0.7 : -0.7) });
    else defEnd.push({ x: hp0.x + 0.6, z: hp0.z + (i % 2 ? 0.9 : -0.9) });
  }
  // A double traps a handler who stays; a drive into it gets stripped.
  if (!driving) contest[h] += doubles.length;
  const base = { end, defEnd, beaten, shooter: h, q: 'open' as Quality, zone: 'three' as Zone, pts: 0, make: 0, newHandler: h, hot: false, thief: -1, tags };
  const openOf = () => [0, 1, 2].map((j) => contest[j] === 0 && !(end[j] === 'R' && helpers.length > 0));
  const shotAt = (j: number, s: SpotId, c: number): Result => {
    const zone = SPOTS[s].zone;
    const q: Quality = c <= 0 ? 'open' : c === 1 ? 'contested' : 'tough';
    return { ...base, kind: 'shot', shooter: j, q, zone, pts: SPOTS[s].pts, make: makeChance(zone, q), open: openOf() };
  };
  if (screened) tags.push('PICK');
  if (ho.k === 'shoot') {
    if (hk === 'closeout' && !screened) tags.push('CATCH & SHOOT');
    return shotAt(h, end[h], contest[h]);
  }
  if (ho.k === 'drive') {
    if (doubles.length) {
      const thief = doubles[0];
      defEnd[thief] = near(hp0, P(end[h]), 0.5);
      return { ...base, kind: 'strip', thief, open: openOf() };
    }
    if (beaten[h] && !screened) tags.push('BLOW-BY');
    if (end[h] === 'R') return shotAt(h, 'R', contest[h] + helpers.length);
    const last = st.turn >= TURNS;
    return { ...base, kind: last ? 'clock' : 'continue', hot: beaten[h], open: openOf() };
  }
  if (ho.k === 'pass') {
    const j = ho.to;
    if (intents[j] === 'deny' && end[j] === st.spots[j]) {
      defEnd[j] = near(hp0, P(end[j]), 0.6);
      return { ...base, kind: 'steal', thief: j, open: openOf() };
    }
    // The read only counts if the catch is free (a cutter who meets the help at the rim is not).
    const kj = intents[j];
    const free = contest[j] === 0 && !(end[j] === 'R' && helpers.length > 0);
    if (free) {
      if (kj === 'deny') tags.push('BACKDOOR');
      else if (kj === 'double') tags.push('KICK-OUT');
      else if (kj === 'help') tags.push('WIDE OPEN');
    }
    if (end[j] === 'R') return { ...shotAt(j, 'R', contest[j] + helpers.length), newHandler: j };
    const last = st.turn >= TURNS;
    return { ...base, kind: last ? 'clock' : 'continue', newHandler: j, hot: contest[j] === 0, open: openOf() };
  }
  return { ...base, kind: st.turn >= TURNS ? 'clock' : 'continue', open: openOf() };
}

/** The next state after a turn that goes on (a cutter left at the rim clears out to a free block). */
export function next(st: State, r: Result): State {
  const spots = r.end.slice();
  spots.forEach((s, i) => {
    if (s !== 'R') return;
    const free = (['BU', 'BD', 'EU', 'ED'] as SpotId[]).find((b) => !spots.includes(b));
    spots[i] = free ?? 'EU';
  });
  return { spots, handler: r.newHandler, hot: r.hot, turn: st.turn + 1 };
}

// ---------------------------------------------------------------- AI
/** What a turn's result is worth to the offense (points expected now, or a rough value of the position). */
export function value(st: State, r: Result, fire = false): number {
  if (r.kind === 'shot') return makeChance(r.zone, fire ? cleaner(r.q) : r.q) * r.pts;
  if (r.kind === 'steal' || r.kind === 'strip') return -0.4;
  if (r.kind === 'clock') return -0.2;
  return st.turn >= TURNS - 1 ? (r.hot ? 0.75 : 0.3) : r.hot ? 1.0 : 0.62;
}
/** Every legal set of orders for the offense. */
export function allOrders(st: State): OffOrder[][] {
  const out: OffOrder[][] = [];
  const h = st.handler, others = [0, 1, 2].filter((i) => i !== h);
  const base = defaultOrders(st);
  for (const a of offOptions(st, others[0], base)) {
    const o1 = base.slice(); o1[others[0]] = a;
    for (const b of offOptions(st, others[1], o1)) {
      const o2 = o1.slice(); o2[others[1]] = b;
      for (const c of offOptions(st, h, o2)) { const o3 = o2.slice(); o3[h] = c; out.push(o3); }
    }
  }
  return out;
}
export function allIntents(st: State): DefK[][] {
  const out: DefK[][] = [];
  for (const a of defOptions(st, 0)) for (const b of defOptions(st, 1)) for (const c of defOptions(st, 2)) out.push([a, b, c]);
  return out;
}
export function soft<T>(items: { x: T; v: number }[], temp: number, r: number): T {
  const hi = Math.max(...items.map((i) => i.v));
  const ws = items.map((i) => Math.exp((i.v - hi) / temp));
  let t = r * ws.reduce((a, b) => a + b, 0);
  for (let i = 0; i < items.length; i++) { t -= ws[i]; if (t <= 0) return items[i].x; }
  return items[items.length - 1].x;
}
/**
 * The AI defense shows its intents first, so it picks the ones that leave the offense the least (its best answer),
 * with noise: every set of intents has a hole, and the game is finding it.
 */
export function aiIntents(st: State, r: number, temp = 0.22): DefK[] {
  const os = allOrders(st);
  return soft(allIntents(st).map((d) => ({ x: d, v: -Math.max(...os.map((o) => value(st, resolve(st, o, d)))) })), temp, r);
}
/**
 * The AI offense plans blind: the orders worth most against a likely defense (mostly guarding, sometimes a
 * gamble). Its off-ball runs are shown to you; its ball handler's call is not.
 */
export function aiOrders(st: State, r: number, temp = 0.18): OffOrder[] {
  const ds = allIntents(st);
  const plain = defaultIntents(st).join();
  const w = ds.map((d) => (d.join() === plain ? 4 : 1));
  const tw = w.reduce((a, b) => a + b, 0);
  return soft(allOrders(st).map((o) => ({ x: o, v: ds.reduce((a, d, k) => a + value(st, resolve(st, o, d)) * w[k], 0) / tw })), temp, r);
}

/** Opening sets: handler first. */
export const SETS: SpotId[][] = [['T', 'WU', 'CD'], ['T', 'WD', 'BU'], ['WU', 'T', 'CD'], ['WD', 'CU', 'ED'], ['T', 'CU', 'WD']];
export const POSS = 5;
export const HEAT_MAX = 3;

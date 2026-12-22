import { approach, focusNote, matchup, rivals, type Matchup, type Focus } from './rivals.ts';

// Court metres, in the order Kai, Finn, Duke and their three markers.
// A read is a live stop in a possession. No action exposes a future formation.
export type Point = { x: number; y: number };
export const pt = (x: number, y: number) => ({x, y});
export const rim = pt(7.5, 1.575);
export const dist = (a: Point, b: Point) => Math.hypot(a.x-b.x, a.y-b.y);
export const mix = (a: Point, b: Point, t: number) => pt(a.x+(b.x-a.x)*t, a.y+(b.y-a.y)*t);
export const unit = (t: number) => Math.max(0, Math.min(1, t));
export const roster = [
  {name:'Kai', no:3, role:'Slasher', three:.56, inside:.92, lob:.96,
    skill:'Euro step', route:'Drive into help', edge:'Steps around a shot blocker', defense:'Quick hands', strip:.32},
  {name:'Finn', no:11, role:'Shooter', three:.73, inside:.79, lob:.87,
    skill:'Quick 3', route:'Catch a pass', edge:'Shoots before the closeout', defense:'Fast closeout', contest:.09},
  {name:'Duke', no:55, role:'Finisher', dunk:.98, inside:.91,
    skill:'Power dunk', route:'Screen & roll', edge:'Finishes through contact', defense:'Rim protector', block:.55},
] as const;
export const balls = 6;
export const KAI = 0, FINN = 1, DUKE = 2;
export const defenders = [3,4,5];

type Phase = 'check' | 'drive' | 'screen' | 'wing' | 'corner' | 'cut' | 'slash' | 'swing' | 'rush' | 'rebound';
export type State = {
  defense: Matchup;
  ball: number;
  phase: Phase;
  h: number;
  p: Point[];
  read: string;
};
type Setup = 'drive' | 'screen' | 'pass' | 'kick' | 'return';
type Finish = 'layup' | 'floater' | 'pullup' | 'three' | 'dunk' | 'lob' | 'dish';
export type Move = { kind: Setup; label: string; target: number; next: Phase };
export type Signature='euro'|'quick'|'power';
export type Shot = { kind: Finish; label: string; target: number; points: 2 | 3; signature?:Signature };
export type Action = Move | Shot;
export const GLASS = -1;
const shot = (kind: Finish, label: string, target=GLASS): Shot =>
  ({ kind, label, target, points:kind==='three' ? 3 : 2 });
const drive = (h: number, next: Phase): Move => ({kind:'drive', label:'Drive', target:h, next});
const kick = (target: number, next: Phase): Move => ({kind:'kick', label:'Kick out', target, next});
const lob = shot('lob','Alley-oop',DUKE), dish = shot('dish','Pass & dunk',DUKE);
const three = shot('three','Shoot 3'), layup = shot('layup','Layup'), dunk = shot('dunk','Dunk');

export function side(ball: number) { return ball % 2 ? 1 : -1; }
export function spot(ball: number, x: number, y: number) {
  return pt(rim.x + side(ball) * (x-rim.x), y);
}
type Pair = [number, number];
function frame(defense:Matchup, ball: number, phase: Phase, h: number, read: string,
    ...positions: [Pair,Pair,Pair,Pair,Pair,Pair]): State {
  return {defense, ball, phase, h, read, p:positions.map(([x,y])=>spot(ball,x,y))};
}
export function check(ball: number, defense=matchup(0)) {
  const high = ball % 3 === 0;
  const {team,focus}=defense;
  const scheme=approach(defense);
  const tight=scheme.chase>.8;
  const deep=scheme.wing>.8;
  const read=focus?focusNote[focus]:rivals[team].note;
  return frame(defense,ball,'check',KAI,read,
    [7.5,8.95],[1.9,high?5.15:6.4],[12.15,high?6.75:5.15],
    tight?[8.8,7.76]:deep?[7.95,6.32]:[8.35,6.98],
    [tight?3.23:deep?4.62:3.85,high?4.48:5.55],
    [scheme.big>.8?9.75:10.55,high?5.46:4.53]);
}
export function nearest(p: Point[], to: Point) {
  return defenders.reduce((i,j) => dist(to,p[i]) <= dist(to,p[j]) ? i : j);
}
export function room(s: State, at: Point) {
  return dist(at, s.p[nearest(s.p,at)]);
}
// The cutter must have both separation and a free landing lane to finish above the rim.
function lobOpen(s: State) {
  return room(s,s.p[DUKE]) > 2.15 && room(s,pt(rim.x+Math.sign(s.p[DUKE].x-rim.x)*.95,2.1)) > 1.42;
}
export function closing(s:State) {
  return (s.phase==='corner'||s.phase==='wing') && room(s,s.p[FINN])<2.1;
}
function attackCloseout(s:State):Move {
  return {...drive(FINN,'slash'), label:closing(s)?'Fake & go':'Drive'};
}
export function attemptsAt(a:Shot):Focus {
  return a.kind==='three'?'arc':a.target===DUKE?'duke':'lane';
}
export function actions(s: State): Action[] {
  const roll = lobOpen(s);
  switch(s.phase) {
    case 'rush': return [
      shot('three','Deep 3'), drive(KAI,'drive'), {kind:'pass',label:'Pass',target:FINN,next:'wing'},
    ];
    case 'rebound': return [shot('layup','Putback'),kick(FINN,'corner')];
    case 'check': return [
      drive(KAI,'drive'), {kind:'pass', label:'Pass', target:FINN, next:'wing'},
      {kind:'screen', label:'Screen', target:DUKE, next:'screen'},
    ];
    case 'drive': {
      const covered = room(s,spot(s.ball,6.65,2.7)) < 1.83;
      const opts: Action[] = [covered ? layup : dunk];
      if (room(s,s.p[FINN])>2.25 || !roll) opts.push(kick(FINN,'corner'));
      if (roll) opts.push(lob);
      return opts;
    }
    case 'screen': {
      const opts: Action[] = [shot('pullup','Pull-up'), kick(FINN,'corner')];
      if (roll) opts.push(lob);
      return opts;
    }
    case 'wing': {
      const opts: Action[] = [three, attackCloseout(s)];
      if (room(s,s.p[KAI])>1.91) opts.push({kind:'return',label:'Give & go',target:KAI,next:'cut'});
      return opts;
    }
    case 'corner': return [three,attackCloseout(s)];
    case 'cut': return [layup,roll?lob:dish];
    case 'slash': {
      const opts: Action[] = [shot('floater','Floater'),kick(KAI,'swing')];
      if (roll) opts.push(lob);
      return opts;
    }
    case 'swing': return [three,roll?lob:dish];
  }
}

// Signature shots are explicit choices. They take the place of the normal
// finish only when the on-court setup is there. No separate skill menu.
export function matchActions(s:State,seconds:number):Action[]{
  const options=actions(s);
  if(s.phase==='screen' && s.defense.focus!=='duke' && !options.some(a=>a.target===DUKE)){
    options.push(dish);
  }
  if(s.phase==='check' && seconds<=6)options.splice(2,1,shot('three','Deep 3'));
  const ready:Action[]=options.map(a=>{
    if('next' in a)return a;
    if(s.h===KAI && a.kind==='layup')
      return {...a,signature:'euro',label:roster[KAI].skill};
    if(s.h===FINN && a.kind==='three')
      return {...a,signature:'quick',label:roster[FINN].skill};
    if(s.phase==='screen' && a.target===DUKE)
      return {...a,signature:'power',label:roster[DUKE].skill};
    return a;
  });
  return ready.filter(a=>!('next' in a)||actionSeconds(a)<seconds);
}
export function actionSeconds(a:Action){
  if('next' in a)return a.kind==='screen'?4:a.kind==='drive'?3:2;
  if(a.signature==='quick')return 1;
  return a.kind==='lob'||a.kind==='dish'||a.signature==='euro'?3:2;
}

// Each attack provokes one reaction. Resolve it only AFTER the player's tap.
// Each team has a consistent starting tactic and a counter to repeated finishes.
export function react(s: State, move: Move, roll: number): State {
  const b=s.ball;
  const scheme=approach(s.defense);
  const frameAt=(phase:Phase,h:number,read:string,...spots:[Pair,Pair,Pair,Pair,Pair,Pair])=>
    frame(s.defense,b,phase,h,read,...spots);
  switch(move.next) {
    case 'drive': {
      const intro=s.phase==='check' && b===1 && s.defense.team===0;
      const running=s.phase==='rush';
      const wing=intro || (!running && roll<scheme.wing);
      const big=intro || roll>=1-scheme.big*(running?.48:1);
      const read=wing && big ? 'Both defenders step in.' : wing ? 'Finn’s man comes to help.' :
        big ? 'Duke’s man steps up.' : 'The lane is clear.';
      return frameAt('drive',KAI,read,
        [6.05,4.52],[1.08,2.48],[10.28,2.48],
        [7.75,6.15],wing?[5.02,3.23]:[2.62,3.46],big?[7.28,3.03]:[9.2,3.98]);
    }
    case 'screen': {
      const trap=roll<scheme.trap;
      return frameAt('screen',KAI,trap?'Two on Kai. Duke rolls.':'The big drops back.',
        [9.56,5.25],[1.18,3.15],[6.02,3.08],
        [7.43,7.08],trap?[3.28,3.48]:[4.73,4.55],trap?[10.62,3.94]:[7.24,2.12]);
    }
    case 'wing': {
      const chase=roll<scheme.chase;
      return frameAt('wing',FINN,chase?'Kai cuts behind his man.':'The defense follows Kai.',
        [5.82,5.12],[1.73,6.48],[11.68,3.14],
        chase?[8.29,6.42]:[6.28,3.17],chase?[3.08,5.93]:[4.51,5.54],[9.89,3.95]);
    }
    case 'corner': {
      const close=roll<scheme.recover || room(s,s.p[FINN])<2.25;
      const fromScreen=s.phase==='screen'||s.phase==='rebound';
      // A sprint back to the arc takes time. Late help leaves the shooter more space.
      return frameAt('corner',FINN,close?'The defender flies out.':'Finn has space in the corner.',
        fromScreen?[10.9,7.36]:[6.28,7.62],[1.08,2.95],fromScreen?[7.96,2.58]:[11.38,2.65],
        fromScreen?[8.8,6.15]:[7.89,5.82],close?[2.88,3.45]:[4.22,4.35],fromScreen?[9.54,3.53]:[9.72,3.65]);
    }
    case 'cut': {
      const commit=roll<scheme.big;
      return frameAt('cut',KAI,commit?'Duke slips behind the help.':'The big stays with Duke.',
        [5.85,3.02],[1.28,4.35],[10.1,2.03],
        [6.66,5.42],[3.16,4.98],commit?[7.33,3.36]:[8.89,3.56]);
    }
    case 'slash': {
      const beat=closing(s);
      // A flying closeout is vulnerable to a fake. Driving at a set defense
      // gives the help time to arrive.
      const big=s.defense.focus!=='duke' && roll<(beat?scheme.big:Math.min(1,scheme.big+.38));
      const wing=s.phase==='wing';
      return frameAt('slash',FINN,big?'Their big leaves Duke.':beat?'Finn beats the closeout.':'Kai drifts to the arc.',
        wing?[7.88,8.56]:[9.34,8.34],[4.92,3.67],[10.1,2.44],
        big?[7.66,6.48]:[6.32,4.68],beat?[2.76,5.45]:[3.56,4.72],big?[6.35,2.52]:[8.94,3.97]);
    }
    case 'swing': {
      const close=roll<scheme.recover;
      return frameAt('swing',KAI,close?'Kai draws a closeout.':'Duke seals his man.',
        [8.83,8.64],[1.52,3.53],[9.82,2.67],
        close?[7.73,7.12]:[6.72,6.27],[3.35,4.32],close?[7.9,5.16]:[11.42,3.45]);
    }
    default: throw new Error('Cannot return to check during a play');
  }
}


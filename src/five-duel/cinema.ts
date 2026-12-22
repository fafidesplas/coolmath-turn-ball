import type {Move,Shot} from './plays.ts';
import type {Response} from './match.ts';

// Real-time length, minimum simulation speed, strength of the light, fraction
// of the court occupied by the artwork. Short cuts leave time for the catch.
export const tempo={
  plain:    {ms:600, speed:1,   light:0,   width:.33},
  release:  {ms:800, speed:.25, light:.8,  width:.405},
  suspense: {ms:660, speed:.14, light:0,   width:0},
  touch:    {ms:560, speed:.64, light:.50, width:.307},
  move:     {ms:730, speed:.46, light:.74, width:.35},
  finish:   {ms:840, speed:.39, light:.83, width:.386},
  feature:  {ms:1040,speed:.32, light:1,   width:.423},
  turnover: {ms:1140,speed:.17, light:1,   width:.423},
} as const;
export type Tempo=keyof typeof tempo;
export const strips={
  block:  ['defense',0,50,'turnover'],
  steal:  ['defense',1,52,'turnover'],
  drive:  ['drive',0,43,'move'],
  stop:   ['drive',1,50,'move'],
  pass:   ['pass',0,49,'touch'],
  rebound:['pass',1,50,'touch'],
  screen: ['screen',0,50,'move'],
  sprint: ['screen',1,42,'move'],
  contest:['contest',0,50,'release'],
  miss:   ['hoop',1,42,'plain'],
  dunk:   ['finish',0,50,'feature'],
  shot:   ['finish',1,50,'touch'],
} as const;
export type PanelKind=keyof typeof strips;

export function movePanel(kind:Move['kind'],edge:number):PanelKind{
  if(kind==='drive')return edge>0?'drive':'stop';
  if(kind==='screen')return 'screen';
  return 'pass';
}
// A tight catch or a forced reset is a failed attempt to gain space,
// even when the offense kept possession. A steal is handled at contact.
export function highlightMove(kind:Move['kind'],matched:boolean,edge:number){
  return matched || edge<0 || kind==='look';
}

// A closeout tells the same story on a make and a miss. Only a swat
// replaces the release cut. A free miss can get a silent rim illustration.
export function shotCut(a:Shot,response:Response,away:boolean){
  if(response.result.blocked)return 'block';
  if(a.kind==='lob'&&!response.result.points)return 'lostLob';
  if(a.kind==='lob'||a.kind==='dunk')return away?'dunk':'portrait';
  if(response.matched)return 'contest';
  if(a.signature==='quick')return away?'shot':'portrait';
  return response.result.points?undefined:'miss';
}

export function buzzerThree(a:Shot,response:Response,lastShot:boolean){
  return lastShot && a.points===3 && !response.result.blocked;
}

function smooth(t:number){
  const u=Math.max(0,Math.min(1,t));
  return u*u*(3-2*u);
}
// The artwork and lighting advance in wall time, the whole simulation in
// scaled time. Integrate with the midpoint so low frame rates stay close.
export function sample(cue:Tempo,age:number,frame:number){
  const profile=tempo[cue];
  const t=Math.min(1,age*1000/profile.ms);
  const energy=(x:number)=>smooth(x/.115)*smooth((1-x)/.21);
  const mid=t-frame*500/profile.ms;
  return {progress:t,light:profile.light*energy(t),dt:frame*(1-(1-profile.speed)*energy(mid))};
}

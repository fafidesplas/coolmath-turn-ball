import {DUKE,FINN} from './team.ts';
import {mix,pt,rim,spot,type State,type Shot} from './plays.ts';
export type FinishResult={points:number;blocked:boolean;reason:string;who:number};
export function takeoff(s:State,a:Shot){
  if(a.kind==='lob'||a.kind==='dunk')return pt(rim.x+Math.sign(s.p[a.kind==='lob'?DUKE:s.h].x-rim.x)*1.24,2.52);
  if(a.signature==='side')return pt(s.p[s.h].x+(s.ball%2?-.23:.23),s.p[s.h].y+1.23);
  if(a.signature==='euro')return spot(s.ball,7.98,2.52);
  if(a.kind==='layup'||a.kind==='floater')return mix(s.p[s.h],rim,a.kind==='layup'?.5:.27);
  return s.p[s.h];
}
export function stance(s:State,i:number){
  const onBall=i===s.h+5,at=onBall?s.p[s.h]:s.p[i-5];
  return {at,move:onBall?'reach':i===DUKE+5&&s.phase==='drive'&&s.scheme==='help'?'block':
    i===FINN+5&&s.scheme==='chase'?'close':'guard'};
}

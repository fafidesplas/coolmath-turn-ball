import {DUKE,FINN,JAX,RUDY,defenders,roster,players,record,scoring,syncBonus,type Area} from './team.ts';
import {drop,seal,actor,dist,mix,pt,rim,spot,type State,type Shot} from './plays.ts';
export type FinishResult={points:number;blocked:boolean;reason:string;who:number};
export function takeoff(s:State,a:Shot){
  if(a.kind==='lob'||a.kind==='dunk')return pt(rim.x+Math.sign(s.p[a.kind==='lob'?DUKE:s.h].x-rim.x)*1.24,2.52);
  if(a.signature==='side')return pt(s.p[s.h].x+(s.ball%2?-.23:.23),s.p[s.h].y+1.23);
  if(a.signature==='euro')return spot(s.ball,7.98,2.52);
  if(a.kind==='layup'||a.kind==='floater')return mix(s.p[s.h],rim,a.kind==='layup'?.5:.27);
  return s.p[s.h];
}
export function read(s:State,a:Shot){
  const take=takeoff(s,a);
  const defender=defenders.reduce((i,j)=>dist(s.p[i],take)<dist(s.p[j],take)?i:j);
  const pressure=a.hint==='Open'||a.hint==='Long range'||a.hint==='Sealed'?'Open':'Contested';
  return {pressure,defender};
}
export function accuracy(s:State,a:Shot,assist:number){
  const who=actor(s,a);
  return shotChance(record.team[who],s,a,syncBonus(assist,who),assist);
}
// Scouting uses the same shot model without swapping anyone into the active five.
export function shotChance(id:number,s:State,a:Shot,assistBonus=0,assist=-1,preview?:Area){
  const p=players[id],free=read(s,a).pressure==='Open';
  if(a.kind==='lob'&&seal(s))return 1;
  if(a.kind==='lob'&&drop(s))return .39+scoring(id,preview)+assistBonus;
  if(a.kind==='pullup'&&drop(s))return Math.min(.95,.55+p.inside*.28+scoring(id,preview)+(a.signature==='pull'?.085:0));
  const base=a.signature==='side'?p.three*.91:a.signature==='pull'?p.inside*.92:a.signature==='float'?p.inside*.83:
    a.kind==='three'?(actor(s,a)===FINN?p.three*(free?1:.64):p.three*.91):
    a.kind==='pullup'?p.inside*.66:a.kind==='lob'?p.inside*(s.phase==='cut'?.86:.95):
    a.kind==='dunk'?p.inside+(assist===JAX?.05:0):
    a.hint==='Crowded'?.38:a.signature==='putback'?p.inside*.87:p.inside*(free?1:.75);
  return Math.min(.985,base+scoring(id,preview)+assistBonus);
}
export function resolve(s:State,a:Shot,roll:number,assist=-1):FinishResult {
  const who=actor(s,a),make=roll<accuracy(s,a,assist),player=roster[who].name;
  const contested=read(s,a).pressure!=='Open';
  const blocked=!make&&contested&&a.kind==='layup'&&roll>.86;
  const reason=make?a.signature==='power'?'Duke finished the lob.':a.signature==='quick'?player+' beat the closeout.':
    a.signature==='pull'||a.kind==='pullup'?player+' pulled up behind the screen.':a.signature==='side'?player+' sidestepped the closeout.':a.signature==='euro'?'Kai sidestepped the help.':who===RUDY?player+' finished inside.':player+' found the net.':
    blocked?'The big blocked the shot.':a.kind==='lob'?'The lob sailed too high.':
    contested?'The defender forced a miss.':'It bounced off the rim.';
  return {who,points:make?a.points:0,blocked,reason};
}
export function stance(s:State,i:number){
  const onBall=i===s.h+5,at=onBall?s.p[s.h]:s.p[i-5];
  return {at,move:onBall?'reach':i===DUKE+5&&s.phase==='drive'&&s.scheme==='help'?'block':
    i===FINN+5&&s.scheme==='chase'?'close':'guard'};
}

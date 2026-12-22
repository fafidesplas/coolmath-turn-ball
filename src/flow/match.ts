import { roster, check, dist, DUKE, FINN, KAI, mix, react, rim, spot,
  type Move, type Shot, type State } from './plays.ts';
import { read, takeoff, type FinishResult } from './reads.ts';
import type { Matchup } from './rivals.ts';

// Slots 0–2 are the attacking team. White attacks right and the visitors attack left.
export type Side=0|1;
export type Recovery='basket'|'board'|'block'|'steal'|'dead';
export type Change={cause:Recovery; owner:number};
export type Break='push'|'outlet'|'set';
export type Line={points:number;assists:number;stops:number;boards:number;specials:number};
export const otherSide=(side:Side):Side=>side===0?1:0;
export const halfSeconds=60,extraSeconds=20;
export type Score={
  round:number; side:Side; starter:Side; points:[number,number]; blocks:number; steals:number; rebounds:number;
  half:number; left:number; lines:Line[];
};
export const tipoff=(starter:Side=0):Score=>({
  round:1,side:starter,starter,points:[0,0],blocks:0,steals:0,rebounds:0,half:1,left:halfSeconds,
  lines:roster.map(()=>({points:0,assists:0,stops:0,boards:0,specials:0})),
});
export const liveBall=(c:Recovery)=>c==='board'||c==='block'||c==='steal';
export const period=(half:number)=>half>2?'OT '+(half-2):half===1?'1st':'2nd';
export const clock=(left:number)=>Math.floor(left/60)+':'+String(left%60).padStart(2,'0');
export const final=(score:Score)=>score.left===0 && score.half>=2 && score.points[0]!==score.points[1];
export function newPeriod(score:Score){
  score.half++;
  score.left=score.half===2?halfSeconds:extraSeconds;
  score.starter=otherSide(score.starter);
  score.side=score.starter;
  score.round++;
}
export function advance(score:Score) {
  score.side=otherSide(score.side);
  if(score.side===score.starter)score.round++;
}
export function credit(score:Score,shot:Shot,result:FinishResult,assist:number,guard:number){
  score.points[score.side]+=result.points;
  if(score.side===1){
    if(result.blocked){score.blocks++;score.lines[guard].stops++;}
  }else if(result.points){
    const player=score.lines[result.who];
    player.points+=result.points;
    if(shot.signature)player.specials++;
    if(assist>=0 && assist!==result.who)score.lines[assist].assists++;
  }
}
export function breakState(round:number,defense:Matchup,way:Break,headStart:boolean):State {
  const s=check(round,defense), xy=(x:number,y:number)=>spot(round,x,y);
  if(way==='set')return s;
  if(way==='outlet'){
    return {...s, phase:'wing', h:FINN,read:headStart?'Finn beats his man downcourt.':'The wing defender catches up.',
      p:[xy(6.6,6.12),xy(1.56,5.94),xy(11.89,5.28),
        xy(8.42,7.23),headStart?xy(4.22,4.87):xy(3.08,5.6),xy(9.78,4.2)]};
  }
  return {...s,phase:'rush',read:headStart?'Lane open. The shot is a long one.':'Finn is covered. Space down the middle.',
    p:[xy(7.5,9.12),xy(1.72,5.6),xy(12.23,5.96),
      xy(9.49,7.43),headStart?xy(3.76,4.68):xy(3.14,5.04),xy(8.49,3.8)]};
}
export function secondChance(prev:State):State {
  const xy=(x:number,y:number)=>spot(prev.ball,x,y);
  return {...prev,h:DUKE,phase:'rebound',read:'Duke grabs the offensive board.',
    p:[xy(10.03,7.56),xy(1.26,3.7),xy(6.35,2.89),xy(8.64,6.07),xy(3.84,4.83),xy(8.03,2.46)]};
}

// A swat can be recovered by either team. Only one offensive rebound per
// trip, so a sequence of putbacks can't turn into a never-ending possession.
export function recovery(s:State,shot:Shot,result:FinishResult,second:boolean,roll:number):Change|'again' {
  if(result.points)return {cause:'basket',owner:DUKE};
  if(shot.kind==='dish'||shot.kind==='lob')return result.blocked?{cause:'steal',owner:read(s,shot).defender-3}:{cause:'dead',owner:KAI};
  const inside=dist(s.p[DUKE],rim)<3.7;
  const chance=result.blocked?.14:inside?.29:.16;
  if(!second && roll<chance)return 'again';
  if(result.blocked)return {cause:'block',owner:KAI};
  return {cause:'board',owner:shot.points===3 && roll>.67?FINN:DUKE};
}

export type Intent='shot'|'drive'|'pass';
export type Counter='block'|'contain'|'steal';
export type Threat={intent:Intent; tell:Intent; hint:string; receiver:number};
export type CounterPick={value:Counter;label:string;protect:string;target:number;who:number;why:string};
export function opening(team:number,round:number,fast:boolean,roll:number) {
  // Hawks run to their shooter, Towers attack through a cut, Surge drive.
  const wing=roll<(team===1?.84:team===2?.55:.31);
  const s=check(round,{team,focus:null});
  const way:Break=fast?(wing?'outlet':'push'):'set';
  return {s,way,pass:!fast && wing};
}
export const wingPass:Move={kind:'pass',label:'Pass',target:FINN,next:'wing'};
export function wingSetup(s:State) {
  const end=react(s,wingPass,.99);
  // Keep the cutter clear of the white guard when the camera freezes.
  end.p[3]=spot(s.ball,7.77,3.54);
  return end;
}
const other=(s:State)=>s.h===FINN?KAI:FINN;
export function threat(s:State,team:number,r:number,fake:number,trailing=false):Threat {
  const board=s.phase==='rebound';
  // A last possession down three requires a jumper or a kick to the arc.
  const shotRate=trailing?(board?0:s.h===FINN?1:.63):board?.69:[.26,.59,.22][team];
  const passRate=board||trailing?1:[.5,.84,.83][team];
  const intent:Intent=r<shotRate?'shot':r<passRate?'pass':'drive';
  // The intent and any feint are chosen before the UI exists. A defender
  // can read the animation, but a feint is possible after the opening round.
  const feint=s.ball>1 && !board && fake<.22;
  const tell:Intent=feint?(intent==='shot'?'drive':intent==='drive'?'pass':'shot'):intent;
  const receiver=other(s);
  const hint=tell==='shot'?(board?'Their big gathers underneath.':'He squares up to shoot.'):
    tell==='drive'?'Low dribble. He leans inside.':receiver===FINN?'He looks toward the wing.':'He spots the cutter.';
  return {intent,tell,receiver,hint};
}

export function counters(s:State,t:Threat):CounterPick[] {
  const block:CounterPick={value:'block',label:'Block',protect:'Shot',target:-1,
    who:s.phase==='rebound'?DUKE:s.h,why:s.h===DUKE?'Duke protects the rim.':s.h===FINN?'Finn closes out fast on shooters.':'Jump with the shooter. A fake beats you.'};
  const contain:CounterPick={value:'contain',label:'Contain',protect:'Drive',target:s.h,
    who:s.h,why:s.h===KAI?'Kai can strip the ball on the drive.':'Stay low and take away the drive.'};
  const intercept:CounterPick={value:'steal',label:'Steal',protect:'Pass',target:t.receiver,
    who:t.receiver,why:t.receiver===KAI?'Kai’s quick hands can pick off this pass.':'Step into the passing lane. Risk a cut.'};
  return s.phase==='rebound'?[block,intercept]:[block,contain,intercept];
}
export function reveal(t:Threat,choice:Counter){
  if(t.tell!==t.intent){
    const fake=t.tell==='shot'?'Pump fake':t.tell==='drive'?'Jab step':'Pass fake';
    return fake+(t.intent==='shot'?' into a shot.':t.intent==='pass'?' into a pass.':' into a drive.');
  }
  if(choice==='block')return t.intent==='shot'?'Challenge the shot.':'You jumped too soon.';
  if(choice==='steal')return t.intent==='pass'?'Jump the passing lane.':'He keeps the ball.';
  return t.intent==='drive'?'Cut off the drive.':t.intent==='pass'?'He sees the open man.':'He pulls up as you drop.';
}
export type Response={
  play?:Move; end:State; shot:Shot; defender:number; result:FinishResult;
  steal:boolean; matched:boolean; gather:boolean;
};
const opposingShot=(kind:Shot['kind'],label:string):Shot=>({kind,label,target:-1,points:kind==='three'?3:2});
export function counterplay(s:State,t:Threat,c:Counter,r:number):Response {
  const {intent,receiver}=t;
  const matched=(intent==='shot'&&c==='block')||(intent==='drive'&&c==='contain')||(intent==='pass'&&c==='steal');
  let end=s,play:Move|undefined;
  const board=s.phase==='rebound';
  let shot=board?opposingShot('layup','Putback'):opposingShot('three','Triple');
  if(intent==='pass'){
    play=receiver===FINN?{kind:'kick',label:'Kick out',target:FINN,next:'corner'}:
      {kind:'return',label:'Give & go',target:KAI,next:'cut'};
    end=react(s,play,.99);
    shot=receiver===FINN?opposingShot('three','Triple'):opposingShot('layup','Layup');
  } else if(intent==='drive'){
    play={kind:'drive',target:s.h,next:s.h===FINN?'slash':'drive',label:'Drive'};
    end=react(s,play,.5);
    shot=matched?opposingShot('floater','Floater'):opposingShot('layup','Layup');
  }
  const who=end.h;
  const defender=intent==='drive'?DUKE+3:who+3;
  const strip=s.h===KAI?roster[KAI].strip:.14;
  const intercept=receiver===KAI?.73:.51;
  const steal=matched && ((intent==='pass' && r<intercept)||(intent==='drive' && r<strip));
  const blocked=matched && ((intent==='shot' && r<(board?roster[DUKE].block:.27))||
    (intent==='drive' && r>=strip && r<strip+.13));
  const defended=intent==='pass'?.22:shot.points===3?.4-(s.h===FINN?roster[FINN].contest:0):.39;
  const make=matched?r>1-defended:r<(shot.points===3?.64:.88);
  // Move the closing defender into the shot or leave him behind on a bad read.
  if(play){
    const p=end.p.slice(),from=takeoff(end,shot);
    if(intent==='drive') {
      p[5]=spot(s.ball,matched?7.46:9.12,matched?3.2:3.98);
      if(s.h===KAI)p[4]=spot(s.ball,3.21,4.14);
    }else if(!matched){
      p[defender]=mix(from,spot(s.ball,8.2,6.7),.53);
      if(who===KAI)p[defender]=spot(s.ball,6.94,6.26);
    }
    end={...end,p};
  }
  const thief=roster[intent==='pass'?receiver:s.h].name;
  const reason=steal?thief+(intent==='pass'?' jumped the pass.':' stripped the drive.'):
    blocked?defender===DUKE+3?'Duke protected the rim.':roster[defender-3].name+' timed the block.':
    matched?(make?'Tough make over your defense.':intent==='shot' && s.h===FINN?'Finn’s closeout forced a miss.':'Your pressure forced a miss.'):
    t.tell!==t.intent?('Fake! '+(intent==='shot'?'He pulled up.':intent==='drive'?'He drove inside.':'He passed instead.')):
    !make?'They missed an open look.':intent==='shot'?'The shooter had space.':
    intent==='pass'?'The pass beat your help.':'They got past the first defender.';
  return {play,end,shot,defender,gather:t.tell==='shot' && intent==='shot',result:{points:make?shot.points:0,blocked,reason,who},steal,matched};
}

import {type State,type Shot,type Move,type Scheme,setup,move,shot,spot} from './plays.ts';
import {type FinishResult} from './reads.ts';
import {rivals,roster,KAI,FINN,DUKE,RUDY,JAX,N,record,defense,level,type Area} from './team.ts';
export type Side=0|1;
export type Break='push'|'outlet'|'set';
export type Change={cause:'board'|'block'|'basket'|'steal'|'dead';owner:number};
export const liveBall=(c:Change['cause'])=>c==='board'||c==='block'||c==='steal';
export const tipoff=(starter:Side)=>({
  side:starter,starter,points:[0,0],half:1,left:60,trip:1,attempts:[0,0],
  pairs:[] as [number,number][],lines:roster.map(()=>({points:0,assists:0,boards:0,stops:0,specials:0})),
});
export type Score=ReturnType<typeof tipoff>;
export const period=(h:number)=>h===1?'1st':h===2?'2nd':'OT '+(h-2);
export const clock=(left:number)=>Math.floor(left/60)+':'+String(left%60).padStart(2,'0');
export const final=(s:Score)=>s.left===0&&s.half>=2&&s.points[0]!==s.points[1];
export function advance(s:Score){
  s.trip++;
  if(s.left===0){
    s.half++;s.left=s.half>2?20:60;
    s.starter=s.starter===1?0:1;s.side=s.starter;
  }else s.side=s.side===1?0:1;
}
export function credit(s:Score,result:FinishResult,assist:number,special:boolean,guard:number){
  s.points[s.side]+=result.points;
  if(s.side===1){
    if(result.blocked)s.lines[guard].stops++;
  }else if(result.points){
    const who=result.who;
    s.lines[who].points+=result.points;
    if(special)s.lines[who].specials++;
    if(assist>=0&&assist!==who){
      s.lines[assist].assists++;s.pairs.push([assist,who]);
    }
  }
}
export function scheme(team:number,history:number[]):Scheme{
  const repeat=history.length>=2&&history.at(-1)===history.at(-2);
  return repeat?history.at(-1)===FINN?'chase':history.at(-1)===KAI?'help':'pack':
    rivals[team].scheme===0?'help':rivals[team].scheme===1?'chase':'pack';
}
export function breakState(ball:number,shape:Scheme,way:Break){
  return setup(way==='push'?'rush':way==='outlet'?'wing':'check',ball,shape);
}
export type Counter='stay'|'help'|'jump'|'rotate'|'box';
export type Intent='drive'|'pass'|'shot'|'cut';
export type Threat={intent:Intent;receiver:number;hint:string;urgent?:boolean};
export type Response={defender:number;matched:boolean;gather:boolean;result:FinishResult};
export type Stop={choice:Counter;label:string;target:number;hint:string;detail:string};
export type Plan={play?:Move;end:State;shot:Shot;defender:number;make:number;block:number;board:number;steal?:boolean;rotate?:boolean;reason:string};
// Intent is chosen by the opponent's playbook before any input. The first
// choice determines the next route, never a hidden "guessed right" roll.
export function threat(s:State,team:number,n:number,mustThree:boolean,short:boolean,stole=false):Threat{
  if(s.phase==='roll'||s.phase==='rebound')return {intent:'shot',receiver:DUKE,hint:s.phase==='roll'?
    'Duke helped. Their big is free. Rotate or secure the rebound.':'Second chance. Contest or seal the glass.'};
  if(short)return {intent:'shot',receiver:FINN,urgent:true,hint:'No time for a pass. Close out or send Duke to double.'};
  const book:Intent[][]=[['drive','pass','shot','drive'],['shot','pass','drive','shot'],['pass','drive','drive','shot']];
  const intent:Intent=s.h===FINN?'shot':mustThree?'pass':book[rivals[team].book][n%4];
  // Punish camping in the passing lane. After an interception, the next
  // wing play becomes a visible back cut instead of another free steal.
  if(stole&&intent==='pass'&&!mustThree)return {intent:'cut',receiver:FINN,hint:'They remember the steal. Their wing cuts behind you.'};
  return {intent,receiver:FINN,hint:intent==='drive'?'He drives inside. Helping leaves their center free.':
    intent==='pass'?'He looks to the wing. Cut off the passing lane.':'He sets his feet for three. Get a hand up.'};
}
export function counters(s:State,t:Threat):Stop[]{
  const big=roster[RUDY].name;
  if(t.urgent)return [
    {choice:'stay',target:s.h+N,label:'Close out',hint:'Contest 3',detail:'Stay on the shooter for the final three.'},
    {choice:'help',target:DUKE+N,label:'Double',hint:'Trap shot',detail:'Duke steps up to challenge the release.'}
  ];
  if(s.phase==='roll'||s.phase==='rebound')return [
    {choice:'rotate',target:RUDY+N,label:s.phase==='roll'?'Chase-down':'Contest',hint:s.phase==='roll'?'Risk board':'Block',detail:big+' jumps to deny the shot.'+(s.phase==='roll'?' They can still rebound.':'')},
    {choice:'box',target:DUKE+N,label:'Box out',hint:'No rebound',detail:'Duke secures a miss but gives up a closer shot.'},
  ];
  return [
    {choice:'stay',target:s.h+N,label:t.intent==='shot'?'Close out':t.intent==='cut'?'Switch':'Mark up',hint:t.intent==='drive'?'1 on 1':t.intent==='cut'?'Cover cut':'Stay tight',
      detail:t.intent==='cut'?'Kai picks up the cutter and takes away the layup.':t.intent==='shot'?'Contest the three while everyone stays marked.':'Keep all five assignments. Their guard can attack one on one.'},
    {choice:'help',target:DUKE+N,label:'Send help',hint:'Big free',detail:'Duke stops the ball. Their center rolls free for a pass.'},
    {choice:'jump',target:(s.h===FINN?JAX:FINN)+N,label:'Jump pass',hint:t.intent==='pass'?'Steal':t.intent==='cut'?'Open cut':'Leave man',
      detail:t.intent==='cut'?'Jumping the pass leaves the back door open.':t.intent==='pass'?'Cut off the pass for a steal and a fast break.':'Gamble on the pass. The ball handler gets a clear shot.'}
  ];
}
// Situation-specific rates also used by the lineup comparison.
export const perimeterStop=(id:number,preview?:Area)=>.38+defense(id,preview)*.5;
export const driveStop=(id:number,preview?:Area)=>.5+(defense(id,preview)-.61)*.5;
export const chaseBlock=(id:number,preview?:Area)=>defense(id,preview)*.65;
export const extraBoard=(id:number,preview?:Area)=>defense(id,preview)*.32+(level(id)>=2?.12:0);
export function defend(s:State,t:Threat,c:Counter):Plan {
  const jumper=shot('three','Three','Outside',''),lay=shot('layup','Layup','Inside','');
  const start=(a:Shot,i:number,make:number,block:number,board:number,reason:string):Plan=>
    ({end:s,shot:a,defender:i+N,make,block,board,reason});
  if(t.urgent&&c==='help')return start(jumper,DUKE,.48,.29,0,'Duke challenges from the side.');
  if(c==='rotate'||c==='box'){
    const roll=s.phase==='roll',reach=defense(record.team[RUDY]);
    if(c==='box')return start(lay,DUKE,.64,0,0,'Duke boxes out. No second chance.');
    return start(lay,RUDY,.63-reach*.34,roll?chaseBlock(record.team[RUDY]):reach*.5,roll?.52:0,roster[RUDY].name+' comes across for the block.');
  }
  if(c==='jump'&&t.intent==='pass')return {...start(jumper,FINN,0,0,0,'The pass is yours!'),steal:true};
  if(c==='help') {
    // The screener's defender steps off his mark. A real pass to the roll
    // produces a new pause at a different spot with different assignments.
    const end=setup('roll',s.ball,s.scheme);
    end.p[DUKE+N]=spot(s.ball,6.45,3.62);
    return {...start(lay,DUKE,.82,0,.26,'Duke helps. They pass to the big.'),
      play:move('dish',DUKE,'roll','Roll','',''),end,rotate:true};
  }
  const stay=c==='stay';
  if(t.intent==='cut'){
    const end=setup('corner',s.ball,'chase');
    end.p[FINN]=spot(s.ball,5.61,2.77);
    end.p[KAI+N]=spot(s.ball,stay?7.04:7.41,stay?3.9:8.42);
    end.p[FINN+N]=spot(s.ball,2.67,5.72);
    return {...start(lay,KAI,stay?.46:.94,stay?.19:0,.14,stay?'Kai switches onto the cutter.':'Their cutter is free under the hoop.'),
      play:move('pass',FINN,'corner','Back cut','',''),end};
  }
  if(t.intent==='shot'){
    const id=record.team[s.h];
    return start(jumper,s.h,stay?1-perimeterStop(id):.76,stay?defense(id)*.33:0,stay?.12:.28,stay?'A hand up on the three.':'He shoots as you leave.');
  }
  if(t.intent==='pass'){
    return {...start(jumper,FINN,.54,.08,.15,'They swing it out for a contested three.'),
      play:move('pass',FINN,'wing','Pass','',''),end:setup('wing',s.ball,'chase')};
  }
  const end=setup('drive',s.ball,stay?'pack':'chase');
  if(!stay)end.p[FINN+N]=spot(s.ball,3.98,7.5);
  return {...start(stay?shot('floater','Floater','Tough',''):lay,DUKE,stay?1-driveStop(record.team[DUKE]):.89,stay?.22:0,stay?.13:.28,
    stay?'Kai stays in front. Duke contests the floater.':'The drive beats the gamble.'),
    play:move('drive',s.h,'drive','Drive','',''),end};
}
export function contest(plan:Plan,roll:number):Response{
  const blocked=roll<plan.block,make=!blocked&&roll>=1-plan.make;
  const defender=plan.defender,who=plan.end.h;
  const reason=blocked?roster[defender-N].name+' blocked it!':make?plan.make>.6?'They found an open shot.':'Tough basket through contact.':
    plan.board===0?'Shot missed. You secured the glass.':'They missed under pressure.';
  return {defender,matched:plan.make<.6,gather:!plan.play&&plan.shot.kind==='three',
    result:{points:make?plan.shot.points:0,blocked,reason,who}};
}
export function recovery(result:FinishResult,shot:Shot,second:boolean,roll:number,chance:number):Change|'again'{
  if(result.points)return {cause:'basket',owner:DUKE};
  if(shot.kind==='lob')return {cause:'dead',owner:KAI};
  if(!second&&roll<chance)return 'again';
  if(result.blocked)return {cause:'block',owner:KAI};
  return {cause:'board',owner:shot.points===3&&roll>.74?JAX:RUDY};
}

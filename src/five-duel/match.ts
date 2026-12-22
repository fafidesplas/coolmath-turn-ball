import {KAI,FINN,JAX,DUKE,RUDY,N,type Skill,type Squad} from './team.ts';
import {setup,GLASS,type Action,type State,type Phase,type Shot,type Move} from './plays.ts';
import type {FinishResult} from './reads.ts';

export type Break='push'|'outlet'|'set';
export type Change={cause:'steal'|'board'|'block'|'basket'|'dead';owner:number};
export const liveBall=(cause:Change['cause'])=>cause!=='basket'&&cause!=='dead';
export type Response={defender:number;matched:boolean;result:FinishResult};
export type Lane='drive'|'wing'|'point'|'cut'|'lob'|'rim'|'shot'|'screen'|'box';
export type Defense={lane:Lane;label:string;hint:string;man:number;stat:Skill;target:number};
export type Play={lane:Lane;action:Action;man:number;stat:Skill;target:number};
export type Board={state:State;att:Squad;def:Squad;plays:Play[];guards:Defense[];left:number};

// Every read has one public menu. No history, dice, team colour or input device
// can change the legal choices on either side.
export function board(state:State,att:Squad,def:Squad,left:number):Board{
  const {h,phase,edge}=state;
  const plays:Play[]=[],guards:Defense[]=[];
  const fast=phase==='break';
  function add(action:Action,lane:Lane,man:number,stat:Skill,guard:number,counter:Skill,label:string,hint:string){
    if(!fast&&'next' in action&&seconds(action)>=left)return;
    const target=action.target===GLASS?h:action.target;
    plays.push({action,lane,man,stat,target});
    guards.push({lane,man:guard,stat:counter,label,hint,target});
  }
  const move=(kind:Move['kind'],target:number,next:Phase,label:string,hint:string,detail:string):Move=>
    ({kind,target,next,label,hint,detail});
  const shot=(kind:Shot['kind'],label:string,hint:string,signature?:Shot['signature']):Shot=>
    ({kind,points:kind==='three'?3:2,target:kind==='lob'?DUKE:GLASS,label,hint,detail:hint,signature});
  const drive=()=>add(move('drive',KAI,fast?'rush':'drive',fast?'Push':'Drive',fast?'Fast break':'Draw help',
    'Beat the guard to open the lane or draw help for a lob.'),'drive',h,'drive',KAI,'guard','Contain',fast?'Stop break':'Stop drive');
  const wing=()=>add(move('pass',FINN,fast||phase==='check'?'wing':'corner',fast?'Long pass':phase==='check'?'Pass':'Kick out',
    att[FINN].name+' · 3PT','Find the shooter on the wing before the defense recovers.'),
    'wing',h,'pass',FINN,'steal','Deny wing',att[FINN].name);
  const lob=()=>add(shot('lob','Power dunk',edge<0?'In traffic':att[DUKE].name,'power'),
    'lob',DUKE,'finish',DUKE,'block','Stop lob',att[DUKE].name);
  const three=()=>add(shot('three','Deep 3','Long range'),'shot',h,'shot',left<=3?KAI:JAX,'contest','Close out','Deep three');
  const euro=()=>add(edge<0?shot('floater','Floater','Over help','float'):shot('layup','Euro step','Finish','euro'),
    'rim',h,'finish',RUDY,'block','Rotate',att[h].name);
  switch(phase){
    case 'check':case 'rush':case 'break':
      drive();wing();
      if(fast||phase==='check'&&left>6){
        add(move('pass',JAX,fast?'check':'point',fast?'Set up':'Pass',fast?'5 on 5':att[JAX].name+' · PG',
          fast?'Slow down and bring all five into the front court.':'Let the playmaker set up a screen or a no-look pass.'),
          'point',h,'pass',JAX,'steal',fast?'Press':'Deny point',fast?'Stop set':att[JAX].name);
      }else three();
      break;
    case 'point':
      add(move('look',RUDY,'cut','No-look',att[RUDY].name,'Disguise a pass to the cutter at the rim.'),
        'cut',JAX,'pass',RUDY,'steal','Deny cut',att[RUDY].name);
      add(move('screen',DUKE,'screen','Screen','Pick & roll','Turn the corner behind a screen for a jumper or lob.'),
        'screen',h,'drive',DUKE,'guard','Switch','Stop screen');
      if(left<=5)add(shot('pullup','Pull-up','Midrange','pull'),'shot',h,'shot',JAX,'contest','Close out','Jumper');
      else wing();
      break;
    case 'drive':euro();wing();if(edge>-2)lob();break;
    case 'screen':
      add(shot('pullup','Pull-up','Midrange','pull'),'shot',h,'shot',JAX,'contest','Close out','Jumper');
      lob();wing();break;
    case 'cut':case 'rebound':
      add(phase==='cut'?shot('dunk','Dunk','Finish'):shot('layup','Putback','Finish','putback'),
        'rim',RUDY,'finish',RUDY,'block','Rotate',att[RUDY].name);
      wing();if(phase==='cut')lob();break;
    case 'wing':case 'corner':
      add(edge<0&&left>1?shot('three','Side step','Find space','side'):shot('three','Quick 3','Catch & fire','quick'),
        'shot',FINN,'shot',FINN,'contest','Close out','Stop three');
      add(move('return',KAI,'backdoor','Give & go',att[KAI].name,'Return the ball to the guard cutting behind the defense.'),
        'cut',FINN,'pass',KAI,'steal','Deny cut',att[KAI].name);
      break;
    case 'backdoor':euro();lob();break;
  }
  // No rebound after a buzzer shot. With too little time for a normal
  // pass, play a quick lob or a pull-up if the lane is completely sealed.
  if(plays.length===1&&left<=2){
    if(phase==='drive'&&edge===-2){
      add({...shot('pullup','Pull-up','Over guard','pull'),target:h},'shot',h,'shot',KAI,'contest','Close out','Jumper');
    }else{
      add(shot('lob','Quick lob',att[DUKE].name,'power'),'lob',DUKE,'finish',DUKE,'block','Stop lob',att[DUKE].name);
    }
  }
  if(left>3&&guards.length<3&&!guards.some(g=>g.man===DUKE))guards.push({lane:'box',man:DUKE,stat:'dreb',label:'Box out',hint:'Rebound',target:DUKE});
  return {state,att,def,plays,guards,left};
}
export function seconds(a:Action){
  if('next' in a)return a.kind==='screen'?4:a.kind==='drive'?3:2;
  return a.signature==='quick'?1:a.kind==='lob'||a.signature==='euro'?3:2;
}
export type Result={
  matched:boolean;rating:number;resistance:number;chance:number;roll:number;outcome:string;
  move?:Move;next?:State;steal?:number;shot?:Shot;response?:Response;
  ability?:string;boardChance:number;offensiveBoard:boolean;
};
const clamp=(v:number,lo:number,hi:number)=>Math.min(hi,Math.max(lo,v));
export function reboundChance(att:Squad,def:Squad,box:boolean){
  const offense=att[RUDY].ratings.oreb*.65+att[DUKE].ratings.oreb*.35;
  const defense=def[DUKE].ratings.dreb*.65+def[RUDY].ratings.dreb*.35;
  return clamp(.255+(offense-defense)*.004-(box?.18:0),.035,.52);
}

// Resolve in attacking coordinates. A swap of controllers has no effect.
// roll and boardRoll are sampled only after both commitments are final.
export function resolve(b:Board,p:Play,g:Defense,roll:number,boardRoll:number):Result{
  if(!b.plays.includes(p)||!b.guards.includes(g))throw Error('Choice from a different possession');
  const {att,def,state:s}=b,a=p.action;
  const matched=g.lane===p.lane,fast=s.phase==='break';
  const marker=b.guards.find(d=>d.lane===p.lane)!;
  const rating=att[p.man].ratings[p.stat],resistance=def[marker.man].ratings[marker.stat];
  const edge=s.edge*.063;
  const base={matched,rating,resistance,roll,boardChance:0,offensiveBoard:false};
  const gap=(rating-75)*.005-(resistance-75)*(matched?.005:.0018);
  if('next' in a){
    const drive=a.kind==='drive',screen=a.kind==='screen',pass=!drive&&!screen;
    const breaker=drive&&matched&&rating>=85;
    const skill=breaker?.105:a.kind==='look'?.07:0;
    const chance=clamp((matched?(pass?.51:.38):(pass?.91:.79))+gap+skill+edge,.12,.97);
    // Failing to create space needn't lose the possession. A poor read can
    // become a tight catch, a forced floater, a reset or a live steal.
    const loss=fast||screen?0:clamp((1-chance)*(matched?(pass?.55:.24):.18),.006,.47);
    if(loss&&roll>1-loss)return {...base,chance,steal:marker.man,outcome:pass?'Intercepted':'Stripped'};
    const success=roll<chance;
    const nextEdge=success?(roll<chance*.27?2:1):drive&&roll>chance+.17?-2:-1;
    const scheme=pass?(success?'help':'chase'):success?'help':'pack';
    const phase=fast&&a.next==='rush'&&!success?'check':a.next;
    const next=setup(phase,s.ball,scheme,nextEdge);
    const ability=breaker&&success?'Ankle breaker':a.kind==='look'&&success?'No-look':undefined;
    const outcome=fast?(a.next==='check'?(success?'Set offense':'Pressed'):success?'Numbers ahead':'Break slowed'):
      drive?(success?(ability||'Beat the guard'):nextEdge===-2?'Lane sealed':'Forced wide'):
      screen?(success?'Free roll':'Switched'):success?(a.kind==='look'?'Cut is open':'Clean catch'):'Tight catch';
    return {...base,chance,ability,outcome,move:a,next};
  }
  const inside=p.stat==='finish',lob=a.kind==='lob',deep=a.label==='Deep 3';
  const power=lob&&matched&&rating>=90;
  const chase=inside&&matched&&marker.man===RUDY&&resistance>=85;
  const skill=power?.095:a.signature==='side'?.072:a.signature==='quick'?.04:0;
  const quality=deep?.29:lob&&b.left<=2?.44:lob?.70:a.kind==='dunk'?.74:inside?.61:a.kind==='pullup'?.55:.465;
  const feed=lob?(att[s.h].ratings.pass-75)*.003:0;
  const chance=clamp(quality+gap+feed+skill+edge-(matched?.235:0)-(chase?.055:0),.06,.965);
  const make=roll<chance;
  const blockRate=clamp((inside?.25:.095)+(resistance-75)*.003+(chase?.16:0),.04,.56);
  const blocked=!make&&matched&&roll>1-(1-chance)*blockRate;
  const boardChance=reboundChance(att,def,g.lane==='box');
  const offensiveBoard=b.left>3&&!make&&boardRoll<boardChance;
  const ability=power&&make?'Posterizer':chase&&blocked?'Chase-down':undefined;
  const outcome=ability??(blocked?'Blocked':make?(matched?'Through contact':'Bucket'):lob?'Missed lob':'Off the rim');
  const result={who:p.man,points:make?a.points:0,blocked,reason:outcome};
  return {...base,chance,shot:a,ability,outcome,boardChance,offensiveBoard,
    response:{result,defender:marker.man+N,matched}};
}

export type History={phase:Phase;attack:Lane;defense:Lane}[];
const weightPick=<T>(items:T[],weight:(v:T)=>number,roll:number)=>{
  const weights=items.map(weight);
  let r=roll*weights.reduce((a,b)=>a+b,0);
  return items.find((_,i)=>(r-=weights[i])<0)??items.at(-1)!;
};
// The policy sees only public ratings, clock, score and completed turns.
// It never receives the human choice, cursor, preview or outcome rolls.
export function commit(b:Board,hist:History,random:number,needThree=false){
  const recent=hist.filter(v=>v.phase===b.state.phase).slice(-4);
  const repeat=(lane:Lane,key:'attack'|'defense')=>recent.filter(v=>v[key]===lane).length;
  return {
    attack:weightPick(b.plays,p=>{
      const a=p.action;
      const urgency=needThree?(p.lane==='wing'||p.lane==='shot'&&a.kind==='three'?8:.6):1;
      const quality=(b.att[p.man].ratings[p.stat]/80)**2;
      const finish='next' in a?1:b.state.edge>0?2.8:1.55;
      return urgency*quality*finish/(1+repeat(p.lane,'defense')*.86);
    },random),
    defense:weightPick(b.guards,g=>{
      const p=b.plays.find(v=>v.lane===g.lane);
      if(!p)return .37;
      return (b.att[p.man].ratings[p.stat]/80)**2*(1+.94*repeat(g.lane,'attack'));
    },random)
  };
}

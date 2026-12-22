import {resolve,type Board,type Play,type Defense,type Result} from './match.ts';

const percent=(value:number)=>Math.round(value*100)+'%';

// Keep the quality of the read separate from the result of the play.
// Only called after both choices are locked. The HUD reveals the result later.
export function feedback(b:Board,p:Play,g:Defense,r:Result,defending:boolean){
  const attacker=b.att[p.man].name,defender=b.def[g.man].name;
  const read=r.matched?(defending?'You read it':'Surge read it'):
    g.lane==='box'?'Box out':r.shot?'Open look':p.lane==='drive'?'Open lane':'Space left';
  const shot=r.response?.result;
  const won=shot?shot.points>0:(r.next?.edge??0)>0;
  const outcome=()=>{
    if(r.steal!==undefined)return b.def[r.steal].name+(p.lane==='drive'?' stripped the ball':' intercepted');
    if(shot){
      if(shot.blocked)return defender+(r.ability==='Chase-down'?' chased it down':' blocked it');
      if(!won)return attacker+(p.lane==='lob'?' missed the lob':r.matched?' missed under pressure':' missed');
      if(r.ability==='Posterizer')return attacker+' dunked over '+defender;
      return attacker+(r.matched?' scored anyway':' scored')+' +'+shot.points;
    }
    if(!won)return r.outcome;
    if(r.ability==='Ankle breaker')return attacker+' beat '+defender+' · Ankle breaker';
    if(b.state.phase==='break')return r.matched?(p.lane==='point'?'Set up despite pressure':'Break got through'):r.outcome;
    if(p.lane==='drive')return attacker+' beat '+b.def[b.state.h].name;
    if(p.lane==='screen')return r.matched?'Screen worked anyway':'Free roll';
    return r.matched?attacker+' got the pass through':r.outcome;
  };
  // Compare only the chance. The resolver is pure and needs no new dice.
  const alternative=b.guards.find(other=>(other.lane===p.lane)!==r.matched);
  const chance=percent(r.chance);
  const compare=()=>{
    if(!alternative)return '';
    const other=percent(resolve(b,p,alternative,r.roll,1).chance);
    const goal=shot?'score':'create space';
    if(r.matched)return defender+' cut the chance to '+goal+' from '+other+' to '+chance+'.';
    return 'Chance to '+goal+' was '+chance+'. '+alternative.label+' would have reduced it to '+other+'.';
  };
  return {read,summary:outcome(),won,chance,compare};
}

export type OnCourtRead={
  first:number;label:string;covered:boolean;
  end:number|'hoop';result?:string;good:boolean;
};

// Only repeat the result on court if it adds something to the usual
// block, steal or basket animation. The initial read never reveals a roll.
export function onCourtRead(b:Board,p:Play,g:Defense,r:Result,defending:boolean):OnCourtRead|undefined{
  if(!r.matched&&!r.shot)return;
  const name=b.att[p.man].name;
  const first=r.matched?b.att.length+g.man:p.man;
  const label=r.matched?(defending?'Good read!':'Surge read it!'):'Wide open!';
  const shot=r.response?.result;
  if(shot){
    const made=shot.points>0;
    const result=made&&r.matched?name+' scores +'+shot.points:
      !made&&!r.matched?(p.lane==='lob'?'Missed lob!':name+' misses!'):undefined;
    return {first,label,covered:r.matched,end:'hoop',result,good:made!==defending};
  }
  const beat=(r.next?.edge??0)>0;
  const result=!beat?undefined:b.state.phase==='break'?(p.lane==='point'?'Set up!':'Break through!'):
    p.lane==='drive'?name+' got by!':p.lane==='screen'?'Screen wins!':'Pass through!';
  return {first,label,covered:true,end:r.next?.h??p.man,result,good:!defending};
}

// A contested drive must actually create space. Pushing upcourt on the
// break, a clean lane or a forced floater do not count as beating a guard.
export function beatGuard(move:Play['action'],guard:Defense,nextEdge:number){
  return move.kind==='drive'&&move.next==='drive'&&guard.lane==='drive'&&nextEdge>0;
}

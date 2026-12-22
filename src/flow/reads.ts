import { closing, dist, DUKE, FINN, GLASS, KAI, mix, nearest, pt, rim, room, roster, spot,
  type Action, type Point, type State, type Shot } from './plays.ts';

export type Pressure='Open'|'Contested'|'Smothered';
export type Read={pressure:Pressure; detail:string; defender:number};
const grade=(gap:number):Pressure=>gap>=2.38?'Open':gap>=1.64?'Contested':'Smothered';

export function takeoff(s:State, a:Shot) {
  const from=s.p[s.h];
  if(a.signature==='euro')return spot(s.ball,7.98,2.52);
  if(a.kind==='layup') return mix(from,rim,.52);
  if(a.kind==='floater')return mix(from,rim,.30);
  if(a.kind==='dish'||a.kind==='lob')return pt(rim.x+Math.sign(s.p[DUKE].x-rim.x)*1.24,2.52);
  return from;
}
export function actor(s:State,a:Action) {
  return a.target===GLASS?s.h:a.target;
}

// Rate only the space that exists at this instant. On a pass the question
// is who can challenge the catch. On a drive it's who can close the gap.
function baseRead(s:State,a:Action):Read {
  const pos=s.p;
  function assess(at:Point, clear:string, tight:string, bonus=0):Read {
    const defender=nearest(pos,at);
    const pressure=grade(dist(pos[defender],at)+bonus);
    return {pressure,detail:pressure==='Open'?clear:tight,defender};
  }
  switch(a.kind) {
    case 'drive':
      if(closing(s))return {pressure:'Open',defender:4,detail:'Fake the shot and go past his jump.'};
      if(s.h===FINN)return assess(mix(pos[FINN],rim,.44),'Space on the baseline.','Help is set inside.');
      return assess(mix(pos[KAI],spot(s.ball,5.52,7.12),.55),'Kai has a clear first step.','Kai can draw a second defender.');
    case 'screen': return assess(pos[DUKE],'Duke has room to set the pick.','Duke’s man can switch onto Kai.');
    case 'pass': case 'kick': case 'return':
      return assess(pos[a.target],a.kind==='return'?'Kai has a step on his man.':
        a.target===FINN?'Finn has room on the wing.':'Kai is free on the perimeter.',
        a.kind==='return'?'A defender is tracking the cut.':'The defender can reach the catch.');
    case 'three': case 'pullup':
      if(s.phase==='rush'||s.phase==='check')return assess(pos[s.h],'Room to shoot, but well beyond the arc.','A tough shot from deep.');
      return assess(pos[s.h],a.kind==='three'?'Space to shoot from deep.':'The big stayed near the basket.',
        'A defender can challenge the release.');
    case 'layup': case 'floater':
      if(s.phase==='rebound')return assess(pos[s.h],'Duke can go straight back up.','A defender is on Duke’s hip.');
      return assess(spot(s.ball,6.65,2.7),'Nobody is protecting the rim.','Help is waiting at the rim.');
    case 'dunk':
      return {pressure:'Open',detail:'A clean path to the rim.',defender:nearest(pos,rim)};
    case 'lob': case 'dish': {
      const catchAt=takeoff(s,a);
      // A lob beats a defender who has stepped up. A low feed still has
      // to get past the defender on Duke's hip.
      const lob=a.kind==='lob';
      const target=room(s,pos[DUKE])<room(s,catchAt)?pos[DUKE]:catchAt;
      return assess(target,lob?'Duke can jump behind the help.':'Duke has sealed his man.',
        lob?'The big can still reach the lob.':'Duke has a defender on his hip.',lob?.9:0);
    }
  }
}

export function read(s:State,a:Action):Read {
  const info=baseRead(s,a);
  if('next' in a||!a.signature)return info;
  const pressure=info.pressure==='Smothered'?'Contested':info.pressure;
  const detail=a.signature==='euro'?'Kai steps around the help to finish.':
    a.signature==='quick'?'Finn needs just one second off the catch.':
    'Duke seals his man after the screen.';
  return {...info,pressure,detail};
}

// The same read controls the label, the pose, the scoring roll and its recap.
export function shooting(s: State,a: Shot) {
  const handler=roster[s.h===FINN?FINN:KAI];
  const info=read(s,a);
  const open=a.signature==='quick'?roster[FINN].three+.04:a.signature==='power'?roster[DUKE].dunk*.93:
    a.signature==='euro'?roster[KAI].inside:s.phase==='rebound'?roster[DUKE].inside:
    a.kind==='three'?(s.phase==='rush'||s.phase==='check'?.41:handler.three):a.kind==='pullup'?.80:
    a.kind==='dunk'?1:a.kind==='lob'?handler.lob*roster[DUKE].dunk:
    a.kind==='dish'?roster[DUKE].dunk:handler.inside;
  const scale=info.pressure==='Smothered'?.46:info.pressure!=='Contested'?1:
    a.signature==='power'?.86:a.signature==='quick'?.8:a.signature==='euro'?.84:.73;
  return {...info, open, accuracy:open*scale};
}

export type FinishResult={points:number; blocked:boolean; reason:string; who:number};
export function resolve(s:State,a:Shot,roll:number):FinishResult {
  const who=actor(s,a);
  const {pressure,accuracy,open,defender}=shooting(s,a);
  const make=roll<accuracy;
  const stopped=!make && roll<open;
  const feed=a.kind==='lob'||a.kind==='dish';
  const near=dist(s.p[defender],takeoff(s,a))<1.6;
  const blocked=stopped && (feed || (near && (a.kind==='layup'||a.kind==='floater')));
  let reason:string;
  if(make) {
    if(a.signature==='euro')reason='Kai sidestepped the help.';
    else if(a.signature==='quick')reason='Finn beat the closeout.';
    else if(a.signature==='power')reason='Duke powered through on the roll.';
    else if(feed)reason=pressure==='Open'?'Duke got behind the help.':'Duke finished through contact.';
    else if(pressure!=='Open')reason=pressure==='Smothered'?'Scored through heavy pressure.':'Scored over the defender.';
    else if(s.phase==='rebound')reason='Duke won the second jump.';
    else if(a.kind==='three')reason=who===FINN?'Space for Finn’s best shot.':'Nobody closed out on Kai.';
    else if(a.kind==='pullup')reason='The big left the elbow open.';
    else reason='A clear path to the basket.';
  } else if(blocked)reason=feed?'The big cut off the pass.':'The help got there first.';
  else if(stopped)reason='A hand up forced a tough shot.';
  else if(feed)reason='The pass sailed out of reach.';
  else reason=pressure==='Open'?'Good look. It rimmed out.':'The shot was off target.';
  return {points:make?a.points:0,blocked,reason,who:feed&&!make?s.h:who};
}

export type Stance='guard'|'chase'|'reach'|'block'|'close';
export function stance(s:State,i:number):{move:Stance; at:Point} {
  const man=s.p[i-3],handler=s.p[s.h], d=s.p[i];
  const onBall=i===s.h+3;
  const shooter=s.phase==='rush'||s.phase==='corner'||s.phase==='swing'||s.phase==='wing'||s.phase==='screen';
  if(s.phase==='check')return {move:room(s,man)<1.64?'reach':'guard',at:man};
  if(shooter && i===nearest(s.p,handler) && dist(handler,d)<2.38)
    return {move:closing(s)?'close':'block',at:handler};
  if(!shooter && i===nearest(s.p,spot(s.ball,6.65,2.7)) && dist(d,spot(s.ball,6.65,2.7))<1.64)
    return {move:'block',at:handler};
  if(!onBall && dist(d,handler)<2.24 && dist(d,man)>2.38)
    return {move:'reach',at:handler};
  if(dist(man,d)>2.38 || (onBall && d.y>handler.y+1))return {move:'chase',at:man};
  return {move:'guard',at:man};
}

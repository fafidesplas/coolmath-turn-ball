import { Curve, LineCurve3, type Vector3 } from 'three';
import { A, releaseIndex, tagFrame } from '../pixel/sprites';
import { fillsBehind, keyPlayers, movement, stride, track, type Track } from './movement';
import { dist, rim, roles, type Play, type State } from './rules';
import { dunkPath, passArc, shotPath, shotStart, shotTag, vec } from './match';

type Pose = {frame:number; flip:boolean; lift?:number};
export type Runner = Track & {
  i:number;
  lead:boolean;
  pose?:(t:number)=>Pose;
};
type Plan = {
  runners:Runner[];
  duration:number;
  read:string;
  ball:(t:number)=>Vector3;
  arc?:Curve<Vector3>;
  carried?:Curve<Vector3>;
  lob?:boolean;
  rim?:boolean;
  open?:number;
  lobNext?:boolean;
};

export type Forecast = Plan & { key:Runner[] };

// Trace the ball handler's actual lane without showing the dribble animation.
class CarryPath extends Curve<Vector3> {
  private route:Track;
  constructor(route:Track){super();this.route=route;}
  getPoint(t:number){return vec(this.route.at(t),.1);}
}

function read(s:State,q:Play){
  const next=q.after;
  const name=(i:number)=>`${roles[i].name} #${roles[i].no}`;
  if(q.kind==='drive'){
    if(next.free>=0)return `Help leaves ${name(next.free)} open for the kick-out`;
    if(q.helper>=0)return `${name(q.helper)}’s defender steps in to help`;
    return `${name(q.focus)} gives you space outside`;
  }
  if(q.kind==='screen')return `${name(q.who)} screens · ${next.roll>=0?'Look for the lob':'Turn the corner'}`;
  if(q.kind==='cut')return `Lead ${name(q.who)} behind the defense`;
  if(q.kind==='hold')return `${name(q.screener!)} screens for ${name(q.focus)}`+(next.roll>=0?` · ${name(next.roll)} cuts`:'');
  if(q.kind==='fake')return `${name(s.h)} fakes · ${name(q.focus)} moves into space`;
  if(q.kind==='pass'){
    if(next.roll===s.h)return `${name(s.h)} cuts for the return lob`;
    const fills=fillsBehind(s,q);
    const cut=dist(next.p[s.h],rim)<2.78;
    return `${name(s.h)} ${cut?'cuts to the rim':'moves outside'}`+(fills!==undefined?` · ${name(fills)} fills in`:'');
  }
  if(q.kind==='lob')return `${name(s.h)} lobs to ${name(q.who)} · ${q.pts} pts`;
  return `${name(s.h)} · ${q.why} · ${q.pts} pts`;
}

// This is the successful route. The outcome is rolled only after confirmation.
export function forecast(s:State,q:Play):Forecast {
  const plan=fullPlan(s,q);
  const players=keyPlayers(s,q);
  const key=plan.runners.filter(r=>players.includes(r.i) && (r.pose || dist(r.from,r.to)>.85));
  return {...plan,key};
}

function fullPlan(s:State,q:Play):Plan {
  const h=s.h,a=s.p[h],runners:Runner[]=[],note=read(s,q);
  const closeout=(b:typeof a)=>{
    const i=q.helper,d=s.p[i];
    if(dist(d,b)>1.78 && q.kind==='shot')return;
    runners.push({...track(()=>d),i,lead:false,pose:t=>({
      frame:tagFrame(q.kind==='shot'?'Block_2':'Block_1',Math.max(0,t-.16)*.47,false,72),
      flip:d.x>b.x
    })});
  };
  if(q.kind==='shot'){
    const b=q.via??a,tag=shotTag(q);
    const arc=shotPath(shotStart(b,q),dist(b,rim));
    const step=q.via ? .22 : 0,release=step+.22;
    const moving=stride(a,b,0,step||1);
    runners.push({...track(moving),i:h,lead:true,pose:t=>({
      frame:t<step?tagFrame('Dribbble_3_Left',t,false,46):
        A.tags[tag][0]+Math.floor((releaseIndex(tag)-1)*Math.min(1,(t-step)/.22)),
      flip:b.x>rim.x
    })});
    closeout(b);
    return {runners,duration:1,read:note,arc,rim:true,ball:t=>t<step?vec(moving(t),1.25):arc.getPoint(Math.max(0,(t-release)/(1-release)))};
  }
  if(q.kind==='lob'||q.kind==='dunk'){
    const lob=q.kind==='lob',i=q.who;
    const path=dunkPath(s,q),catchAt=lob?.54:.27;
    const progress=(t:number)=>Math.max(0,(t-catchAt)/(1-catchAt));
    runners.push({...track(t=>t<catchAt?path.approach(t/catchAt):path.rise(progress(t))),i,lead:true,
      pose:t=>t<catchAt?{
        frame:tagFrame('Jump_TwoFeet_Ball',Math.max(0,t/catchAt-.45)*.55,false,56),flip:path.side>0
      }:{frame:A.tags[path.tag][0]+Math.round(progress(t)*path.index),flip:path.side<0,lift:path.lift(progress(t))}});
    closeout(rim);
    return {runners,duration:1.04,read:note,lob,rim:true,arc:lob?path.arc:new LineCurve3(vec(a,1.3),vec(rim,3.05)),
      ball:t=>t<catchAt?(lob?path.arc.getPoint(t/catchAt):vec(path.approach(t/catchAt),1.45)):
        path.receiver.clone().lerp(vec(rim,3.05),progress(t))};
  }
  const plan=movement(s,q);
  plan.tracks.forEach((route,i)=>{
    const lead=i===h||i===q.focus||i===q.screener||(i>=5 && q.helper!==-1 && i===q.helper+5);
    if(route.length<(lead?.43:.78))return;
    runners.push({...route,i,lead});
  });
  const arc=plan.flight?passArc(s,q):undefined;
  const duration=q.kind==='screen'||q.kind==='hold'?1.22:1.04;
  const open=q.after.roll>=0?q.after.roll:q.after.free;
  const carried=q.kind==='drive'||q.kind==='screen'?new CarryPath(plan.tracks[h]):undefined;
  return {runners,duration,read:note,arc,carried,open,lobNext:q.after.roll>=0,ball:t=>{
    if(arc)return arc.getPoint(Math.min(1,t/plan.flight));
    const p=plan.tracks[h].at(t),dx=p.x>rim.x?-.5:.5;
    return vec({x:p.x+dx,y:p.y},1.13-.78*Math.abs(Math.sin(t*3*Math.PI)));
  }};
}

import { clamp, dist, five, pt, rim, type Play, type Point, type State } from './rules.ts';

// Both the rehearsal and the live possession sample these same routes.
// All times are fractions of a beat, including the pause at a screen.
export type Track = { from:Point; to:Point; at:(t:number)=>Point; length:number };
const unit=(t:number)=>clamp(t,0,1);
const smooth=(t:number)=>t*t*(3-2*t);
export function stride(a:Point,b:Point,start=0,end=1,bend=0){
  const len=dist(a,b)||1;
  return (time:number)=>{
    const t=smooth(unit((time-start)/(end-start)));
    if(t===0)return a;
    if(t===1)return b;
    const k=4*bend*t*(1-t)/len;
    return pt(clamp(a.x+(b.x-a.x)*t+(a.y-b.y)*k,.75,14.25),
      clamp(a.y+(b.y-a.y)*t+(b.x-a.x)*k,1.15,10.05));
  };
}
export function track(at:(t:number)=>Point):Track{
  const from=at(0),to=at(1);
  let length=0,prev=from;
  for(let k=1;k<=12;k++){
    const p=at(k/12);
    length+=dist(prev,p);
    prev=p;
  }
  return {from,to,at,length};
}
export function movement(s:State,q:Play){
  const a=s.p,b=q.after.p,h=s.h;
  const screen=q.kind==='screen',pass=q.kind==='pass'||q.kind==='cut';
  const biggest=Math.max(...a.map((p,i)=>dist(p,b[i])));
  const toScreen=screen?clamp(dist(a[q.who],q.via!)/7,.38,1.2):0;
  const rollTime=screen?dist(q.via!,b[q.who])/7+.21:0;
  const duration=toScreen+Math.max(rollTime,clamp(.83+biggest*.058,1.02,1.49));
  const plant=toScreen/duration;
  const flight=pass?clamp(Math.max(dist(a[h],b[q.who])/14,dist(a[q.who],b[q.who])/7.3),.38,.95)/duration:0;
  const tracks:Track[]=[];
  // Plan the ball and screen first. Later runners use the freer shoulder to
  // pass a teammate instead of cutting through his body on the way there.
  const order=[h,q.who,q.screener??-1,q.focus,...a.map((_,i)=>i)].filter((i,k,z)=>i>=0 && z.indexOf(i)===k);
  for(const i of order){
    const from=a[i],to=b[i],len=dist(from,to),def=i>=5;
    if(screen && i===q.who){
      const inwards=stride(from,q.via!,0,plant);
      const roll=stride(q.via!,to,plant+.13,1,(to.x>rim.x?-1:1)*.52);
      tracks[i]=track(t=>t<plant?inwards(t):roll(t));
      continue;
    }
    const receiving=pass && i===q.who;
    const help=def && i===q.helper+5 && q.helper!==-1;
    let start=0,end=1;
    if(receiving)end=flight;
    else if(i===q.screener)end=.43;
    else if(i===q.focus && q.kind==='hold')start=.19;
    else if(i===h && screen){start=plant;end=.92;}
    else if(def)start=help?.23:Math.min(.31,(screen?plant*.54:0)+.11);
    else if(i===h || i===q.focus)start=pass?.065:0;
    else if(q.kind==='drive'||screen)end=.82;
    else start=.15;
    let best=stride(from,to,start,end);
    if(len>1.55){
      const side=to.x>rim.x?1:-1;
      const bend=Math.min(1.05,len*.19);
      const curve=i===q.focus&&q.kind==='hold' || (i===h && screen);
      let min=Infinity;
      for(const d of [0,bend*side,-bend*side]){
        const sample=stride(from,to,start,end,d);
        let price=d===0?(curve?.56:0):.08;
        for(let k=1;k<10;k++){
          const t=k/10,v=sample(t);
          for(let j=0;j<a.length;j++){
            if(i===j || (!tracks[j]&&dist(a[j],b[j])>1))continue;
            const other=tracks[j]?.at(t)??a[j];
            const gap=Math.hypot(v.x-other.x,(v.y-other.y)*.77);
            if(gap<1.17)price+=(1.17-gap)**2*(def===(j>=5)?2:1);
          }
        }
        if(price<min){best=sample;min=price;}
      }
    }
    tracks[i]=track(best);
  }
  return {tracks,duration,plant,flight};
}

// A static preview answers two questions: who creates space and who benefits?
// Keep the full set of tracks intact for an explicit rehearsal and for gameplay.
export function fillsBehind(s:State,q:Play){
  return five.find(i=>i!==s.h && i!==q.who &&
    dist(q.after.p[i],s.p[s.h])<1.6 && dist(s.p[i],q.after.p[i])>1.3);
}
export function keyPlayers(s:State,q:Play):number[]{
  // Preserve the ball handler and the origin of each numbered run. If a
  // second move would cover either shirt, show it only in the full replay.
  const key:number[]=[];
  const covers=(i:number,j:number)=>{
    const a=s.p[i],b=q.after.p[j];
    return i!==j && Math.hypot((a.x-b.x)/1.07,(a.y-b.y)/1.64)<=1;
  };
  for(const i of participants(s,q)){
    if(!q.pts && covers(s.h,i))continue;
    if(key.some(j=>covers(j,i)||covers(i,j)))continue;
    key.push(i);
  }
  return key;
}
function participants(s:State,q:Play):number[]{
  const {h}=s,{who,after,helper}=q;
  switch(q.kind){
    case 'drive': {
      const open=after.free;
      const help=helper>=0 && helper===open && dist(s.p[helper+5],after.p[helper+5])>.9;
      return [h,open>=0?open:q.focus,...(help?[helper+5]:[])];
    }
    case 'screen': return [h,who];
    case 'pass': {
      const fill=fillsBehind(s,q);
      return fill===undefined?[h]:[h,fill];
    }
    case 'cut': return [who,h];
    case 'hold': return [q.screener!,q.focus,...(after.roll>=0?[after.roll]:[])];
    case 'fake': return [q.focus];
    case 'shot': case 'lob': case 'dunk': return [who];
  }
}

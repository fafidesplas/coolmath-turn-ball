import {KAI,DUKE,JAX,N} from './team.ts';
import { dist, mix, pt, spot, unit, type State, type Point, type Move } from './plays.ts';

export const ease=(t: number)=>t*t*(3-2*t);
export const range=(t: number, a: number, b=1)=>unit((t-a)/(b-a));
type Key=[number,Point];
type Track=(t:number)=>Point;
function run(from: Point, to: Point, delay=0, stop=1, ...turns: Key[]): Track {
  const keys: Key[]=[[delay,from], ...turns, [stop,to]];
  return t=>{
    if(t<=delay)return from;
    for(let k=1;k<keys.length;k++) {
      const [end,q]=keys[k];
      if(t>end)continue;
      const [start,p]=keys[k-1];
      const u=range(t,start,end);
      // Run through the freeze, keeping some velocity on cuts and gathers.
      return mix(p,q,u*.68+ease(u)*.32);
    }
    return to;
  };
}

export function movement(s:State, a:Move, next:State) {
  const p=s.p, end=next.p;
  const xy=(x:number,y:number)=>spot(s.ball,x,y);
  const routes=p.map((q,i)=>run(q,end[i],i<N?.045:.13));
  let duration=Math.max(.96,.18+Math.max(...p.map((q,i)=>dist(q,end[i])))/8.3),release=0,catchAt=0;
  if(a.kind==='screen'){
    duration=1.84;
    const plant=xy(11.13,7.12);
    routes[DUKE]=run(p[DUKE],end[DUKE],0,1,[.28,plant],[.51,plant],[.76,xy(8.06,5.08)]);
    routes[JAX]=run(p[JAX],end[JAX],.16,1,[.42,xy(9.86,8.52)],[.7,xy(9.06,6.65)]);
    routes[DUKE+N]=run(p[DUKE+N],end[DUKE+N],.27);
    routes[JAX+N]=run(p[JAX+N],end[JAX+N],.18,1,[.49,xy(12.73,7.28)]);
  }else if(a.kind==='drive'){
    duration=Math.max(duration,1.26);
    routes[KAI]=run(p[KAI],end[KAI],.11,1,[.55,xy(5.41,7.49)]);
    routes[KAI+N]=run(p[KAI+N],end[KAI+N],.26);
    routes[DUKE]=run(p[DUKE],end[DUKE],.26);
    routes[DUKE+N]=run(p[DUKE+N],end[DUKE+N],.34);
  }else{
    duration=Math.max(duration,a.kind==='look'?1.4:1.04);
    release=(a.kind==='look'?.41:.19)/duration;
    const flight=.23+dist(p[s.h],end[next.h])*.042;
    catchAt=Math.min(.94,release+flight/duration);
    routes[s.h]=run(p[s.h],end[s.h],release+.03);
    routes[next.h]=run(p[next.h],end[next.h],0,catchAt);
    routes[s.h+N]=run(p[s.h+N],end[s.h+N],release+.1);
  }
  return {routes,duration,release,catchAt};
}

// Parabola through the launch and catch points with a prescribed apex. Screen
// projection already accounts for the different depths of shooter and hoop.
export function arc(a:Point,b:Point,clearance:number) {
  const y=Math.max(6,Math.min(a.y,b.y)-clearance);
  const lift=(Math.sqrt(Math.max(0,a.y-y))+Math.sqrt(Math.max(0,b.y-y)))**2;
  return (t:number)=>pt(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t-lift*t*(1-t));
}

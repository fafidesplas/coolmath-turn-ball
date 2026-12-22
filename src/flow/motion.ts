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
  const routes=p.map((q,i)=>run(q,end[i],i<3?.05:.14));
  let duration=1.05, release=0, catchAt=0;
  if(a.kind==='screen') {
    duration=1.92;
    // Duke plants on the guard's outside hip. Kai turns the corner before
    // Duke dives to the opposite block. The trailer has to go around both.
    const plant=xy(9.64,7.2);
    routes[2]=run(p[2],end[2],0,1,[.29,plant],[.51,plant],[.78,xy(7.5,4.86)]);
    routes[0]=run(p[0],end[0],.17,1,[.46,xy(10.03,8.94)],[.67,xy(11.02,7.14)]);
    routes[3]=run(p[3],end[3],.24,1,[.43,xy(8.33,7.5)],[.59,xy(8.28,7.46)]);
    routes[5]=run(p[5],end[5],0,1,[.22,xy(9.68,4.92)],[.38,xy(9.48,4.99)]);
    routes[4]=run(p[4],end[4],.42);
  } else if(a.kind==='drive') {
    duration=s.phase==='rush'?1.42:s.phase==='check'?1.26:1.04;
    if(s.phase==='check'||s.phase==='rush') {
      routes[0]=run(p[0],end[0],.16,1,[.53,xy(5.52,7.12)]);
      routes[3]=run(p[3],end[3],.28,1,[.7,xy(7.35,7.08)]);
      routes[4]=run(p[4],end[4],.36);
      routes[5]=run(p[5],end[5],.4);
      routes[1]=run(p[1],end[1],.11,.94);
      routes[2]=run(p[2],end[2],.2);
    } else {
      const fromCorner=s.phase==='corner';
      routes[1]=run(p[1],end[1],.12,1,[.5,fromCorner?xy(2.94,1.88):xy(2.04,4.13)]);
      routes[4]=run(p[4],end[4],.27);
      routes[5]=run(p[5],end[5],.35);
      routes[0]=fromCorner?run(p[0],end[0],0):run(p[0],end[0],0,1,[.52,xy(5.85,7.36)]);
    }
  } else {
    // The outlet is caught only when the ball arrives. The passer starts
    // cutting after release, and the marker turns a fraction later.
    duration=a.kind==='pass'?1.21:a.kind==='return'?.85:1.12;
    duration=Math.max(duration,.18+Math.max(...p.map((q,i)=>dist(q,end[i])))/7.4);
    release=.19/duration;
    const flight=.23+dist(p[s.h],end[next.h])*.044;
    catchAt=Math.min(.92,release+flight/duration);
    routes[s.h]=run(p[s.h],end[s.h],release+.03);
    routes[next.h]=run(p[next.h],end[next.h],0,catchAt);
    routes[s.h+3]=run(p[s.h+3],end[s.h+3],release+.12);
    if(next.phase==='swing'){
      // The defender has to go around the cutter, even if the ball moves faster.
      routes[4]=run(p[4],end[4],0,1,[.57,xy(4.62,5.46)]);
      if(end[5].y<4)routes[5]=run(p[5],end[5],0,1,[.57,xy(10.43,4.81)]);
    }
    if(a.kind==='pass')routes[0]=run(p[0],end[0],release,1,[.54,xy(5.45,7.32)]);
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

import {pt,rim,unit,mix,type Point} from './plays.ts';
export const W=500,H=284,length=822,up=17,half=14,middle=411,center=165,depth=13.45;
export const scale=(y:number)=>26+(y-center)*.008;
export function project(p:Point,away:boolean,height=0) {
  const y=center+(p.x-rim.x)*depth;
  return pt(middle+(away?-1:1)*(half-p.y)*scale(y),y-height*up);
}
export const hoop=(away:boolean)=>project(rim,away,3.05);
export const endScroll=(away:boolean)=>away?0:length-W;
export const screen=(p:Point,away:boolean)=>pt(p.x-endScroll(away),p.y);
export const reverse=(p:Point)=>pt(p.x,2*half-p.y);
export const facing=(from:Point,to:Point,away:boolean)=>away?to.y<=from.y:to.y>from.y;
// Preserve the handler and the attacking geometry. Apply a small lateral
// adjustment only to markers whose silhouettes would merge with a jersey.
export function spread(p:Point[]){
  const pos=p.map(q=>({...q}));
  for(let i=5;i<pos.length;i++){
    const original=pos[i];
    for(const dy of [0,.28,-.28,.6,-.6,.95,-.95,1.3,-1.3,1.66,-1.66,2,-2]){
      const q=pt(original.x,original.y+dy),b=project(q,false);
      if(q.y<1.38||q.y>13.3)continue;
      if(pos.slice(0,i).every(v=>{const a=project(v,false);return Math.abs(b.x-a.x)>27||Math.abs(b.y-a.y)>36;})){
        pos[i]=q;break;
      }
    }
  }
  return pos;
}
export function lanes(lead:boolean,far:boolean){
  const lane=(x:number,y:number)=>pt(far?x:15-x,y);
  return [lane(7.5,14.95),lane(2.15,10.94),lane(11.9,11.86),lane(13.13,18.3),lane(3.43,18.9),
    lane(7.4,9.2),lane(2.62,lead?14.36:9.26),lane(11.32,9.32),lane(10.73,15.92),lane(5.5,16.98)];
}
export function camera(t:number,away:boolean){
  return Math.round((length-W)*(.5+(away?1:-1)*Math.cos(Math.PI*unit(t))/2));
}
export function runLane(a:Point,b:Point,t:number,leaving:boolean,stop:boolean) {
  const u=unit(t);
  const k=leaving&&stop?u*u*(3-2*u):leaving?u*u*(2-u):stop?u*(1+u-u*u):u;
  return mix(a,b,k);
}

// Preserve each wing's side after a change of possession. Mirroring the
// length of the court doesn't require mirroring its width as well.
export function outletSide(from:Point[]){
  const travel=(far:boolean)=>lanes(true,far).reduce((sum,p,i)=>sum+(p.x-from[i].x)**2,0);
  return travel(true)<=travel(false)?1:2;
}
export function outlets(from:Point[],lead:boolean,far:boolean){
  return lanes(lead,far).map((lane,i)=>{
    const start=from[i];
    // The outlet guard and the corners establish width early. Trailers
    // ease out of the paint and never backtrack to find an assigned spot.
    const retain=[.16,.11,.24,.14,.25,.23,.17,.28,.18,.27][i];
    return pt(lane.x+(start.x-lane.x)*retain,Math.min(lane.y,start.y-.18));
  });
}

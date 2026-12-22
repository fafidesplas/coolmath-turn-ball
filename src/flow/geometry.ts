import { mix, pt, rim, unit, type Point } from './plays.ts';

// Players keep their playbook coordinates in metres. x runs from the far
// sideline to the near one, y is distance from the baseline being attacked.
// The ball, court art and both baskets share a single world in pixels.
export const W=304, H=268, length=692, up=17;
export const half=14, middle=length/2, center=158, depth=12.4;
export const scale=(y:number)=>22.3+(y-center)*.006;
export const project=(p:Point,away:boolean,height=0)=>{
  const y=center+(p.x-rim.x)*depth;
  return pt(middle+(away?-1:1)*(half-p.y)*scale(y),y-height*up);
};
export const hoop=(away:boolean)=>project(rim,away,3.05);
export const endScroll=(away:boolean)=>away?0:length-W;
export const screen=(p:Point,away:boolean)=>pt(p.x-endScroll(away),p.y);
export const reverse=(p:Point)=>pt(p.x,2*half-p.y);
export const facing=(from:Point,to:Point,away:boolean)=>away?to.y<=from.y:to.y>from.y;

// The sideline foreshortens depth. Give the marker a little more room
// sideways when two silhouettes would merge. The ball and gameplay reads
// remain anchored to the original positions.
export function spread(p:Point[]) {
  const pos=p.map(q=>({...q}));
  for(let i=3;i<6;i++)for(let j=0;j<i;j++){
    const a=pos[i],b=pos[j];
    const dy=Math.abs(a.x-b.x)*depth;
    const min=21*unit((37-dy)/12)/22.3;
    if(Math.abs(a.y-b.y)<min)a.y=b.y+(a.y>b.y?min:-min);
  }
  return pos;
}

// The scrum disperses into three lanes. The retreating defense leads
// the ball up the court. No screen-space coordinates enter these routes.
export function lanes(lead:boolean,far:boolean) {
  const lane=(x:number,y:number)=>pt(far?x:15-x,y);
  return [lane(7.5,14.95),lane(2.84,11.65),lane(12.05,17.42),
    lane(7.23,9.3),lane(3.35,lead?13.81:10.18),lane(11.57,12.41)];
}
export function camera(t:number,away:boolean) {
  const u=unit(t);
  return Math.round((length-W)*(.5+(away?1:-1)*Math.cos(Math.PI*u)/2));
}
export function runLane(a:Point,b:Point,t:number,leaving:boolean,stop:boolean) {
  const u=unit(t);
  // Decelerate only at an actual pause. Connect the two legs at speed.
  const k=leaving && stop?u*u*(3-2*u):leaving?u*u*(2-u):stop?u*(1+u-u*u):u;
  return mix(a,b,k);
}

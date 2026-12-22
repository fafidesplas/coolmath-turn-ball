import {DUKE,FINN,JAX} from './team.ts';
import {pt,dist,mix,react,type Point,type Action,type State} from './plays.ts';
import {project,screen,spread} from './geometry.ts';
import {arc,movement} from './motion.ts';
import {shotPose} from './finish.ts';

export type Guide=
  | {kind:'pass';to:number;lob?:boolean}
  | {kind:'floor';points:Point[];free?:number}
  | {kind:'shot';clearance:number;release?:string};

// One gesture per decision. In particular, drawing help is not a pass.
// The spark identifies the teammate who will have space on the next read.
export function attackGuide(s:State,a:Action):Guide {
  if(a.kind==='lob')return {kind:'pass',to:DUKE,lob:true};
  if(!('next' in a)){
    const {tag,short,clearance}=shotPose(a);
    return {kind:'shot',clearance:a.kind==='dunk'?9:clearance,release:short||a.kind==='dunk'?undefined:tag};
  }
  const next=react(s,a);
  if(next.h!==s.h)return {kind:'pass',to:next.h};
  const m=movement({...s,p:spread(s.p)},a,{...next,p:spread(next.p)});
  const pick=a.kind==='screen';
  const track=m.routes[pick?DUKE:s.h];
  // Mark the point where Duke sets the pick. The roll belongs to the
  // next read and shouldn't look like a second pass.
  const points=Array.from({length:15},(_,i)=>screen(project(track(i/14*(pick?.28:1)),false),false));
  const free=pick?(next.scheme==='pack'?JAX:DUKE):next.scheme==='help'?DUKE:next.scheme==='pack'?FINN:undefined;
  return {kind:'floor',points,free};
}

type G=CanvasRenderingContext2D;
const ink='#152722';
function line(g:G,color:string,width:number){
  g.lineWidth=width;g.strokeStyle=color;g.stroke();
}
function star(g:G,p:Point){
  g.beginPath();
  for(let i=0;i<8;i++){
    const r=i%2?2.45:7;
    const a=i*Math.PI/4;
    g.lineTo(p.x+Math.cos(a)*r*.85,p.y+Math.sin(a)*r);
  }
  g.closePath();line(g,ink,2.4);g.fillStyle='#ffeb37';g.fill();
  g.fillStyle='white';g.fillRect(p.x-1.6,p.y-1.6,3.2,3.2);
}
function arrow(g:G,points:Point[]){
  const start=points[0],end=points[points.length-1];
  if(dist(start,end)<11)return;
  // A continuous, white-edged green arrow painted on the floor, with the
  // end of its shaft set back from its point by the size of the arrowhead.
  const route=points.filter((p,i)=>i===0||dist(start,p)>8);
  let i=route.length-2;
  while(i>0&&dist(route[i],end)<10)i--;
  const base=route[i],angle=Math.atan2(end.y-base.y,end.x-base.x);
  const x=Math.cos(angle),y=Math.sin(angle);
  g.beginPath();
  const first=route[1],offset=mix(start,first,Math.min(.95,9/dist(start,first)));
  g.moveTo(offset.x,offset.y);
  for(let k=1;k<=i;k++)g.lineTo(route[k].x,route[k].y);
  g.lineTo(end.x-8*x,end.y-8*y);
  line(g,'#f3ffff',6);line(g,'#007262',3.65);
  g.translate(end.x,end.y);g.rotate(angle);g.beginPath();
  g.moveTo(0,0);g.lineTo(-12,-6.8);g.lineTo(-8.6,0);g.lineTo(-12,6.8);g.closePath();
  line(g,'#f3ffff',2.4);g.fillStyle='#007262';g.fill();
}
export type Preview={kind:Guide['kind'];points:Point[];spark?:Point};

// Freeze the same geometry for both label placement and painting. That keeps
// the buttons stationary when moving between two adjacent options.
export function planGuide(guide:Guide,ball:Point,players:Point[],hoop:Point,release=ball):Preview{
  const {kind}=guide;
  const free=guide.kind==='floor'?guide.free:guide.kind==='pass'?guide.to:undefined;
  const spark=free===undefined?undefined:pt(players[free].x+11,players[free].y-35);
  if(guide.kind==='floor')return {kind,points:guide.points,spark};
  if(guide.kind==='pass'){
    const p=players[guide.to],side=ball.x<p.x?-1:1;
    const hand=pt(p.x+side*7,p.y-(guide.lob?29:16));
    const dx=hand.x-ball.x,dy=hand.y-ball.y,d=dist(ball,hand);
    if(d<=8)return {kind,points:[],spark};
    // Bow near-vertical passes sideways so the tip never doubles back.
    const bow=Math.min(guide.lob?45:28,d*(guide.lob?.42:.24))/d;
    const control=pt((ball.x+hand.x)*.5+(dx<0?-1:1)*dy*bow,(ball.y+hand.y)*.5-Math.abs(dx)*bow);
    const points=Array.from({length:29},(_,i)=>{
      const t=i/28;
      return mix(mix(ball,control,t),mix(control,hand,t),t);
    });
    return {kind,points,spark};
  }
  // Start at the visible ball, preserving the apex of the jump shot.
  const clearance=guide.clearance+Math.min(ball.y,hoop.y)-Math.min(release.y,hoop.y);
  const flight=arc(ball,hoop,clearance);
  return {kind,points:Array.from({length:43},(_,i)=>flight(i/42))};
}

export function drawGuide(g:G,{kind,points,spark}:Preview){
  g.save();
  g.lineJoin='round';g.lineCap='round';
  if(kind==='floor'){
    arrow(g,points);
  }else if(points.length){
    g.beginPath();
    for(const p of points)g.lineTo(p.x,p.y);
    if(kind==='pass'){
      g.setLineDash([5,4.7]);g.lineDashOffset=-4;
      line(g,ink,3.6);line(g,'#ffec36',2.05);g.setLineDash([]);
      const end=points.at(-1)!,prev=points.at(-2)!;
      g.translate(end.x,end.y);g.rotate(Math.atan2(end.y-prev.y,end.x-prev.x));
      g.beginPath();g.moveTo(-7,-3.6);g.lineTo(-1,0);g.lineTo(-7,3.6);
      line(g,ink,4.2);line(g,'#ffec36',2.2);
    }else{
      line(g,'#122924db',2.55);line(g,'#fcffff',1.25);
    }
  }
  g.restore();
  if(spark){
    g.save();g.lineJoin='round';star(g,spark);g.restore();
  }
}

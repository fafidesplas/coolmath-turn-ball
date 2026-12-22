import {N,DUKE} from './team.ts';
import {pt,mix,dist,setup,spot,type Point} from './plays.ts';
import {takeoff} from './reads.ts';
import {movement,arc} from './motion.ts';
import {project,hoop} from './geometry.ts';
import type {Board,Defense,Lane} from './match.ts';

type Route={lane:Lane;path:Point[];run?:Point[];receiver?:Point};
type Cover={lane:Lane;from:Point;to:Point};
export type MapView={routes:Route[];selected?:Cover};
const sample=(at:(t:number)=>Point)=>Array.from({length:25},(_,i)=>at(i/24));
const floor=(p:Point)=>project(p,true);
const above=(p:Point,height:number)=>pt(p.x,p.y-height);

// Only the public board and the visible positions enter this projection.
// Coordinates are relative to the camera, including live midcourt breaks.
export function defenseMap(b:Board,players:Point[]){
  const s=b.state,fast=s.phase==='break',ball=players[s.h],rim=hoop(true);
  const routes:Route[]=[],covers:Cover[]=[];
  // Aim for the interception point nearest the receiver that is clear of jerseys.
  const intercept=(path:Point[])=>{
    const visible=(p:Point)=>players.every(q=>Math.abs(p.x-q.x)>17||p.y<q.y-36||p.y>q.y+9);
    return [17,16,18,15,19,14,13,12,11,10].map(i=>path[i]).find(visible)??path[17];
  };
  for(const g of b.guards){
    const from=players[N+g.man],target=players[g.target];
    const play=b.plays.find(p=>p.lane===g.lane);
    if(!play){
      const to=floor(mix(s.p[DUKE+N],spot(s.ball,6.16,3.26),.65));
      covers.push({lane:g.lane,from,to});
      continue;
    }
    const a=play.action,lane=g.lane;
    let to:Point;
    if(lane==='drive'||lane==='screen'){
      let path:Point[];
      if(fast)path=sample(t=>pt(ball.x-96*t,ball.y));
      else if('next' in a){
        const tracks=movement(s,a,setup(a.next,s.ball,s.scheme)).routes;
        const screen=lane==='screen';
        path=sample(t=>floor(tracks[screen?DUKE:s.h](t*(screen?.28:1))));
      }else throw Error('Expected movement');
      routes.push({lane,path});
      to=path[lane==='drive'?15:24];
    }else if(fast&&lane==='point'){
      // Set up keeps the ball with the guard while his teammates arrive.
      to=pt(ball.x-21,ball.y+6);
      routes.push({lane,path:sample(t=>mix(ball,to,t))});
    }else if('next' in a){
      const end=fast?pt(Math.max(14,target.x-50),target.y):floor(setup(a.next,s.ball,s.scheme).p[g.target]);
      const run=dist(target,end)>24?sample(t=>mix(target,end,t)):undefined;
      // A shallow bend on the floor keeps a transverse pass out of the drive lane.
      const bend=Math.min(22,Math.abs(end.y-ball.y)*.28);
      const path=sample(t=>{
        const p=mix(ball,end,t);
        return pt(p.x+4*t*(1-t)*bend,p.y-4);
      });
      routes.push({lane,path,run,receiver:target});
      to=lane==='cut'?path[9]:lane==='point'?path[19]:intercept(path);
    }else{
      const take=floor(takeoff(s,a));
      const lob=lane==='lob',inside=lane==='rim';
      const finish=lob?above(take,36):rim;
      const path=sample(arc(above(ball,15),finish,lob?15:inside?9:26));
      const run=lob&&dist(target,take)>20?sample(t=>mix(target,take,t)):undefined;
      routes.push({lane,path,run,receiver:lob?target:undefined});
      to=a.kind==='three'?pt(take.x-14,take.y-29):mix(from,take,lob||a.kind==='dunk'?.68:.52);
    }
    covers.push({lane,from,to});
  }
  const lanes=routes.flatMap(r=>[...r.path,...(r.run??[])]);
  for(const c of covers)lanes.push(...sample(t=>mix(c.from,c.to,t)));
  return {routes,covers,lanes};
}

export function threatName(b:Board,g:Defense){
  const name=b.att[g.target].name;
  switch(g.lane){
    case 'drive':return b.state.phase==='break'?'Fast break':'Drive';
    case 'wing':return name+' · 3PT';
    case 'point':return b.state.phase==='break'?'Set up':name+' · PG';
    case 'cut':return name+' · Cut';
    case 'lob':return name+' · Lob';
    case 'rim':return name+' · Rim';
    case 'screen':return name+' · Pick';
    case 'shot':return b.plays.find(p=>p.lane==='shot')!.action.label;
    case 'box':return 'Rebound';
  }
}

type G=CanvasRenderingContext2D;
function stroke(g:G,color:string,width:number){
  g.lineWidth=width;g.strokeStyle=color;g.stroke();
}
function trace(g:G,path:Point[],run:boolean){
  if(dist(path[0],path[24])<12)return;
  g.save();
  g.beginPath();
  for(const p of path.slice(1,23))g.lineTo(p.x,p.y);
  if(!run)g.setLineDash([4,4]);
  stroke(g,'#662212',run?4.1:3.7);
  stroke(g,'#ffa650',run?2.45:2);
  g.setLineDash([]);
  const tip=path[22],before=path[19];
  g.translate(tip.x,tip.y);g.rotate(Math.atan2(tip.y-before.y,tip.x-before.x));
  g.beginPath();g.moveTo(-5,-3.3);g.lineTo(0,0);g.lineTo(-5,3.3);
  stroke(g,'#722412',4);stroke(g,'#ffb577',2);
  g.restore();
}
function halo(g:G,p:Point,color:string){
  g.beginPath();g.ellipse(p.x,p.y,12,5,0,0,Math.PI*2);
  stroke(g,'#162638',3.3);stroke(g,color,1.8);
}
export function drawDefense(g:G,{routes,selected}:MapView){
  g.save();g.lineJoin='round';g.lineCap='round';
  for(const r of routes){
    const focus=r.lane===selected?.lane;
    g.globalAlpha=selected?(focus?1:.2):.96;
    if(r.run&&(focus||(!selected&&r.lane==='lob')))trace(g,r.run,true);
    trace(g,r.path,r.lane==='drive'||r.lane==='screen'||(r.lane==='point'&&!r.receiver));
    if(r.receiver&&focus)halo(g,r.receiver,'#ff8b45');
  }
  if(selected){
    g.globalAlpha=1;
    const {from,to}=selected;
    g.beginPath();g.moveTo(from.x,from.y);g.lineTo(to.x,to.y);
    stroke(g,'#092e52',5);stroke(g,'#62eaff',2.8);
    halo(g,from,'#83ecff');
    g.translate(to.x,to.y);
    g.beginPath();g.moveTo(0,-7);g.lineTo(6,-5);g.lineTo(5,2);
    g.lineTo(0,7);g.lineTo(-5,2);g.lineTo(-6,-5);g.closePath();
    g.fillStyle='#135682';g.fill();stroke(g,'#09253a',3);stroke(g,'#91f7ff',1.5);
    g.beginPath();g.moveTo(-2.3,-1);g.lineTo(2.3,-1);stroke(g,'white',1.7);
  }
  g.restore();
}

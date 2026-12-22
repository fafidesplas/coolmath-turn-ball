import type { Point } from './rules';
import type { Runner } from './forecast';

// Sample in court time, then space the dashes in screen pixels. Slow starts,
// pauses at a pick and changes of direction must not bunch up the marks.
export function routePixels(run:Runner, project:(x:number,y:number,h?:number)=>Point){
  const at=(t:number)=>{
    const p=run.at(t);
    return project(p.x,p.y,run.pose?.(t).lift);
  };
  const path:Point[]=[];
  let a=at(0);
  for(let k=1;k<=64;k++){
    const b=at(k/64),dx=b.x-a.x,dy=b.y-a.y;
    const steps=Math.ceil(Math.max(Math.abs(dx),Math.abs(dy)));
    for(let j=0;j<steps;j++){
      const x=Math.round(a.x+dx*j/steps),y=Math.round(a.y+dy*j/steps);
      const prev=path[path.length-1];
      if(!prev||x!==prev.x||y!==prev.y)path.push({x,y});
    }
    a=b;
  }
  path.push({x:Math.round(a.x),y:Math.round(a.y)});
  return path;
}

// Put one arrow on a visible part of the path, away from players' feet.
export function arrowAt(path:Point[],bodies:Point[]){
  let index=-1,best=Infinity;
  for(let j=8;j<path.length-6;j++){
    const p=path[j];
    let cost=Math.abs(j/path.length-.74);
    for(const b of bodies){
      if(Math.abs(p.x-b.x)<11 && p.y>b.y-32 && p.y<b.y+5)cost+=2;
    }
    if(cost<best){best=cost;index=j;}
  }
  return index;
}

export function paintLink(g:CanvasRenderingContext2D,path:Point[],bodies:Point[],color:string){
  const tip=arrowAt(path,bodies);
  if(tip<0)return;
  const a=path[tip-4],b=path[tip];
  const length=Math.hypot(b.x-a.x,b.y-a.y)||1;
  const dx=(b.x-a.x)/length,dy=(b.y-a.y)/length;
  const marks=new Path2D();
  for(let j=4;j<path.length-5;j++){
    if(Math.abs(j-tip)<5 || j%8>=5)continue;
    marks.rect(path[j].x,path[j].y,1,1);
  }
  // Rasterize the arrow in its own axes so diagonal heads stay solid.
  for(let y=-7;y<=7;y++)for(let x=-7;x<=7;x++){
    const along=-dx*x-dy*y,across=dy*x-dx*y;
    if(along>=0 && along<5.7 && Math.abs(across)<.5+along*.56){
      marks.rect(b.x+x,b.y+y,1,1);
    }
  }
  g.save();
  g.fillStyle='#160f32c4';
  for(const [x,y] of [[0,1],[1,0],[0,-1],[-1,0]]){
    g.setTransform(1,0,0,1,x,y);
    g.fill(marks);
  }
  g.resetTransform();
  g.fillStyle=color;
  g.fill(marks);
  g.restore();
}

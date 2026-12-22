// Optional print treatment. All coordinates come from the normal scene, in court pixels.
// Nothing here changes the simulation, its clock, its random sequence or the action chosen.
type Context = CanvasRenderingContext2D;
type Point = { x: number; y: number };
const black = '#171126', paper = '#fff5dc';

// One tapered stroke in a local coordinate system pointing along the action.
function stroke(g: Context, x: number, y: number, length: number, width: number, color: string) {
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(x, y - width * .5);
  g.lineTo(x + length, y);
  g.lineTo(x, y + width * .5);
  g.fill();
}

export type Trail={at:(t:number)=>Point;t:number;kind:'pass'|'lob'|'shot'};

// Sample the same flight as the moving ball, in world space. A fixed
// length in pixels keeps the brush consistent at 30, 60 and 120 Hz.
export function brushPoints({at,t,kind}:Trail){
  const limit=kind==='shot'?54:kind==='lob'?42:32;
  const points:{x:number;y:number;nx:number;ny:number;distance:number}[]=[];
  let head=at(t),length=0;
  for(let k=1;k<=128&&length<limit;k++){
    const u=Math.max(0,t-k/128);
    const p=at(u),dx=p.x-head.x,dy=p.y-head.y,len=Math.hypot(dx,dy);
    if(len>.35){
      const nx=-dy/len,ny=dx/len;
      // Do not fold a near-vertical tail over itself at the apex.
      if(points.length&&nx*points[0].nx+ny*points[0].ny<.14)break;
      const end=Math.min(len,limit-length);
      length+=end;
      points.push({x:head.x+end*dx/len,y:head.y+end*dy/len,nx,ny,distance:length});
      head=p;
    }
    if(!u)break;
  }
  return points;
}
export function ballInk(g:Context,trail:Trail){
  const pts=brushPoints(trail),length=pts.at(-1)?.distance??0;
  if(length<7)return;
  const shot=trail.kind==='shot',lob=trail.kind==='lob';
  const band=(color:string,offset:number,width:number,begin:number,end:number)=>{
    g.beginPath();
    for(const sign of [-1,1])for(let j=0;j<pts.length;j++){
      const p=pts[sign<0?j:pts.length-1-j],u=(p.distance/length-begin)/(end-begin);
      if(u<0||u>1)continue;
      const side=offset*(1+u*.36)+width*(1-u)*sign;
      g.lineTo(p.x+p.nx*side,p.y+p.ny*side);
    }
    g.fillStyle=color;g.fill();
  };
  g.save();
  g.globalAlpha=Math.min(1,length/16);
  const w=shot?4.1:lob?3.5:2.7;
  band(black,0,w,0,1);
  band(shot?'#ff6023':'#ffd725',0,w*.81,0,.93);
  band(paper,.32,w*.46,.02,.8);
  band(black,w+1.35,.86,.12,.76);
  band(paper,w+1.45,.49,.17,.58);
  band(black,-w-1.6,.69,.22,.93);
  if(shot||lob)band(paper,-w-2.7,.62,.25,.68);
  g.restore();
}

// Three short parallel marks behind the accelerating player. Paint before the jerseys.
export function driveLines(g: Context, p: Point, direction: Point, timeLeft: number) {
  g.save();
  g.translate(p.x, p.y - 14);
  g.rotate(Math.atan2(-direction.y, -direction.x));
  g.globalAlpha = Math.min(.95, timeLeft * 7);
  for (const [height, len] of [[-5,19],[0,30],[4,14]]) {
    stroke(g, 4, height+.5, len, 2.4, black);
    stroke(g, 5, height, len-1, 1.2, paper);
  }
  g.restore();
}

// Build the inked tones once. The burst is centred on the actual point of contact,
// leaving the rim, the ball and the players in the foreground in their original colours.
let tone: CanvasPattern | null = null;
export function basketPanel(g: Context, point: Point, age: number, dunk: boolean) {
  const t = age / (dunk ? .27 : .21);
  if (t >= 1) return;
  g.save();
  g.translate(point.x,point.y);
  const a = Math.min(1, (1-t) * 1.55);
  const expand = 1 - (1-t)**3;
  if (dunk) {
    if (!tone) {
      const tile = document.createElement('canvas');
      tile.width = tile.height = 4;
      const pen = tile.getContext('2d')!;
      pen.fillStyle = black;
      pen.fillRect(0,0,1,1);
      pen.fillRect(2,2,1,1);
      tone = g.createPattern(tile,'repeat');
    }
    const shade = g.createRadialGradient(0,0,0,0,0,112);
    shade.addColorStop(0, '#fff5dc');
    shade.addColorStop(.4, '#f3ded0');
    shade.addColorStop(1, '#ffb84000');
    g.save();
    g.beginPath();g.arc(0,0,109,0,2*Math.PI);g.clip();
    g.globalAlpha = .64 * a;
    g.fillStyle = shade;
    g.fillRect(-112,-112,224,224);
    g.globalAlpha = .20 * a;
    g.fillStyle = tone ?? black;
    g.fillRect(-112,-112,224,224);
    // Keep the burst local to the hoop and leave the court visible.
    g.globalAlpha = a;
    for (let i=0; i<22; i++) {
      const angle = 2*Math.PI*i/22 + Math.sin(i*29)*.06;
      const end = 23 + (i*37)%29 + expand*14;
      g.save();
      g.rotate(angle);
      stroke(g, 93, 0, end-93, i%4===0 ? 9 : 4, black);
      stroke(g, 87, 4, end+7-87, 1.5, black);
      stroke(g, 90, -3, end+9-90, 2.5, paper);
      g.restore();
    }
    g.restore();
  }
  // The direction of a swish is vertical. A dunk strikes out across the iron.
  g.globalAlpha = a;
  if (!dunk) g.rotate(Math.PI/2);
  for (const side of [-1,1]) {
    g.save();
    g.scale(side,1);
    g.rotate(-.16);
    const reach = (dunk ? 32 : 20) * (1 - .34*t);
    const offset = (dunk ? 8 : 5) + expand * 9;
    stroke(g, offset, 0, reach, 5, black);
    stroke(g, offset, -.6, reach-3, 2.8, paper);
    for (const sign of [-1,1]) {
      g.rotate(.48*sign);
      stroke(g, offset * .92, 0, reach * .64, 3, black);
      stroke(g, offset * .92, -.5, reach * .56, 1.5, paper);
      g.rotate(-.48*sign);
    }
    g.restore();
  }
  g.restore();
}


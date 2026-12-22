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

// Draw from the recorded flight direction. Leave enough space to read the ball.
export function passLines(g: Context, ball: Point, samples: Point[]) {
  if (samples.length < 2) return;
  const a = samples[0];
  const d = Math.min(42,Math.hypot(a.x - ball.x, a.y - ball.y));
  if (d < 8) return;
  g.save();
  g.translate(ball.x, ball.y);
  g.rotate(Math.atan2(a.y - ball.y, a.x - ball.x));
  stroke(g, 5, 0, d, 3.2, black);
  stroke(g, 5, -.6, d * .88, 1.6, paper);
  stroke(g, 7, 3.3, d * .6, 1.1, black);
  stroke(g, 9, -3, d * .74, 1.3, paper);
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
    shade.addColorStop(1, '#5e5169');
    g.globalAlpha = .76 * a;
    g.fillStyle = shade;
    g.fillRect(-320,-300,640,600);
    g.globalAlpha = .30 * a;
    g.fillStyle = tone ?? black;
    g.fillRect(-320,-300,640,600);
    // Groups of dry brush marks taper in from the edge of the page.
    g.globalAlpha = a;
    for (let i=0; i<36; i++) {
      const angle = 2*Math.PI*i/36 + Math.sin(i*29)*.06;
      const end = 29 + (i*37)%48 + expand*14;
      g.save();
      g.rotate(angle);
      stroke(g, 270, 0, end-270, i%4===0 ? 24 : 9, black);
      stroke(g, 260, 5, end+7-260, 3.5, black);
      stroke(g, 249, -4, end+24-249, 4.5, paper);
      g.restore();
    }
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

// A brush taper on the actual parabolic shot. Trim the tail at a reversal so a
// straight-on triple cannot draw ink over the ball on the way back down.
export function shotLines(g: Context, ball: Point, samples: Point[]) {
  const edges: { x:number; y:number; nx:number; ny:number; s:number }[] = [];
  let d=0, head=ball;
  for (let i=samples.length-2; i>=0 && d<57; i--) {
    const p=samples[i], dx=p.x-head.x, dy=p.y-head.y, len=Math.hypot(dx,dy);
    if (len<.5) continue;
    if (edges.length && (dy*edges[0].nx - dx*edges[0].ny)>0) break;
    d+=len;
    edges.push({x:p.x, y:p.y, nx:-dy/len, ny:dx/len, s:d});
    head=p;
  }
  if (d<6) return;
  g.save();
  g.beginPath();
  g.rect(-g.getTransform().e,0,g.canvas.width,g.canvas.height);
  g.arc(ball.x,ball.y,4.7,0,Math.PI*2);
  g.clip('evenodd');
  const band = (color:string, shift:number, width:number, length:number) => {
    g.beginPath();
    for (const sign of [-1,1]) for (let j=0; j<edges.length; j++) {
      const pt=edges[sign<0 ? j : edges.length-1-j], t=pt.s/(length*d);
      if (t>1) continue;
      const k=shift*(1+t*.35)+width*(1-t)*sign;
      g.lineTo(pt.x+pt.nx*k,pt.y+pt.ny*k);
    }
    g.fillStyle=color;
    g.fill();
  };
  band(black,0,4.6,1);
  band('#ff702e',0,3.8,.90);
  band(paper,.5,2.1,.8);
  band(black,5.6,.85,.66);
  band(paper,-5,.9,.72);
  g.restore();
}

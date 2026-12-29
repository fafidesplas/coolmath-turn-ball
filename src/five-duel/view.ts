import type {Court} from './court';
import {W,H} from './geometry';
import type {Point} from './plays';

// On an upright phone the court is taller than its frame is wide, so the
// frame shows a window of the usual view. It follows the ball during a play
// and settles on every option before a choice. Everywhere else it is the
// whole view and nothing moves.
export class View {
  private stage:HTMLElement;
  private court:Court;
  private raf=0;
  span=W;
  left=0;
  goal=0;
  private wanted?:{all:Point[],must:Point[]};
  onResize?:()=>void;
  constructor(root:HTMLElement,court:Court){
    this.court=court;
    this.stage=root.querySelector('#stage')!;
    const frame=root.querySelector('#court')!;
    new ResizeObserver(()=>{
      const {width,height}=frame.getBoundingClientRect();
      if(!height)return;
      const span=Math.min(W,H*width/height);
      this.span=span>W-3?W:span;
      if(this.wanted)this.aim();
      this.move(this.wanted?this.goal:this.clamp(this.left));
      this.onResize?.();
    }).observe(frame);
  }
  get right(){return this.left+this.span}
  // Position inside the frame, from 0 to 1.
  at(x:number){return (x-this.left)/this.span}
  private clamp(x:number){return Math.max(0,Math.min(W-this.span,x))}
  private move(x:number){
    this.left=x;
    this.stage.style.transform=x||this.span<W?'translate3d('+(-100*x/W)+'%,0,0)':'';
  }
  private focus(){
    const c=this.court,v=c.players[c.carrier];
    const x=(v?c.project(v.p).x:c.ball.x)-c.scroll;
    return this.clamp(x+(c.away?-1:1)*this.span*.1-this.span/2);
  }
  center(){this.wanted=undefined;cancelAnimationFrame(this.raf);this.move(this.focus());}
  follow(frame:number){
    if(this.span===W)return;
    this.wanted=undefined;cancelAnimationFrame(this.raf);
    this.move(this.left+(this.focus()-this.left)*(1-Math.exp(-6*frame)));
  }
  private aim(){
    const {all,must}=this.wanted!;
    const ends=(points:Point[])=>{
      const xs=points.map(p=>p.x);
      return [Math.max(0,Math.min(...xs)-16),Math.min(W,Math.max(...xs)+16)];
    };
    const [a,b]=ends(must),[c,d]=ends(all);
    // Stay close to where the camera is. The routes come into view when
    // they fit, the players you can pick always do.
    let x=this.left;
    for(const [from,to] of [[c,d],[a,b]])
      x=to-from>this.span?(from+to-this.span)/2:Math.max(to-this.span,Math.min(from,x));
    this.goal=this.clamp(x);
  }
  // Returns the window right away, so the labels are placed only once.
  fit(must:Point[],routes:Point[]){
    this.wanted={must,all:[...must,...routes]};
    this.aim();
    cancelAnimationFrame(this.raf);
    if(this.span===W)return;
    if(this.court.reduced){this.move(this.goal);return;}
    let last=performance.now();
    const step=(now:number)=>{
      const dt=Math.max(0,Math.min(.045,(now-last)/1000));last=now;
      const gap=this.goal-this.left;
      if(Math.abs(gap)<.4){this.move(this.goal);return;}
      this.move(this.left+gap*(1-Math.exp(-13*dt)));
      this.raf=requestAnimationFrame(step);
    };
    this.raf=requestAnimationFrame(step);
  }
}

import { H, W } from './geometry.ts';
import { pt, type Point } from './plays.ts';

type Box=Point & {w:number;h:number};
type Flag=Box & {side:'above'|'below'|'left'|'right'};
const touches=(a:Box,b:Box,gap=0)=>
  Math.abs(a.x-b.x)*2<a.w+b.w+2*gap && Math.abs(a.y-b.y)*2<a.h+b.h+2*gap;
type Window={left:number;right:number};
const full:Window={left:0,right:W};
const outside=(a:Box,v:Window)=>a.x-a.w/2<v.left+2||a.x+a.w/2>v.right-2||a.y-a.h/2<2||a.y+a.h/2>H-2;

// Try positions beside each player before moving a label across a lane.
// Look at all the flags together, including the one over the backboard.
export function arrange(items:{at:Point;glass?:boolean;w:number;h:number}[],players:Point[],ring?:Point,lanes:Point[]=[],shields:Point[]=[],view=full){
  const blocks=players.map(p=>({x:p.x,y:p.y-14,w:22,h:34}));
  if(ring)blocks.push({x:ring.x+(ring.x<W/2?-6:6),y:ring.y-8,w:27,h:44});
  const options=items.map(({at,glass,w,h})=>{
    if(glass){
      const x=at.x+(at.x<W/2?-23:23);
      const board:Flag={x:Math.min(view.right-w/2-4,Math.max(view.left+w/2+4,x)),y:at.y-56-h/2,side:'above',w,h};
      return [board,{...board,y:h/2+5}];
    }
    const below:Flag={x:at.x,y:at.y+9+h/2,w,h,side:'below'};
    const above:Flag={x:at.x,y:at.y-40-h/2,w,h,side:'above'};
    const left:Flag={x:at.x-18-w/2,y:at.y-14,w,h,side:'left'};
    const right:Flag={x:at.x+18+w/2,y:at.y-14,w,h,side:'right'};
    const lateral=ring && ring.x<W/2?[right,left]:[left,right];
    // On a baseline cut the passing lane can be too narrow for a
    // centred label. Slide it and keep the pointer on its original target.
    const shifted=lateral.flatMap(a=>[-10,10,-16,16].map(delta=>({...a,y:a.y+delta})));
    const angled=[below,above].flatMap(a=>[-.31,.31,-.44,.44].map(f=>({...a,x:a.x+w*f})));
    // On a defended roll, the center and his marker can be only a
    // shoulder apart. Keep the pointer on the center, clear of both feet.
    const under=[0,.17,-.17].map(f=>({...below,x:at.x+f*w,y:below.y+17}));
    const vertical=at.y<110?[above,below]:[below,above];
    const near=[...vertical,...lateral,...angled,...shifted,...under];
    if(!shields.length)return near;
    const wide=[below,above].flatMap(a=>[9,17,26].flatMap(d=>[0,.21,-.21,.41,-.41].map(f=>
      ({...a,x:at.x+f*w,y:a.y+(a===below?d:-d)}))));
    const flank=lateral.flatMap(a=>[9,17,26].flatMap(d=>[0,-11,11].map(dy=>
      ({...a,x:a.x+(a===left?-d:d),y:a.y+dy}))));
    return [...near,...wide,...flank];
  });
  // Keep the passing lanes and the shot arc clear whenever possible, without
  // sacrificing the player's silhouette or pushing a target off the court.
  const weights=options.map(choices=>choices.map((a,i)=>{
    if(shields.length){
      const inBox=(p:Point,gap:number)=>Math.abs(p.x-a.x)<a.w/2+gap&&Math.abs(p.y-a.y)<a.h/2+gap;
      const lines=lanes.filter(p=>inBox(p,3)).length;
      return (i<23?i:18+(i-23)*.5)+(lines?12+lines*3:0)+
        shields.filter(p=>inBox(p,9)).length*385+blocks.filter(b=>touches(a,b,3)).length*16+
        blocks.filter(b=>touches(a,b)).length*600+(outside(a,view)?5000:0);
    }
    const crosses=lanes.some(p=>Math.abs(p.x-a.x)<a.w/2+5&&Math.abs(p.y-a.y)<a.h/2+5);
    return i+(crosses?13:0)+blocks.filter(b=>touches(a,b,3)).length*16+
      blocks.filter(b=>touches(a,b)).length*80+(outside(a,view)?500:0);
  }));
  let cost=Infinity,best:Flag[]=[];
  const place=(chosen:Flag[],score:number)=>{
    if(score>=cost)return;
    if(chosen.length===options.length){cost=score;best=chosen;return;}
    options[chosen.length].forEach((a,i)=>{
      const penalty=weights[chosen.length][i]+chosen.filter(b=>touches(a,b,5)).length*(shields.length?1500:200);
      place([...chosen,a],score+penalty);
    });
  };
  place([],0);
  return best;
}

export function positionFlags(buttons:HTMLButtonElement[],items:{at:Point;glass?:boolean}[],players:Point[],ring?:Point,lanes:Point[]=[],shields:Point[]=[],view=full){
  const parent=buttons[0].parentElement!;
  const scale=W/parent.getBoundingClientRect().width;
  const flags=arrange(items.map((item,i)=>{
    const rect=buttons[i].getBoundingClientRect();
    return {...item,w:rect.width*scale,h:rect.height*scale};
  }),players,ring,lanes,shields,view);
  flags.forEach(({x,y,side},i)=>{
    const el=buttons[i],{at,glass}=items[i];
    const hit=glass?pt(at.x+(at.x<W/2?-6:6),at.y-9):pt(at.x,at.y-13);
    el.dataset.side=side;
    el.style.setProperty('--x',100*x/W+'%');
    el.style.setProperty('--y',100*y/H+'%');
    const vertical=side==='above'||side==='below';
    const gap=vertical?Math.abs(y-at.y)-(side==='above'?40:9)-flags[i].h/2:
      Math.abs(x-at.x)-18-flags[i].w/2;
    el.style.setProperty('--reach',100*Math.max(0,gap)/W+'cqw');
    const offset=vertical?hit.x-x:Math.max(-6,Math.min(6,hit.y-y));
    el.style.setProperty('--ptr',100*offset/W+'cqw');
    el.style.setProperty('--dx',100*(hit.x-x)/W+'cqw');
    el.style.setProperty('--dy',100*(hit.y-y)/W+'cqw');
  });
}

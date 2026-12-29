import type {Court} from './court';
import type {View} from './view';
import {H,W} from './geometry';
import type {OnCourtRead} from './feedback';

// One bubble at a time, following the live camera. The cards sit above it
// so a fading result can never cover or intercept the next decision.
export class Callout {
  private host:HTMLElement;
  private bubble?:HTMLElement;
  private focus?:number|'hoop';
  private read?:OnCourtRead;
  private court:Court;
  private gap=0;
  private view:View;
  constructor(root:HTMLElement,court:Court,view:View){
    this.view=view;
    this.host=root.querySelector('#stage')!;
    this.court=court;
  }
  clear(){
    this.read=undefined;
    this.bubble?.remove();
    this.bubble=undefined;
  }
  start(read?:OnCourtRead){
    this.clear();
    if(!read)return;
    this.read=read;
    // Leave open looks quiet. An open miss is explained only at the rim.
    if(read.covered)this.show(read.first,read.label,'read');
  }
  resolve(){
    const read=this.read;
    if(!read)return false;
    this.clear();
    if(!read.result)return false;
    this.show(read.end,read.result,read.good?'win':'loss',read.label);
    return true;
  }
  private locate(){
    const c=this.court;
    const player=this.focus==='hoop'?undefined:c.players[this.focus!];
    const p=player?c.project(player.p,player.lift):c.hoop;
    return {x:p.x-c.scroll,y:p.y};
  }
  private show(focus:number|'hoop',text:string,tone:string,tag?:string){
    this.focus=focus;
    const el=document.createElement('div');
    el.className='court-read '+tone;
    el.setAttribute('aria-hidden','true');
    if(tag){
      const label=document.createElement('span');
      label.textContent=tag;
      el.append(label);
    }
    const title=document.createElement('b');
    title.textContent=text;
    el.append(title);
    this.host.insertBefore(el,this.host.querySelector('#choices'));
    this.bubble=el;
    // Keep an extra jersey's height clear when a player stands behind the duel.
    const {x,y}=this.locate(),c=this.court;
    this.gap=focus==='hoop'?28:43;
    if(focus!=='hoop'&&y>125&&c.players.some((v,i)=>{
      const p=c.project(v.p,v.lift);
      return i!==focus&&Math.abs(p.x-c.scroll-x)<48&&y-p.y>26&&y-p.y<74;
    }))this.gap=82;
    // Keep the release and the rising ball clear of the defensive read.
    if(tone==='read'&&this.read?.end==='hoop'){
      if(y<H-58){
        el.classList.add('below');
        this.gap=-4;
      }else this.gap=94;
    }
    this.track();
    el.onanimationend=()=>{el.remove();if(this.bubble===el)this.bubble=undefined;};
  }
  track(){
    const el=this.bubble;
    if(!el)return;
    const {x,y}=this.locate();
    const cx=Math.max(this.view.left+68,Math.min(this.view.right-68,x));
    el.style.left=100*cx/W+'%';
    el.style.top=100*Math.max(el.childElementCount===2?46:32,y-this.gap)/H+'%';
    el.style.setProperty('--tip',(x-cx)*100/W+'cqw');
  }
}

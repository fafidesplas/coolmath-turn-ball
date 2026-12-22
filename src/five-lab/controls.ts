import { forecast, type Forecast } from './forecast';
import { COURT_H, COURT_W } from '../pixel/court';
import { icon as pic } from '../pixel/pxicons';
import { sfx,unlockAudio } from '../audio';
import { Match, vec } from './match';
import { VIEW_H, VIEW_W, project } from './world';
import { lineup, roles, pct, dist, rim, targets, type Target, type State, type Play } from './rules';

const icons={shot:'shoot',dunk:'t_dunk',lob:'t_lob',pass:'pass',cut:'t_backdoor',drive:'dribble',screen:'t_pnr',hold:'wait',fake:'t_hesi'};
const pos=(t:Target)=>{
  const a=project(t.spot.x,t.spot.y,t.key==='rim'?3.68:0);
  return {x:a.x,y:a.y-(t.player===undefined?0:15)};
};
const desc=(q:Play)=>`${q.name}${q.pts?' +'+q.pts:''}`;
const coord=(n:number)=>`${n*100}%`;
const actionOdds=(q:Play)=>q.odds===1?'Sure':pct(q.odds);
const replayIcon='<svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.3"><path d="M3 9a7 7 0 1 1 1.6 6M3 3v6h6"/></svg>';

export class Controls {
  private area:HTMLElement;
  private card:HTMLElement;
  private hint:HTMLElement;
  private options:Target[]=[];
  private selected:Target|null=null;
  private choice=0;
  private previews:Forecast[]=[];
  private hover:Target|null=null;
  private dwell=0;
  private current!:State;
  private done:((play:Play)=>void)|null=null;
  private match:Match;
  private note='';
  constructor(root:HTMLElement,match:Match) {
    this.match=match;
    this.area=root.querySelector('#touch')!;
    this.card=root.querySelector('#card')!;
    this.hint=root.querySelector('#hint')!;
    this.area.addEventListener('click',e=>{
      const btn=(e.target as HTMLElement).closest<HTMLElement>('[data-key]');
      if(!btn){this.select(null);return;}
      const t=this.options.find(z=>z.key===btn.dataset.key);
      if(!t)return;
      if(t===this.selected)this.confirm(this.choice);else this.select(t);
    });
    // A brief pause previews the main play without opening a menu. Wait for
    // real pointer movement so the next turn never starts with a stale hover.
    this.area.addEventListener('pointermove',e=>{
      if(!this.done||this.selected||e.pointerType!=='mouse')return;
      const btn=(e.target as HTMLElement).closest<HTMLElement>('[data-key]');
      const t=this.options.find(z=>z.key===btn?.dataset.key)??null;
      if(t===this.hover)return;
      this.clearHover();
      if(!t)return;
      this.hover=t;
      this.dwell=window.setTimeout(()=>{
        if(this.hover!==t||this.selected||!this.done)return;
        this.match.world.showBallPath(forecast(this.current,t.opts[0]));
      },95);
    });
    this.area.addEventListener('pointerleave',()=>this.clearHover());
    this.card.addEventListener('click',e=>{
      const el=(e.target as HTMLElement).closest<HTMLElement>('button');
      if(!el)return;
      if(el.classList.contains('replay'))this.preview(this.choice,true);
      else if(el.dataset.opt!==undefined){
        const k=+el.dataset.opt;
        if(k===this.choice)this.confirm(k);
        else this.preview(k);
      }else this.select(null);
    });
    this.card.addEventListener('pointermove',e=>{
      const row=(e.target as HTMLElement).closest<HTMLElement>('[data-opt]');
      if(e.pointerType==='mouse' && row && +row.dataset.opt! !== this.choice)this.preview(+row.dataset.opt!);
    });
    root.querySelector('#stage')!.addEventListener('pointerdown',()=>this.match.accelerate());
    new ResizeObserver(()=>this.place()).observe(this.area);
    window.addEventListener('keydown',e=>{
      if(root.querySelector('dialog[open]')||!this.match.running)return;
      if(!this.done){
        if(e.key===' '){e.preventDefault();this.match.accelerate();}
        return;
      }
      if(e.target instanceof HTMLElement && e.target.closest('.controls') && e.key==='Enter')return;
      if(e.key==='Escape')this.select(null);
      else if(e.key.toLowerCase()==='r' && this.selected && !e.metaKey && !e.ctrlKey && !e.repeat)this.preview(this.choice,true);
      else if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
        const n=this.options.length,i=this.selected?this.options.indexOf(this.selected):e.key==='ArrowRight'?-1:0;
        this.select(this.options[(n+i+(e.key==='ArrowRight'?1:-1))%n]);
      } else if((e.key==='ArrowUp'||e.key==='ArrowDown') && this.selected) {
        const n=this.selected.opts.length;
        this.preview((n+this.choice+(e.key==='ArrowUp'?-1:1))%n);
      } else if(e.key==='Enter'&&this.selected && !e.repeat && !(e.target as HTMLElement)?.closest('button:focus-visible'))this.confirm(this.choice);
      else return;
      e.preventDefault();
    });
  }
  ask(s:State,note:string):Promise<Play>{
    this.current=s;this.options=targets(s);
    const lobs=this.options.filter(t=>t.opts[0].kind==='lob');
    const open=this.options.filter(t=>t.player!==undefined&&t.player!==s.h&&s.p.slice(5).every(d=>dist(s.p[t.player!],d)>1.92));
    this.match.decide(s,open.map(t=>t.player!),lobs.map(t=>t.player!));
    this.note=s.clock===1?'Last turn · Shoot now':
      s.second?'Offensive rebound · 3 new turns':
      s.roll>=0&&lobs.length?`Gold ring · ${roles[s.roll].name} cut to the rim`:
      s.ball===1&&s.clock===8?'Tap a jersey, the hoop or a diamond to preview':note;
    this.area.replaceChildren();
    for(const t of this.options){
      const xy=pos(t),b=document.createElement('button');
      b.dataset.key=t.key;
      b.className=t.key==='rim'?'hoop':t.player!==undefined?'jersey':'diamond';
      b.style.left=coord(xy.x/VIEW_W);b.style.top=coord(xy.y/VIEW_H);
      const who=t.player!==undefined?`#${roles[t.player].no} ${t.title}, ${roles[t.player].role}`:t.title;
      b.setAttribute('aria-label',`${who} · ${t.opts.map(desc).join(' / ')}`);
      b.setAttribute('aria-expanded','false');
      b.setAttribute('aria-controls','card');
      b.setAttribute('aria-haspopup','menu');
      if(b.className==='diamond') b.innerHTML='<i></i>';
      this.area.append(b);
    }
    this.area.hidden=false;
    this.select(null);
    return new Promise(resolve=>{this.done=resolve;});
  }
  private clearHover(){
    window.clearTimeout(this.dwell);
    if(!this.hover)return;
    this.hover=null;
    this.match.world.clearPreview();
  }
  private select(t:Target|null) {
    this.clearHover();
    this.selected=t;this.choice=0;
    for(const el of this.area.querySelectorAll<HTMLButtonElement>('button')){
      el.setAttribute('aria-expanded',String(t?.key===el.dataset.key));
    }
    this.area.classList.toggle('aiming',!!t);
    this.card.hidden=!t;
    this.hint.classList.remove('above');
    this.hint.textContent=this.note;
    this.hint.hidden=!this.hint.textContent;
    this.match.world.clearPreview();
    if(!t)return;
    sfx.tick();
    this.previews=t.opts.map(q=>forecast(this.current,q));
    const id=t.player??this.current.h,r=roles[id];
    this.card.innerHTML=`<header><div class="profile face-${lineup[id]}"></div>
      <div class="who"><b>#${r.no} ${r.name} <i>${r.pos}</i></b><small>${r.skill} · Lv ${1+this.current.growth.level[id]}</small></div>
      <button class="replay" aria-label="Replay preview" title="Watch the full play (R)">${replayIcon}</button>
      <button class="dismiss" aria-label="Cancel play">×</button></header>
      ${t.opts.map((q,k)=>`<button role="menuitem" data-opt="${k}" aria-label="${desc(q)}, ${q.why}, ${actionOdds(q)}">
        ${pic(icons[q.kind],16)}<span><b>${desc(q)}</b><small>${q.why}</small></span>
        <em>${actionOdds(q)}</em></button>`).join('')}`;
    this.preview(0);
    this.place();
  }
  private preview(k:number,replay=false) {
    const t=this.selected;
    if(!t)return;
    this.choice=k;
    this.card.querySelectorAll('button[data-opt]').forEach((el,j)=>el.setAttribute('aria-current',String(j===k)));
    const plan=this.previews[k],w=this.match.world;
    w.showPreview(plan,replay);
    if(t.player!==undefined)w.floorRing(vec(t.spot),'#ffd355',1.08,false);
    this.hint.textContent=plan.read;
    this.hint.hidden=false;
  }
  // Score candidate positions around the selected object. Avoid jerseys, the glass
  // and the line of action, even when the viewport becomes narrow.
  private place() {
    const t=this.selected;if(!t||this.card.hidden)return;
    const W=this.area.clientWidth,H=this.area.clientHeight,w=this.card.offsetWidth,h=this.card.offsetHeight;
    if(!W||!H)return;
    const sx=W/VIEW_W, sy=H/VIEW_H;
    const origin=pos(t),cx=origin.x*sx,cy=origin.y*sy;
    const obstacles=this.current.p.map((p,i)=>{
      const v=project(p.x,p.y);
      return {x:v.x*sx,y:(v.y-15)*sy,rx:11*sx,ry:17*sy,c:i===this.current.h?13:i<5?7:2};
    });
    const glass=project(rim.x,rim.y,3.05);
    obstacles.push({x:glass.x*sx,y:(glass.y-10)*sy,rx:24*sx,ry:20*sy,c:18});
    // Keep the card stationary while comparing rows. Protect every candidate
    // landing spot, the ball in flight and the principal runners' lanes.
    for(const plan of this.previews){
      for(const r of plan.runners){
        const key=plan.key.includes(r);
        for(const f of key?[0,.25,.5,.75,1]:[.5,1]){
          const p=r.at(f),v=project(p.x,p.y,r.pose?.(f).lift);
          obstacles.push({x:v.x*sx,y:(v.y-14)*sy,rx:11*sx,ry:17*sy,c:f===1||f===0?(key?11:3):key?2:1});
        }
      }
      for(const f of [.2,.4,.6,.8,1]){
        const v=plan.ball(f),b=project(v.x+COURT_W/2,v.z+COURT_H/2,v.y);
        obstacles.push({x:b.x*sx,y:b.y*sy,rx:7*sx,ry:7*sy,c:4});
      }
    }
    const from=obstacles[this.current.h];
    for(const f of [.25,.5,.75])obstacles.push({x:from.x*(1-f)+cx*f,y:from.y*(1-f)+cy*f,rx:7,ry:7,c:1});
    let best=Infinity, left=0, top=0;
    const captionSpace=Math.max(44,this.hint.offsetHeight+H*.016+13);
    const right=Math.max(6,W-w-7),bottom=Math.max(6,H-h-7);
    for(let i=0;i<=24;i++)for(let j=0;j<=16;j++){
      const l=7+(right-7)*i/24,u=7+(bottom-7)*j/16;
      const dx=Math.abs(l+w/2-cx),dy=Math.abs(u+h/2-cy);
      let cost=dx+dy;
      if(dx<w/2+22 && dy<h/2+25)cost+=1e6;
      for(const b of obstacles)if(Math.abs(l+w/2-b.x)<w/2+b.rx+4 && Math.abs(u+h/2-b.y)<h/2+b.ry+4)cost+=450*b.c;
      if(u+h>H-captionSpace)cost+=120;
      if(cost<best){best=cost;left=l;top=u;}
    }
    this.card.style.left=`${Math.round(left)}px`;this.card.style.top=`${Math.round(top)}px`;
    this.hint.classList.toggle('above',top+h>H-captionSpace);
  }
  private confirm(k:number) {
    const q=this.selected?.opts[k],done=this.done;
    if(!q||!done)return;
    unlockAudio();sfx.tap();
    this.done=null;this.selected=null;
    this.card.hidden=this.hint.hidden=this.area.hidden=true;
    done(q);
  }
}

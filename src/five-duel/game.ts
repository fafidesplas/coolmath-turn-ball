import {strips,tempo,buzzerThree,sample,movePanel,highlightMove,shotCut,type Tempo,type PanelKind} from './cinema';
import { sfx } from '../audio';
import { pxsfx as fx } from '../pixel/pxsfx';
import { releaseIndex, tagLen } from '../pixel/sprites';
import type {MapView} from './defense';
import {Callout} from './callout';
import { Court } from './court';
import { View } from './view';
import { dunkPose, shotPose } from './finish';
import type { Guide, Preview } from './guides';
import {beatGuard} from './feedback';
import { setupCloseup } from './closeup';
import { arc, ease, movement, range } from './motion';
import { stance, takeoff, type FinishResult } from './reads';
import { camera, center, depth, half, scale, middle, lanes, outlets, outletSide, runLane, spread, up } from './geometry';
import { liveBall, type Break,type Result, type Change, type Defense, type Response } from './match';
import {N,RUDY,JAX,roster} from './team';
import { KAI, FINN, DUKE, defenders, dist, mix, pt, rim, spot, unit,
  type Move, type Point, type Shot, type State } from './plays';

const loop=(tag:string, seconds:number, delay=.077)=>(seconds/delay)%tagLen(tag);

export class Game {
  private court: Court;
  readonly callout:Callout;
  readonly view:View;
  private panel: ReturnType<typeof setupCloseup>;
  private rules: HTMLDialogElement;
  private banner: HTMLElement;
  private moment?:{cue:Tempo,age:number};
  private hornPlayed=false;
  private spotlight(ids:number[],cue:Tempo){
    this.moment={age:0,cue};
    this.court.focus=tempo[cue].light?{ids,strength:0}:undefined;
  }
  private clearMoment(){
    this.court.focus=undefined;
    this.moment=undefined;
    this.panel.close();
  }
  // No cinematic time or lighting can spill into the next decision.
  decision(){
    if(!this.moment)return;
    this.clearMoment();
    this.court.draw();
  }
  private advance(frame:number){
    const m=this.moment;
    if(!m)return frame;
    if(this.court.reduced){this.clearMoment();return frame}
    m.age+=frame;
    const step=sample(m.cue,m.age,frame);
    if(this.court.focus)this.court.focus.strength=step.light;
    this.panel.seek(step.progress);
    if(step.progress>=1)this.clearMoment();
    return step.dt;
  }
  private offBall?: (t:number)=>void;
  constructor(root:HTMLElement) {
    this.court=new Court(root.querySelector('#wood')!);
    this.view=new View(root,this.court);
    this.callout=new Callout(root,this.court,this.view);
    this.panel=setupCloseup(root);
    this.rules=root.querySelector('#guide')!;
    this.banner=root.querySelector('#banner')!;
  }

  defenseView(map?:MapView){
    this.court.map=map;
    this.court.draw();
  }
  handler(){
    const c=this.court,v=c.players[c.carrier];
    if(!v)return;
    const p=c.project(v.p);
    return pt(p.x-c.scroll,p.y);
  }
  plan(guide?:Guide){
    return guide&&this.court.plan(guide);
  }
  preview(guide?:Preview) {
    const c=this.court;
    if(!guide&&!c.guide)return;
    c.guide=guide;
    c.draw();
  }

  // There is no simulation clock while choosing. Keep the actual last frame
  // (stride, hand, ball, defender and all) until a new movement is committed.
  private animate(seconds:number, update:(t:number)=>void, brake=false) {
    const c=this.court;
    return new Promise<void>((resolve,reject)=>{
      let elapsed=0, last=performance.now();
      const step=(now:number)=>{
        if(this.replay?.aborted){reject(this.replay.reason);return;}
        const frame=Math.max(0,Math.min(.045,(now-last)/1000));
        last=now;
        if(!this.rules.open && !document.hidden) {
          const dt=this.advance(frame);
          elapsed+=dt;
          c.time+=dt;
          this.onFrame?.(dt);
          const u=unit(elapsed/seconds);
          const t=brake && !c.reduced ? u+.62*u**4*(1-u) : u;
          this.offBall?.(c.time);
          update(t);
          c.draw();
          this.view.follow(frame);
          this.callout.track();
          if(u>=1){ resolve(); return; }
        }
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
  }
  private travel(i:number,p:Point,prev:Point,time:number) {
    const c=this.court;
    if(dist(prev,p)<.005) { c.atRest(i,p); return; }
    const fast=dist(prev,p)>.15;
    const tag=i===c.carrier?(fast?'Sprint_Ball':'Run_Ball'):i>=N && !fast?'Slide':fast?'Sprint':'Run';
    const left=Math.abs(prev.y-p.y)<.01?(i<N?c.away:!c.away):c.flip(prev,p);
    c.pose(i,p,tag,loop(tag,time+i*.18),left);
  }
  private defense(s:State, progress:number) {
    for(const i of defenders){
      const {move,at}=stance(s,i);
      const c=this.court,p=c.players[i].p,left=c.flip(p,at);
      if(move==='block')c.pose(i,p,'Block_1',progress*2.9,left);
      else if(move==='reach')c.pose(i,p,'Steal',progress*3.8,left);
      else if(move==='close')c.pose(i,p,'Slide',progress*3.8,left);
      else c.pose(i,p,'Idle_2',i%4,left);
    }
  }
  // Only game animations advance the clock. Opening the rules, hiding the
  // tab or considering a choice does not consume any playing time.
  replay?:AbortSignal;
  onFrame?: (dt:number)=>void;
  prepare(team:number){
    this.hornPlayed=false;
    const c=this.court;
    this.clearMoment();
    this.callout.clear();
    this.offBall=undefined;
    this.banner.classList.remove('show');
    c.stride=undefined;
    c.attack(false);
    c.uniform(team);
    c.scroll=camera(.5,false);
    c.carrier=-1;
    const points=[pt(5.15,17.5),pt(1.95,16.61),pt(7.5,14.59),pt(12.86,19.65),pt(4.06,19.1),
      pt(5.15,10.5),pt(1.95,11.39),pt(7.5,13.41),pt(12.86,8.35),pt(4.06,8.9)];
    points.forEach((p,i)=>c.atRest(i,p));
    c.ball=pt(middle,center-16);
    c.draw();
    this.view.center();
  }
  async jumpBall(away:boolean,announce:()=>void){
    const c=this.court;
    const pivot=away?DUKE+N:DUKE,receiver=away?N:KAI;
    const tip=pt(middle+(away?2:-2),center-55);
    const toss=arc(c.ball,tip,13);
    const guard=c.players[receiver].p,catchAt=pt(6.23,away?10.95:17.05);
    const catchBall=arc(tip,c.palm(catchAt,'Idle_Ball_2',0,away),5);
    const start=c.players.map(v=>v.p);
    sfx.whistle();
    this.showBanner('Jump ball','#ffdb71');
    await this.animate(.62,()=>{});
    this.banner.classList.remove('show');
    let touch=false;
    await this.animate(1.48,t=>{
      for(const i of [DUKE,DUKE+N]){
        const u=range(t,.13+(i===pivot?0:.062),.89);
        const p=start[i],height=(i===pivot?.84:.43)*Math.sin(Math.PI*u);
        if(u<.36)c.pose(i,p,'Jump',u/.36*7,i===DUKE+N);
        else c.pose(i,p,'Block_1',range(u,.36)*7.9,i===DUKE+N,height);
      }
      if(t<.59)c.ball=toss(t/.59);
      else {
        if(!touch){
          touch=true;fx.thud();announce();
        }
        c.ball=catchBall(range(t,.59));
        const at=(u:number)=>mix(guard,catchAt,ease(range(u,.55)));
        this.travel(receiver,at(t),at(t-.03),t);
      }
    });
    c.carrier=receiver;
    c.pose(receiver,catchAt,'Idle_Ball_2',0,away);
    c.attack(away);
    fx.dribble();
    await this.animate(.28,()=>{});
  }
  async takeCourt(s:State,away:boolean,restart:boolean) {
    const c=this.court;
    if(restart){
      this.clearMoment();
      c.attack(away);
      c.scroll=camera(.5,away);
      c.carrier=KAI;
      lanes(false,s.p[FINN].x<rim.x).forEach((p,i)=>c.atRest(i,p));
      sfx.whistle();
    }
    const from=c.players.map(v=>v.p),to=spread(s.p);
    await this.animate(1.56,t=>{
      c.scroll=camera(.5+ease(t)*.5,away);
      to.forEach((p,i)=>{
        const u=range(t,i*.018);
        const pos=mix(from[i],p,ease(u));
        c.pose(i,pos,i===KAI?'Sprint_Ball':'Sprint',loop('Sprint',c.time+i*.14),away);
      });
    },true);
    to.forEach((p,i)=>c.atRest(i,p));
    this.defense(s,1);
    c.draw();
  }
  async horn(text:string,won?:boolean) {
    this.callout.clear();
    this.clearMoment();
    this.showBanner(text,'#ffdb71');
    if(!this.hornPlayed)sfx.buzzer();
    this.hornPlayed=false;
    await this.animate(.78,()=>{});
    if(won!==undefined){
      if(won){fx.crowd(.95);sfx.good();}else sfx.bad();
      await this.animate(.55,()=>{});
    }
    this.banner.classList.remove('show');
  }
  async cross(away:boolean,change:Change,initial:Break,lead:boolean,setup:(way:Break,wing:number)=>State,
      decide?:(p:Point[])=>Promise<{way:Break,result:Result}>) {
    const c=this.court;
    c.attack(away);
    this.clearMoment();
    const live=liveBall(change.cause);
    const start=c.players.map(v=>v.p),wing=outletSide(start);
    const mid=outlets(start,lead,wing===1);
    // A live recovery stays in the hands of its actual winner. After a
    // basket the inbounder first has to collect the loose ball.
    if(!live){
      const owner=change.owner,from=c.players.map(v=>v.p);
      const target=pt(7.5,26.95);
      const pickup=arc(c.ball,c.palm(target,'Idle_Ball_2',0,away),5);
      const duration=Math.max(.4,dist(from[owner],target)*.10);
      await this.animate(duration,t=>{
        from.forEach((v,i)=>{
          const to=i===owner?target:mix(v,mid[i],.17);
          const at=(u:number)=>mix(v,to,ease(unit(u)));
          this.travel(i,at(t),at(t-.035),t);
        });
        c.ball=pickup(t);
      });
      c.carrier=owner;
      c.atRest(owner,target);
    }
    const leg=async(dest:Point[],receiver:number,second:boolean)=>{
      const from=c.players.map(v=>v.p),passer=c.carrier;
      const send=passer!==receiver;
      const duration=(live?1.14:1.04)+(second?0:.08);
      const at=(id:number,u:number)=>runLane(from[id],dest[id],u,!second||!!decide,second||!!decide);
      const release=second?.14:.18,catchAt=second?.78:.7;
      const left=c.flip(at(passer,release),at(receiver,catchAt));
      const flight=arc(c.palm(at(passer,release),'Jab',3,left),
        c.palm(at(receiver,catchAt),'Sprint_Ball',0,away),second?28:13);
      let readPending=second&&!!decide;
      await this.animate(duration,t=>{
        if(readPending&&t>=.66){this.callout.resolve();readPending=false;}
        const progress=decide?ease(t):t;
        c.scroll=camera((Number(second)+progress)*.5,away);
        if(send){
          if(t>=release && c.carrier===passer){c.carrier=-1;sfx.pass();}
          if(t>=catchAt){c.carrier=receiver;c.trail=null;}
          if(c.carrier<0)c.fly(flight,range(t,release,catchAt),'pass');
        }
        dest.forEach((_,i)=>{
          const v=at(i,t),prev=at(i,t-.025);
          const tag=i===c.carrier?'Sprint_Ball':'Sprint';
          const facing=Math.abs(v.y-prev.y)<.004?away:c.flip(prev,v);
          const clock=send && i===receiver && t>=catchAt?(t-catchAt)*duration:c.time+.12*i;
          c.pose(i,v,tag,loop(tag,clock,.073),facing);
        });
        if(send && t<release)c.pose(passer,at(passer,t),'Jab',t/release*3.99,left);
      });
    };
    await leg(mid,KAI,false);
    const choice=decide?await decide(mid.map(p=>{const v=c.project(p);return pt(v.x-c.scroll,v.y);})):undefined;
    const way=choice?.way??initial;
    const state=setup(way,wing),end=spread(state.p);
    fx.dribble();
    // A failed push becomes 'set'. Use the resolved play, not the
    // resulting formation, to decide whether the defense read it.
    if(choice?.result.move && highlightMove(choice.result.move.kind,choice.result.matched,state.edge)){
      if(way==='outlet')this.actionPanel('pass',KAI,state.h,'touch',c.flip(mid[KAI],end[state.h]));
      else if(state.edge<0)this.actionPanel('stop',KAI,KAI+N);
      else this.actionPanel(way==='push'?'sprint':'drive',KAI,KAI+N);
    }
    await leg(end,state.h,true);
    end.forEach((p,i)=>c.atRest(i,p));
    this.defense(state,1);
    c.draw();
    return state;
  }
  async intercept(s:State,pass:boolean,who:number,reveal:()=>void=()=>{}) {
    const c=this.court,from=s.p[s.h],d=who+N;
    const mark=c.players[d].p,target=pass?s.p[who]:from;
    const catchAt=pass?mix(target,from,.29):mix(from,mark,.45);
    const left=c.flip(from,catchAt),face=c.flip(mark,catchAt);
    const path=arc(c.palm(from,'Jab',3,left),c.palm(catchAt,'Idle_Ball_2',0,face),pass?8:0);
    let stripped=false;
    await this.animate(pass?.75:.51,t=>{
      if(t<.32)c.pose(s.h,from,pass?'Jab':'Crossover',t/.32*3.99,left);
      else {
        if(c.carrier===s.h){c.carrier=-1;if(pass)sfx.pass();}
        c.atRest(s.h,from);
        if(pass)c.fly(path,range(t,.32),'pass');
        else c.ball=path(range(t,.32));
      }
      c.pose(d,mix(mark,catchAt,ease(t)),'Steal',t*4,face);
      if(!stripped && t>=(pass?.88:.72)){
        stripped=true;
        this.callout.resolve();
        reveal();sfx.steal();fx.crowd(.63);
        if(!this.actionPanel('steal',d,s.h)){
          this.showBanner('Steal!',c.away?'#5cf1c7':'#ff8e72');
        }
      }
    });
    c.trail=null;c.carrier=d;c.pose(d,catchAt,'Idle_Ball_2',0,face);
    await this.animate(c.reduced?.77:.51,t=>{
      const tag=pass?'Jab':'Crossover';
      c.pose(d,catchAt,tag,Math.min(t*3,2),face);
    });
    this.banner.classList.remove('show');
  }
  async rebound(s:State,owner:number,again?:State) {
    const c=this.court, i=again?RUDY:owner+N;
    const from=c.players.map(v=>v.p);
    const left=again?c.away:!c.away;
    const next=again?spread(again.p):undefined;
    const loose=owner===KAI;
    const target=again?again.p[i]:mix(from[i],spot(s.ball,owner===FINN?3.27:6.16,loose?5.15:3.26),.65);
    const tag=loose?'Idle_Ball_2':'Rebound_1';
    const start=c.ball,hand=c.palm(target,tag,loose?0:1,left);
    const floor=c.project(target);
    const bounce=pt(hand.x+(left?-10:10),floor.y-5);
    const path=arc(start,hand,12);
    const swat=arc(start,bounce,0),collect=arc(bounce,hand,2);
    const duration=Math.max(.56,dist(from[i],target)*.115);
    await this.animate(duration,t=>{
      c.ball=loose?(t<.67?swat(t/.67):collect(range(t,.67))):path(t);
      from.forEach((p,id)=>{
        const q=id===i?target:next?.[id]??p;
        const at=(u:number)=>mix(p,q,ease(unit(u)));
        this.travel(id,at(t),at(t-.034),t);
      });
      if(!loose && t>.78)c.pose(i,mix(from[i],target,ease(t)),tag,0,left);
    });
    c.carrier=i;
    fx.thud();
    this.banner.classList.remove('show');
    await this.animate(.42,t=>c.pose(i,target,tag,loose?0:1+5*t,left));
  }
  private showBanner(text:string,color:string) {
    this.banner.textContent=text;
    this.banner.style.setProperty('--n',String(Math.max(8,text.length)));
    this.banner.style.setProperty('--c',color);
    this.banner.classList.add('show');
  }
  async move(s:State,a:Move,next:State,coverage:Defense,result:Result) {
    const c=this.court, h=s.h, target=next.h;
    const start=c.players.map(v=>v.p);
    const {routes,duration,release,catchAt}=movement({...s,p:start},a,{...next,p:spread(next.p)});
    // The defender commits during the same movement, with no tell before
    // both sides lock in. The coverage runs on the same clock as the pass.
    const d=N+coverage.man,rest=routes[d];
    const focus=coverage.lane==='drive'?routes[h](.61):mix(start[coverage.target],start[h],.25);
    routes[d]=t=>mix(rest(t),focus,.47*Math.sin(Math.PI*t)**2);
    const beaten=beatGuard(a,coverage,next.edge);
    const highlight=highlightMove(a.kind,result.matched,next.edge);
    const signature=result.ability==='Ankle breaker' && !c.away;
    if(signature)this.portrait(h,'Ankle breaker');
    const pass=target!==h, from=s.p[h], to=next.p[target];
    const left=c.flip(from,to), facing=c.away;
    const path=arc(c.palm(from,'Jab',3,left),c.palm(to,'Idle_Ball_2',0,facing),a.kind==='return'?7:12);
    if(a.kind==='look'){
      this.portrait(JAX,'No-look');
      fx.whoosh();
    }
    let plant=false,readPending=true;
    const readAt=pass?catchAt:a.kind==='screen'?.65:beaten?.5:.57;
    if(!pass)fx.dribble();
    await this.animate(duration,t=>{
      const time=t*duration;
      if(pass && t>=release && c.carrier===h) {
        c.carrier=-1; sfx.pass();
        if(highlight&&(a.kind!=='look'||c.away))this.actionPanel('pass',h,target,a.kind==='look'?'move':'touch',left);
      }
      if(pass && t>=catchAt && c.carrier<0){
        c.carrier=target; c.trail=null;
        fx.dribble();
      }
      routes.forEach((run,i)=>this.travel(i,run(t),run(Math.max(0,t-.02)),time));

      if(readPending&&t>=readAt){
        this.callout.resolve();
        if(highlight&&a.kind==='drive'&&!signature){
          const marker=coverage.lane==='drive'?d:h+N;
          this.actionPanel(movePanel(a.kind,next.edge),h,marker,beaten?'finish':'move');
        }
        readPending=false;
      }
      if(result.ability==='Ankle breaker'&&t>.32&&t<.87)c.pose(d,routes[d](t),'Slide',range(t,.32,.87)*4,!c.away);
      if(t>.88){
        this.defense(next,range(t,.88));
        // Plant and show a target hand only when the roll actually freed Duke.
        if((next.phase==='screen'&&next.scheme!=='pack')||(next.phase==='drive'&&next.scheme==='help')){
          c.pose(DUKE,routes[DUKE](t),'Block_1',0,!c.away,-7/up);
        }
      }
      if(pass) {
        if(t<release)c.pose(h,from,'Jab',4*t/release,a.kind==='look'&&t<release*.86?!left:left);
        else if(t<catchAt)c.fly(path,range(t,release,catchAt),a.kind==='look'?'lob':'pass');
        else {
          c.pose(target,to,'Idle_Ball_2',0,facing);
          // The give-and-go freezes just as Kai gathers above the block.
          if(next.phase==='backdoor' && t>.83)c.pose(target,to,'Jump_OneFeet_Ball',range(t,.83)*2.65,facing);
        }
      } else if(a.kind==='screen') {
        if(t>.3 && t<.51)c.pose(DUKE,routes[DUKE](t),'Idle_2',0,!left);
        if(t>=.38 && !plant){
          plant=true;fx.thud();
          if(highlight)this.actionPanel('screen',DUKE,h);
        }
        if(t<.38)c.pose(h,routes[h](t),'Behind_Back',8*t/.38,left);
        if(t>.87)c.pose(h,routes[h](t),'Run_Ball',1,facing);
      } else {
        if(t>.18&&t<.92){
          const at=c.project(routes[h](t)),prev=c.project(routes[h](t-.03));
          c.stride={at,direction:pt(at.x-prev.x,at.y-prev.y),remaining:(.92-t)*duration};
        }else c.stride=undefined;
        if(t<.28)c.pose(h,routes[h](t),'Crossover',8*t/.28,c.flip(from,routes[h](.48)));
        if(t>.36 && !plant){plant=true;fx.squeak();}
        if(t>.85)c.pose(h,routes[h](t),'Sprint_Ball',1+range(t,.85)*1.8,facing);
      }
    },true);
    fx.squeak();
  }
  private actionPanel(kind:PanelKind,i:number,other?:number,cue:Tempo=strips[kind][3],flip?:boolean){
    const c=this.court;
    if(c.reduced)return false;
    const ids=other===undefined?[i]:[i,other];
    const x=ids.reduce((sum,id)=>sum+c.project(c.players[id].p).x,0)/ids.length-c.scroll;
    const reverse=flip??(kind==='steal'?!c.away:c.away);
    this.spotlight(ids,cue);
    this.panel.action(kind,this.view.at(x)<.5,reverse,cue);
    return true;
  }
  private portrait(i:number,title:string){
    const c=this.court;
    if(c.reduced || c.away!==(i>=N))return;
    const p=c.project(c.players[i].p);
    this.spotlight([i],'feature');
    this.panel.show(i%N,roster[i%N].no,title,this.view.at(p.x-c.scroll)<.5,p.y>145);
  }
  // Continue the off-ball action after a read. Wings drift in for the
  // rebound and markers recover toward the paint, then settle onto both feet.
  private boxOut(s:State, except:number[]) {
    const c=this.court,start=c.time;
    const startPos=c.players.map(v=>v.p);
    const ring=spot(s.ball,7.5,2.85);
    const targets=startPos.map((p,i)=>{
      if(except.includes(i))return p;
      const travel=Math.min(1.75,Math.max(0,dist(p,ring)-2.15)*.36);
      const q=mix(p,ring,travel/Math.max(.01,dist(p,ring)));
      const free=startPos.every((r,j)=>i===j || Math.hypot((q.x-r.x)/1.46,(q.y-r.y)/2.03)>.98);
      return free?q:p;
    });
    this.offBall=(now:number)=>{
      startPos.forEach((p,i)=>{
        if(except.includes(i))return;
        const t=unit((now-start-i*.017)/.66);
        const at=(u:number)=>mix(p,targets[i],ease(unit(u)));
        this.travel(i,at(t),at(t-.035),now-start);
      });
    };
  }
  private async shoot(s:State,a:Shot,result:FinishResult,response:Response,cut:ReturnType<typeof shotCut>,onBuzzer?:()=>void) {
    const c=this.court,i=s.h,from=s.p[i],left=c.away;
    const {tag,short,clearance}=shotPose(a);
    const euro=a.signature==='euro',quick=a.signature==='quick';
    const take=takeoff(s,a);
    const index=releaseIndex(tag),ms=quick?.042:euro?.093:short?.078:.069;
    const d=response.defender;
    const contest=response.matched;
    this.boxOut(s,contest?[i,d]:[i]);
    const guarding=c.players[d].p;
    const launch=c.palm(take,tag,index-1,left);
    const flight=arc(launch,c.hoop,clearance);
    const {blocked}=result;
    const end=blocked?.14:1;
    // Invert the projection at the swat. The Block_2 palm peaks about
    // 45 sprite pixels above the feet and six toward the shooter.
    const tip=flight(end),feet=tip.y+45;
    const contact=pt(rim.x+(feet-center)/depth,
      half-(tip.x-middle)*(left?-1:1)/scale(feet)-.25);
    const mark=blocked?contact:mix(guarding,take,contest?.52:.28);
    const face=blocked?!left:c.flip(guarding,take);
    const chase=(t:number)=>{
      if(!blocked)return;
      const at=(u:number)=>mix(guarding,mark,.72*unit(u));
      this.travel(d,at(t),at(t-.024),c.time);
    };
    if(cut==='portrait')this.portrait(i,a.label);
    if(a.signature==='side'){
      fx.squeak();
      await this.animate(.35,t=>{chase(t);c.pose(i,mix(from,take,ease(t)),'Side_Step',t*5.95,left)});
    }else if(euro){
      const plant=spot(s.ball,5.55,Math.max(2.93,from.y-.66));
      const cross=spot(s.ball,7.55,2.95);
      let step=false;
      await this.animate(.58,t=>{
        chase(t);
        if(t<.42)c.pose(i,mix(from,plant,ease(t/.42)),'Side_Step',t/.42*6,left);
        else{
          if(!step){fx.squeak();step=true;}
          c.pose(i,mix(plant,cross,ease(range(t,.42))),'Jump_OneFeet_Ball',range(t,.42)*2.95,left);
        }
      });
    }else if(short && s.phase!=='cut') {
      fx.squeak();
      await this.animate(.14,t=>c.pose(i,mix(from,take,.34*t),'Jump_OneFeet_Ball',1+t*1.98,left));
    }
    const origin=c.players[i].p;
    const gather=0, approach=c.players[d].p;
    await this.animate((index-gather*.7)*ms,t=>{
      c.pose(i,mix(origin,take,t),tag,gather+t*(index-gather-.001),left);
      if(contest){
        const at=(u:number)=>mix(approach,mark,ease(unit(u)));
        if(t<.48)this.travel(d,at(t),at(t-.03),c.time);
        else c.pose(d,at(t),'Block_2',range(t,.48)*2,face);
      }
    });
    c.carrier=-1;
    if(cut==='contest')this.actionPanel('contest',i,d);
    else if(cut==='shot')this.actionPanel('shot',i);
    fx.whoosh();
    const duration=(quick?.36:.46)+dist(take,rim)*.05;
    let sounded=false;
    await this.animate(duration*end,t=>{
      // End the launch cut before the descent. A last-second three alone
      // stretches the flight, with the whole court at normal brightness.
      if(onBuzzer&&!sounded&&t>=.60){
        sounded=true;
        this.clearMoment();
        onBuzzer();
        sfx.buzzer();
        this.hornPlayed=true;
        if(!c.reduced)this.spotlight([], 'suspense');
      }else if(!sounded&&this.moment&&t>=.74)this.clearMoment();
      const time=t*duration*end;
      c.pose(i,take,tag,index+time/ms,left);
      if(contest)c.pose(d,mark,'Block_2',blocked?2+t:2+time/.068,face);
      c.fly(flight,t*end,'shot');
    });
    c.trail=null;

  }
  private async finishInside(s:State,a:Shot,result:FinishResult,response:Response,cut:ReturnType<typeof shotCut>,ability?:string) {
    const make=!!result.points;
    const c=this.court,h=s.h,i=a.kind==='dunk'?h:DUKE;
    const lob=a.kind==='lob',power=a.signature==='power', pass=i!==h;
    const side=s.p[i].x<rim.x?-1:1, left=c.away;
    const start=s.p[i], take=pt(rim.x+side*1.24,2.52);
    const jump='Jump_TwoFeet_Ball';
    const d=response.defender,guarding=c.players[d].p;
    this.boxOut(s,response.matched?[h,i,d]:[h,i]);
    if(pass) {
      const high=lob||s.phase==='cut';
      const wind=high?'Free_Throw':'Jab', count=high?releaseIndex(wind):4;
      const toLeft=c.flip(s.p[h],take);
      await this.animate(count*.052,t=>c.pose(h,s.p[h],wind,(count-.001)*t,toLeft));
      const begin=c.palm(s.p[h],wind,count-1,toLeft);
      const catchFrame=lob?tagLen(jump)-1:0;
      const receive=c.palm(take,jump,catchFrame,left);
      const end=make||result.blocked ? receive : pt(receive.x-side*24,receive.y-14);
      const flight=arc(begin,end,lob?22:5);
      // Show the contest alongside the receiver rather than inside his sprite.
      const block=pt(take.x-side*.86,take.y+.84);
      c.carrier=-1;
      if(lob)fx.whoosh();else sfx.pass();
      if(cut==='lostLob')this.actionPanel('pass',h,i);
      let rising=false;
      await this.animate(lob?.72:.52,t=>{
        const q=mix(start,take,ease(unit(t*1.22)));
        c.fly(flight,t,lob?'lob':'pass');
        c.atRest(h,s.p[h]);
        if(t<.59)this.travel(i,q,mix(start,take,ease(unit((t-.02)*1.22))),t*.72);
        else {
          if(!rising){
            rising=true;fx.squeak();
            if(lob&&cut==='portrait')this.portrait(i,ability??(power?'Power dunk':'Alley-oop'));
            else if(lob&&cut==='dunk')this.actionPanel('dunk',i);
          }
          c.pose(i,q,jump,range(t,.59)*(catchFrame+.95),left);
        }
        if(response.matched)c.pose(d,mix(guarding,block,ease(t)),lob?'Block_3':'Steal',range(t,.57)*3,c.flip(block,take));
      });
      c.trail=null;
      if(!make&&!result.blocked)return;
      c.carrier=i;
    }
    if(!lob) {
      if(cut==='portrait')this.portrait(i,power?'Power dunk':'Slam');
      else if(cut==='dunk')this.actionPanel('dunk',i);
      fx.squeak();
      const gather=c.players[i].p;
      await this.animate(.34,t=>{
        c.pose(i,mix(gather,take,ease(t)),jump,6*t,left);
        if(response.matched)c.pose(d,mix(guarding,take,.67*ease(t)),'Block_3',3*t,c.flip(guarding,take));
      });
    }
    if(result.blocked){
      c.carrier=-1;
      const block=c.players[d].p;
      const deflect=arc(c.palm(take,jump,tagLen(jump)-1,left),c.project(mix(take,block,.45),1.75),3);
      await this.animate(.23,t=>{
        c.pose(d,block,'Block_3',3+3*t,c.flip(block,take));
        c.ball=deflect(t);
      });
      return;
    }
    const {tag,flip,contact,lift}=dunkPose(s.phase,a.kind,c.away);
    const release=releaseIndex(tag);
    // Keep facing the basket. Connect the high gather to the wind-up,
    // then draw the missing swing between the last held and first empty frame.
    const wind=mix(take,contact,.84),peak=lift*.98;
    const windUp=arc(c.palm(take,jump,tagLen(jump)-1,flip),
      c.palm(mix(take,wind,.3),tag,0,flip,Math.sin(.3*Math.PI/2)*peak),2);
    c.carrier=-1;
    await this.animate(.22,t=>{
      c.pose(i,mix(take,wind,t),tag,t*(release-.001),flip,Math.sin(t*Math.PI/2)*peak);
      if(response.matched){
        const defender=c.players[d];
        c.pose(d,defender.p,'Block_3',3+4*t,defender.flip);
      }
      if(t<.3)c.ball=windUp(t/.3);
      else c.carrier=i;
    });
    this.clearMoment();
    const target=make?c.hoop:pt(c.hoop.x+(left?8:-8),c.hoop.y-6);
    const swing=arc(c.palm(wind,tag,release-1,flip,peak),target,7);
    c.carrier=-1;
    await this.animate(.10,t=>{
      c.pose(i,mix(wind,contact,t),tag,t<.4?release-1:release,flip,peak+(lift-peak)*t);
      c.fly(swing,t,'shot');
    });
    c.trail=null;
  }
  async finish(s:State,a:Shot,report:(r:FinishResult)=>void,match:{response:Response;lastShot:boolean;ability?:string;onBuzzer?:()=>void}) {
    const result=match.response.result;
    const make=!!result.points, blocked=result.blocked;
    const slam=a.kind==='lob'||a.kind==='dunk';
    const cut=shotCut(a,match.response,this.court.away);
    if(slam)await this.finishInside(s,a,result,match.response,cut,match.ability);
    else await this.shoot(s,a,result,match.response,cut,
      buzzerThree(a,match.response,match.lastShot)?match.onBuzzer:undefined);
    this.clearMoment();
    this.offBall=undefined;
    const c=this.court,from=c.ball;
    const i=slam && a.kind!=='dunk'?DUKE:s.h;
    const landing=c.players[i],lift=landing.lift,place=landing.p;
    const name=match.ability??a.label;
    if(make) {
      if(slam)fx.slam();
      sfx.swish();fx.crowd(slam?.95:.64);
      c.net=0;c.impact=slam?'dunk':'swish';
      c.draw();
    } else {
      if(blocked)fx.thud();else if(!slam||a.kind==='dunk')sfx.rim();
      fx.ooh();
    }
    report(result);
    const text=make?(a.signature||slam?name:a.points===3?'Splash':'Bucket')+' +'+a.points:blocked?(match.ability??'Blocked!'):a.kind==='lob'?'Out of reach':'Off the rim';
    const good=c.away?!make:make;
    const bubble=this.callout.resolve();
    if(cut==='block')this.actionPanel('block',match.response.defender,i);
    else if(cut==='miss')this.actionPanel('miss',i);
    if(!bubble && cut && (c.reduced||cut==='lostLob'))this.showBanner(text,good?slam?'#ffce54':'#5cf1c7':'#ff8e72');
    if(blocked && !c.reduced){
      // Stay with the contest through the swat. Move the ball away from
      // the rim while both jumpers finish their own landing frames.
      const d=match.response.defender;
      const origin=c.ball,down=pt(origin.x+(c.away?34:-34),origin.y+23);
      const deflection=arc(origin,down,7);
      const shooter=shotPose(a).tag;
      const marker=c.players[d],guard=marker.flip;
      const base=releaseIndex(shooter);
      await this.animate(.38,t=>{
        c.ball=deflection(t);
        if(!slam){
          c.pose(i,place,shooter,base+1+t*5,c.away);
          c.pose(d,marker.p,'Block_2',3+range(t,.18)*5,guard);
        }else if(t>.42){
          c.atRest(i,place);c.atRest(d,marker.p);
        }
      });
      c.players.forEach((v,id)=>c.atRest(id,v.p));
      if(match.lastShot)this.banner.classList.remove('show');
      return result;
    }
    if(!make && !slam){
      c.players.forEach((v,id)=>c.atRest(id,v.p));
      if(match.lastShot){
        // No rebound animation follows the last attempt. Let the ball
        // fall and the result read before the horn replaces its banner.
        const end=c.project(spot(s.ball,5.7,3.54));
        const bounce=arc(c.ball,pt(end.x,end.y-5),blocked?3:12);
        await this.animate(.62,t=>{c.ball=bounce(t);});
        this.banner.classList.remove('show');
      }
      return result;
    }
    const floor=c.project(make?rim:spot(s.ball,4.85,4.05));
    const fall=arc(from,pt(floor.x,floor.y-5),make?0:10);
    const dunk=slam&&!blocked&&(make||a.kind==='dunk')?dunkPose(s.phase,a.kind,c.away):undefined;
    await this.animate(1.05,t=>{
      c.net=t;
      const k=range(t,0,.4);
      c.ball=fall(k);
      if(t>.4){
        c.ball.y-=Math.abs(Math.sin((t-.4)*Math.PI*3.33))*23*(1-t);
        c.ball.x+=(make?(c.away?-1:1)*12:(floor.x-c.hoop.x)*.5)*(t-.4);
      }
      if(dunk){
        if(t>.18)c.atRest(match.response.defender,c.players[match.response.defender].p);
        const {tag,flip,hang}=dunk;
        const frame=t*1.05/.08;
        c.pose(i,place,tag,releaseIndex(tag)+frame,flip,lift*(1-ease(unit((frame-hang)/3.7))));
      } else if((blocked || (slam && !make)) && t>.25) {
        c.players.forEach((v,id)=>c.atRest(id,v.p));
      }
    });
    this.banner.classList.remove('show');
    return result;
  }
}

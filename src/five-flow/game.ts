import { sfx } from '../audio';
import { pxsfx as fx } from '../pixel/pxsfx';
import { releaseIndex, tagLen } from '../pixel/sprites';
import { Court } from './court';
import { dunkPose, shotPose } from './finish';
import type { Guide, Preview } from './guides';
import { setupCloseup } from './closeup';
import { arc, ease, movement, range } from './motion';
import { read, resolve, stance, takeoff, type FinishResult } from './reads';
import { camera, center, middle, lanes, outlets, outletSide, runLane, spread, up, W } from './geometry';
import { liveBall, type Break, type Change, type Counter, type Threat, type Response } from './match';
import {N,RUDY,JAX} from './team';
import { KAI, FINN, DUKE, defenders, dist, mix, pt, rim, roster, spot, unit,
  type Move, type Point, type Shot, type State } from './plays';

const loop=(tag:string, seconds:number, delay=.077)=>(seconds/delay)%tagLen(tag);

export class Game {
  private court: Court;
  private panel: ReturnType<typeof setupCloseup>;
  private rules: HTMLDialogElement;
  private banner: HTMLElement;
  private offBall?: (t:number)=>void;
  constructor(root:HTMLElement) {
    this.court=new Court(root.querySelector('#wood')!);
    this.panel=setupCloseup(root);
    this.rules=root.querySelector('#guide')!;
    this.banner=root.querySelector('#banner')!;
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
    return new Promise<void>(resolve=>{
      let elapsed=0, last=performance.now();
      const step=(now:number)=>{
        const dt=Math.max(0,Math.min(.045,(now-last)/1000));
        last=now;
        if(!this.rules.open && !document.hidden) {
          elapsed+=dt;
          c.time+=dt;
          this.onFrame?.(dt);
          const u=unit(elapsed/seconds);
          const t=brake && !c.reduced ? u+.62*u**4*(1-u) : u;
          this.offBall?.(c.time);
          update(t);
          c.draw();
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
  private defense(s:State, progress:number, clock=0) {
    for(const i of defenders){
      const {move,at}=stance(s,i);
      const c=this.court,p=c.players[i].p,left=c.flip(p,at);
      if(move==='block')c.pose(i,p,'Block_1',progress*2.9,left);
      else if(move==='reach')c.pose(i,p,'Steal',progress*3.8,left);
      else if(move==='close')c.pose(i,p,'Slide',progress*3.8,left);
      else if(move==='chase')c.pose(i,p,'Sprint',loop('Sprint',clock+i*.06),left);
      else c.pose(i,p,'Idle_2',i%4,left);
    }
  }
  // Only game animations advance the clock. Opening the rules, hiding the
  // tab or considering a choice does not consume any playing time.
  onFrame?: (dt:number)=>void;
  prepare(team:number){
    const c=this.court;
    this.panel.close();
    c.attack(false);
    c.uniform(team);
    c.scroll=camera(.5,false);
    c.carrier=-1;
    const points=[pt(5.15,17.5),pt(1.95,16.61),pt(7.5,14.59),pt(12.86,19.65),pt(4.06,19.1),
      pt(5.15,10.5),pt(1.95,11.39),pt(7.5,13.41),pt(12.86,8.35),pt(4.06,8.9)];
    points.forEach((p,i)=>c.atRest(i,p));
    c.ball=pt(middle,center-16);
    c.draw();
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
        if(!touch){touch=true;fx.thud();announce();}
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
    if(!away)this.defense(s,1);
    c.draw();
  }
  async horn(text:string,won?:boolean) {
    this.panel.close();
    this.showBanner(text,'#ffdb71');
    sfx.buzzer();
    await this.animate(.78,()=>{});
    if(won!==undefined){
      if(won){fx.crowd(.95);sfx.good();}else sfx.bad();
      await this.animate(.55,()=>{});
    }
    this.banner.classList.remove('show');
  }
  async cross(away:boolean,change:Change,initial:Break,lead:boolean,setup:(way:Break,wing:number)=>State,
      decide?:(p:Point[])=>Promise<Break>) {
    const c=this.court;
    c.attack(away);
    this.panel.close();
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
      await this.animate(duration,t=>{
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
    const way=decide?await decide(mid.map(p=>{const v=c.project(p);return pt(v.x-c.scroll,v.y);})):initial;
    const state=setup(way,wing),end=spread(state.p);
    fx.dribble();
    await leg(end,state.h,true);
    end.forEach((p,i)=>c.atRest(i,p));
    if(!away)this.defense(state,1);
    c.draw();
    return state;
  }
  async telegraph(s:State,t:Threat) {
    const c=this.court,i=s.h,p=s.p[i];
    const shot=t.intent==='shot',pass=t.intent==='pass'||t.intent==='cut';
    const target=pass?s.p[t.receiver]:rim;
    const tag=shot?'Jumpshot_2':pass?'Jab':'Crossover';
    await this.animate(.36,u=>{
      c.pose(i,p,tag,ease(u)*(shot?3.5:pass?3.7:2.7),c.flip(p,target));
      if(t.intent==='cut')c.pose(FINN,s.p[FINN],'Sprint',u*2.7,c.flip(s.p[FINN],rim));
      for(const d of defenders)c.pose(d,c.players[d].p,'Idle_2',d%4,c.flip(c.players[d].p,s.p[d-N]));
    },true);
  }
  async commit(s:State,choice:Counter) {
    if(choice==='stay'||choice==='box')return;
    const c=this.court,i=s.h;
    const d=N+(choice==='help'?DUKE:choice==='rotate'?RUDY:i===FINN?JAX:FINN);
    const start=c.players[d].p,ball=s.p[i];
    const dest=choice==='help'?mix(start,ball,.57):choice==='rotate'?mix(start,ball,.71):mix(start,s.p[FINN],.65);
    if(choice==='rotate'&&s.phase==='roll')this.portrait(d,'Chase-down',720);
    fx.squeak();
    await this.animate(choice==='rotate'?.55:.41,t=>{
      c.pose(d,mix(start,dest,ease(t)),choice==='jump'?'Steal':'Sprint',t*4.85,c.flip(start,dest));
      if(choice==='help')c.pose(i,ball,'Jab',t*3.5,c.flip(ball,s.p[DUKE]));
    });
  }
  async intercept(s:State,pass:boolean,who:number) {
    const c=this.court,from=s.p[s.h],d=who+N;
    const mark=c.players[d].p,target=pass?s.p[who]:from;
    const catchAt=pass?mix(target,from,.29):mix(from,mark,.45);
    const left=c.flip(from,catchAt),face=c.flip(mark,catchAt);
    const path=arc(c.palm(from,'Jab',3,left),c.palm(catchAt,'Idle_Ball_2',0,face),pass?8:0);
    await this.animate(pass?.75:.51,t=>{
      if(t<.32)c.pose(s.h,from,pass?'Jab':'Crossover',t/.32*3.99,left);
      else {
        if(c.carrier===s.h){c.carrier=-1;if(pass)sfx.pass();}
        c.atRest(s.h,from);
        if(pass)c.fly(path,range(t,.32),'pass');
        else c.ball=path(range(t,.32));
      }
      c.pose(d,mix(mark,catchAt,ease(t)),'Steal',t*4,face);
    });
    c.trail=null;c.carrier=d;c.pose(d,catchAt,'Idle_Ball_2',0,face);
    sfx.steal();fx.crowd(.63);
    this.portrait(d,'Steal!',640);
    this.showBanner('Steal!','#5cf1c7');
    await this.animate(.77,()=>{});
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
  async move(s:State,a:Move,next:State) {
    const c=this.court, h=s.h, target=next.h;
    const start=c.players.map(v=>v.p);
    const {routes,duration,release,catchAt}=movement({...s,p:start},a,{...next,p:spread(next.p)});
    const pass=target!==h, from=s.p[h], to=next.p[target];
    const left=c.flip(from,to), facing=c.away;
    const path=arc(c.palm(from,'Jab',3,left),c.palm(to,'Idle_Ball_2',0,facing),a.kind==='return'?7:12);
    if(a.kind==='look'){
      this.portrait(JAX,'No-look',735);
      fx.whoosh();
    }
    let plant=false;
    if(!pass)fx.dribble();
    await this.animate(duration,t=>{
      const time=t*duration;
      if(pass && t>=release && c.carrier===h) {
        c.carrier=-1; sfx.pass();
      }
      if(pass && t>=catchAt && c.carrier<0){
        c.carrier=target; c.trail=null;
        fx.dribble();
      }
      routes.forEach((run,i)=>this.travel(i,run(t),run(Math.max(0,t-.02)),time));

      if(!c.away && t>.88){
        this.defense(next,range(t,.88),time);
        // Plant and show a target hand only when the roll actually freed Duke.
        if((next.phase==='screen'&&next.scheme!=='pack')||(next.phase==='drive'&&next.scheme==='help')){
          c.pose(DUKE,routes[DUKE](t),'Block_1',0,true,-7/up);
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
        if(t>=.38 && !plant){plant=true;fx.thud();}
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
  private portrait(i:number,title:string,ms:number) {
    const c=this.court;
    if(c.reduced || c.away!==(i>=N))return;
    const p=c.project(c.players[i].p);
    this.panel.show(i%N,roster[i%N].no,title,p.x-c.scroll<W/2,p.y>145,ms);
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
  private async shoot(s:State,a:Shot,result:FinishResult,response?:Response) {
    const c=this.court,i=s.h,from=s.p[i],left=c.away;
    const {tag,short,clearance}=shotPose(a);
    const euro=a.signature==='euro',quick=a.signature==='quick';
    const take=takeoff(s,a);
    const index=releaseIndex(tag),ms=quick?.042:euro?.093:short?.078:.069;
    const info=read(s,a),d=response?.defender??info.defender;
    const contest=response?.matched??(info.pressure!=='Open');
    this.boxOut(s,contest?[i,d]:[i]);
    const guarding=c.players[d].p;
    const mark=mix(guarding,take,response?.matched?.52:.28);
    if(a.signature==='float'||a.signature==='pull')this.portrait(i,a.label,720);
    if(a.signature==='putback')this.portrait(i,'Putback',660);
    if(a.points===3&&a.signature!=='side')this.portrait(i,quick?'Quick 3':'Three!',690);
    if(a.signature==='side'){
      this.portrait(i,'Side step 3',730);
      fx.squeak();
      await this.animate(.35,t=>c.pose(i,mix(from,take,ease(t)),'Side_Step',t*5.95,left));
    }else if(euro){
      this.portrait(i,'Euro step',750);
      const plant=spot(s.ball,5.55,Math.max(2.93,from.y-.66));
      const cross=spot(s.ball,7.55,2.95);
      let step=false;
      await this.animate(.58,t=>{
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
    const gather=response?.gather && tag==='Jumpshot_2'?3:0;
    await this.animate((index-gather*.7)*ms,t=>{
      c.pose(i,mix(origin,take,t),tag,gather+t*(index-gather-.001),left);
      if(contest && t>.25)c.pose(d,mix(guarding,mark,range(t,.25)),'Block_2',range(t,.25)*2,c.flip(guarding,take));
    });
    const launch=c.palm(take,tag,index-1,left);
    const {blocked}=result;
    const flight=arc(launch,c.hoop,clearance);
    c.carrier=-1;
    fx.whoosh();
    const duration=(quick?.36:.46)+dist(take,rim)*.05;
    const end=blocked?.14:1;
    await this.animate(duration*end,t=>{
      const time=t*duration*end;
      c.pose(i,take,tag,index+time/ms,left);
      if(contest)c.pose(d,mark,'Block_2',2+time/.068,c.flip(guarding,take));
      c.fly(flight,t*end,'shot');
    });
    c.trail=null;

  }
  private async finishInside(s:State,a:Shot,result:FinishResult) {
    const make=!!result.points;
    const c=this.court,h=s.h,i=a.kind==='dunk'?h:DUKE;
    const lob=a.kind==='lob',power=a.signature==='power', pass=i!==h;
    const side=s.p[i].x<rim.x?-1:1, left=c.away;
    const start=s.p[i], take=pt(rim.x+side*1.24,2.52);
    const jump='Jump_TwoFeet_Ball';
    const d=read(s,a).defender,guarding=c.players[d].p;
    this.boxOut(s,result.blocked?[h,i,d]:[h,i]);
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
      const block=mix(guarding,take,.68);
      c.carrier=-1;
      if(lob)fx.whoosh();else sfx.pass();
      let rising=false;
      await this.animate(lob?.72:.52,t=>{
        const q=mix(start,take,ease(unit(t*1.22)));
        c.fly(flight,t,lob?'lob':'pass');
        c.atRest(h,s.p[h]);
        if(t<.59)this.travel(i,q,mix(start,take,ease(unit((t-.02)*1.22))),t*.72);
        else {
          if(!rising) {rising=true;fx.squeak();if(lob)this.portrait(i,power?'Power dunk':'Alley-oop',735);}
          c.pose(i,q,jump,range(t,.59)*(catchFrame+.95),left);
        }
        if(result.blocked)c.pose(d,mix(guarding,block,ease(t)),lob?'Block_3':'Steal',range(t,.57)*3,c.flip(guarding,take));
      });
      c.trail=null;
      if(!make)return;
      c.carrier=i;
    }
    if(!lob) {
      this.portrait(i,power?'Power dunk':'Slam',720);fx.squeak();
      const gather=c.players[i].p;
      await this.animate(.34,t=>c.pose(i,mix(gather,take,ease(t)),jump,6*t,left));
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
      if(t<.3)c.ball=windUp(t/.3);
      else c.carrier=i;
    });
    const target=make?c.hoop:pt(c.hoop.x+(left?8:-8),c.hoop.y-6);
    const swing=arc(c.palm(wind,tag,release-1,flip,peak),target,7);
    c.carrier=-1;
    await this.animate(.10,t=>{
      c.pose(i,mix(wind,contact,t),tag,t<.4?release-1:release,flip,peak+(lift-peak)*t);
      c.fly(swing,t,'shot');
    });
    c.trail=null;
  }
  async finish(s:State,a:Shot,report:(r:FinishResult)=>void,match:{response?:Response;lastShot:boolean;assist:number;roll?:number}) {
    const result=match.response?.result??resolve(s,a,match.roll??Math.random(),match.assist);
    const make=!!result.points, blocked=result.blocked;
    const slam=a.kind==='lob'||a.kind==='dunk';
    if(slam)await this.finishInside(s,a,result);
    else await this.shoot(s,a,result,match.response);
    this.offBall=undefined;
    const c=this.court,from=c.ball;
    const i=slam && a.kind!=='dunk'?DUKE:s.h;
    const landing=c.players[i],lift=landing.lift,place=landing.p;
    const name=a.label;
    if(make) {
      if(slam)fx.slam();
      sfx.swish();fx.crowd(slam?.95:.64);
      c.net=0;c.impact=slam?'dunk':'swish';
      c.draw();
      if(slam && !c.reduced)await this.animate(.095,()=>{});
    } else {
      if(blocked)fx.thud();else if(!slam||a.kind==='dunk')sfx.rim();
      fx.ooh();
    }
    report(result);
    const text=make?(a.signature||slam?name:a.points===3?'Splash':'Bucket')+' +'+a.points:a.kind==='lob'?'Out of reach':blocked?'Blocked!':'Off the rim';
    const good=c.away?!make:make;
    this.showBanner(text,good?slam?'#ffce54':'#5cf1c7':'#ff8e72');
    if(!make && !slam){
      if(blocked && match.response&&s.phase!=='roll')this.portrait(match.response.defender,'Block!',640);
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
    const dunk=slam&&(make||a.kind==='dunk')?dunkPose(s.phase,a.kind,c.away):undefined;
    await this.animate(1.05,t=>{
      c.net=t;
      const k=range(t,0,.4);
      c.ball=fall(k);
      if(t>.4){
        c.ball.y-=Math.abs(Math.sin((t-.4)*Math.PI*3.33))*23*(1-t);
        c.ball.x+=(make?(c.away?-1:1)*12:(floor.x-c.hoop.x)*.5)*(t-.4);
      }
      if(dunk){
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

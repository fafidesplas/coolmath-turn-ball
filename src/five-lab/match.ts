import { LineCurve3, QuadraticBezierCurve3, Vector3 } from 'three';
import { A, FEET, releaseIndex, tagLen } from '../pixel/sprites';
import { w3, COURT_W, COURT_H, ArcCurve, RIM } from '../pixel/court';
import { sfx } from '../audio';
import { pxsfx as fx } from '../pixel/pxsfx';
import { PixelWorld, project, type PixelLook, type PixelPose } from './world';
import { movement } from './movement';
import { widthPx } from './front';
import { setupCloseup } from './closeup';
import { clamp, dist, mix, pt, rim, roles, SF, C, rebound, stopped, type Point, type Play, type State } from './rules';

const kits=[
  {jersey:'#fff5e3',shade:'#bfb1a5',stripe:'#ff6c29',stripe2:'#211835',band:null},
  {jersey:'#18455a',shade:'#142439',stripe:'#3bb8a4',stripe2:null,band:'#e1fff9'},
];
export const looks:PixelLook[]=[
  ['#c98a5a','#2e222f',1],['#e0b090','#713726',4],['#915236','#201627',3],['#f0b68a','#ca4822',2],['#5a3825','#1b1029',-1],
  ['#985136','#1c1729',0],['#e9b288','#662b40',3],['#66392d','#211332',2],['#d29163','#462235',1],['#64392e','#342138',4],
].map(([skin,hair,hairStyle],i)=>({skin:String(skin),hair:String(hair),hairStyle:+hairStyle,kit:kits[+(i>=5)],marker:i<5?'home':'away',num:roles[i]?.no??i+10}));

export const vec=(p:Point,h=0)=>w3(p.x,p.y,h);
const ease=(t:number)=>t*t*(3-2*t);
const unit=(t:number)=>clamp(t,0,1);
const titleGold='#ffd355', mint='#49f0c2', red='#ff8976';
const face=(a:Point,b:Point)=>Math.atan2(b.x-a.x,b.y-a.y);
const upPx=project(0,0).y-project(0,0,1).y;
const poses=[4,36,32,1,67,33,38,2,65,32];

// Palm and ball must meet in screen space, including when a pose is mirrored.
function hand(p:Point, tag:string, frame:number, flip:boolean, lift=0) {
  const box=A.p[`ball:${A.tags[tag][0]+frame}`];
  if(!box)return vec(p,1.3+lift);
  const x=(box[4]+box[2]/2-FEET.x)*(flip?-1:1);
  return w3(p.x+x/widthPx(p.y),p.y,(FEET.y-box[5]-box[3]/2)/upPx+lift);
}
export const shotTag=(q:Play)=>q.name==='Double clutch'?'Double_Clutch':q.name==='Layup'?'Layup':q.pts===3?'Jumpshot_2':'Jumpshot';
export function shotPath(from:Vector3,distance:number) {
  const y=(v:Vector3)=>project(v.x+COURT_W/2,v.z+COURT_H/2,v.y).y;
  const start=y(from),end=y(RIM),peak=Math.max(8,Math.min(start,end)-18-distance*1.35);
  const ctrl=from.clone().lerp(RIM,.5);
  ctrl.y+=(Math.sqrt(Math.max(0,start-peak))+Math.sqrt(Math.max(0,end-peak)))**2/(2*upPx);
  return new QuadraticBezierCurve3(from,ctrl,RIM);
}
export function shotStart(p:Point,q:Play){
  const tag=shotTag(q);
  return hand(p,tag,releaseIndex(tag)-1,p.x>rim.x);
}
// The preview and the played ball share the same hand anchors and arcs.
export function passArc(s:State,q:Play){
  const a=s.p[s.h],b=q.after.p[q.who];
  const from=hand(a,'Jab',3,(b.x<a.x)!==(q.name==='No-look'));
  return new ArcCurve(from,hand(b,'Idle_Ball_2',0,a.x<b.x),q.kind==='cut'?.64:.3);
}
export function dunkPath(s:State,q:Play){
  const i=q.who,a=s.p[i],side=a.x<rim.x?-1:1;
  const take=pt(rim.x+side*1.16,rim.y+1.12);
  const from=hand(s.p[s.h],'Free_Throw',releaseIndex('Free_Throw')-1,take.x<s.p[s.h].x);
  const receiver=hand(take,'Jump_TwoFeet_Ball',tagLen('Jump_TwoFeet_Ball')-1,side>0);
  const arc=new ArcCurve(from,receiver,1.56);
  const tag=i===C?'Dunk_7':i===SF?'Dunk_3':q.pts>3?'Dunk_5':'Dunk_2';
  const index=releaseIndex(tag)-1;
  const end=pt(rim.x,rim.y+.28);
  end.x-=hand(end,tag,index,side<0).x;
  const palm=hand(end,tag,index,side<0);
  const jump=Math.max(0,3.2+(project(end.x,end.y).y-project(rim.x,rim.y).y)/upPx-palm.y);
  return {take,side,receiver,arc,tag,index,end,jump,
    approach:(t:number)=>mix(a,take,ease(unit(t*(q.kind==='lob'?1.23:1)))),
    rise:(t:number)=>mix(take,end,ease(t)),
    lift:(t:number)=>Math.sin(t*Math.PI*.5)*jump};
}
type Motion={length:number; time:number; step:(t:number)=>void; done:()=>void};
type Clip=NonNullable<PixelPose['act']>&{duration:number};
export type Outcome={next?:State; pts:number; result:string; caught?:number; board?:number};
export class Match {
  world:PixelWorld;
  private panel:ReturnType<typeof setupCloseup>;
  private opponent:ReturnType<typeof setupCloseup>;
  private moving:Motion|null=null;
  private clips:(Clip|null)[]=looks.map(()=>null);
  private direction=looks.map(()=>0);
  private lift=looks.map(()=>0);
  private prev=looks.map(()=>pt(0,0));
  private points=looks.map(()=>pt(0,0));
  private carrier=0;
  private loose=new Vector3();
  private stamp:number=performance.now();
  private fade=0;
  private speed=false;
  private current:State|null=null;
  private caption:HTMLElement;
  private rules:HTMLDialogElement;
  private open=new Set<number>();
  private lobs=new Set<number>();
  running=false;
  constructor(root:HTMLElement) {
    this.world=new PixelWorld(root.querySelector('#stage')!,looks);
    const w=this.world;
    w.bare=w.fill=true;
    w.reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
    w.handlerLook={color:'#ff8424',fill:'#ff7a244d',arrow:false};
    this.panel=setupCloseup(root);
    this.opponent=setupCloseup(root,true);
    this.rules=root.querySelector('#rules')!;
    this.caption=root.querySelector('#banner')!;
    w.resize();
    requestAnimationFrame(this.tick);
  }
  accelerate() {
    this.speed=true;
    this.panel.close();this.opponent.close();
  }
  private get effects(){return !this.speed&&!this.world.reduce;}
  private tick=(now:number)=>{
    requestAnimationFrame(this.tick);
    const real=Math.min(.05,(now-this.stamp)*.001);
    this.stamp=now;
    if(!this.running||this.rules.open)return;
    const w=this.world;
    const dt=w.holding?0:real*(this.speed?3:1);
    this.clips.forEach((c,i)=>{if(c && (c.t+=dt)>=c.duration)this.clips[i]=null;});
    const m=this.moving;
    if(m&&dt>0){
      m.time+=dt;
      m.step(unit(m.time/m.length));
      if(m.time>=m.length){this.moving=null;m.done();}
    }
    if(this.fade>0 && (this.fade-=dt)<=0)this.caption.classList.remove('show');
    this.points.forEach((a,i)=>{
      const old=this.prev[i], velocity=dt>0?dist(a,old)/dt:0;
      const moving=velocity>.12;
      if(!this.clips[i]) {
        if(moving)this.direction[i]=face(old,a);
        else this.direction[i]=face(a,i>=5?this.points[i-5]:rim);
      }
      this.prev[i]=a;
      const carry=i===this.carrier;
      w.setPlayer(i,{...a,face:this.direction[i],carry,style:poses[i],moving,run:velocity>3.1,fast:velocity>6.2,
        defending:i>=5,deciding:!!this.current,showNum:false,act:this.clips[i],lift:this.lift[i],daze:false,
        open:this.open.has(i),lob:this.lobs.has(i)},dt);
    });
    if(this.carrier>=0) this.loose=vec(this.points[this.carrier],1.22+this.lift[this.carrier]);
    w.setBall(this.loose,dt*(this.carrier<0?14:3));
    w.setHandler(this.carrier>=0 && this.carrier<5 ? vec(this.points[this.carrier]):null);
    w.render(real);
  };
  private animate(length:number,step:(t:number)=>void=()=>{}) {
    return new Promise<void>(done=>{this.moving={length,time:0,step,done};});
  }
  private clip(i:number,tag:string,ms:number,dir?:number) {
    if(dir!==undefined)this.direction[i]=dir;
    const duration=tagLen(tag)*ms/1000;
    this.clips[i]={tag,t:0,ms,duration};
    return duration;
  }
  private say(word:string,color=titleGold,life=.76) {
    this.caption.innerHTML=`<span class="bn-main" style="--c:${color};--n:${Math.max(8,word.length)}">${word}</span>`;
    this.fade=life;
    this.caption.classList.add('show','finish');
  }
  private portrait(i:number,name:string,duration=630,small=false){
    if(!this.effects)return;
    const p=this.points[i];
    this.panel.show(i,roles[i].no,name,p.x<7.5,small||p.y>6.7,duration);
  }
  private duel(i:number,name:string) {
    if(!this.effects)return;
    this.portrait(i,name,605,true);
    this.opponent.show(5,0,'DEFENSE',this.points[i].x>=7.5,true,560);
  }
  private showPositions(a:Point[],b:Point[],t:number) {
    this.points=a.map((p,i)=>mix(p,b[i],ease(unit(t))));
  }
  private clear() {
    this.clips.fill(null); this.lift.fill(0);
    this.world.clearPreview();this.world.fxClear(); this.world.overview();
    this.caption.classList.remove('show');this.panel.close();this.opponent.close();
    this.speed=false;
  }
  async start(s:State,first:boolean){
    if(first)this.world.refreshLineup();
    this.clear();this.running=true;this.current=null;
    if(!first){
      const start=this.points;
      const from=this.loose.clone();
      this.carrier=-1;
      const flight=new ArcCurve(from,vec(s.p[0],1.28),.75);
      await this.animate(.92,t=>{
        this.showPositions(start,s.p,t);
        this.loose=flight.getPoint(ease(t));
      });
    }
    this.points=s.p.slice();this.prev=s.p.slice();this.carrier=0;
    if(first)sfx.whistle();else fx.dribble();
  }
  decide(s:State,open:number[],lobs:number[]) {
    this.clear();this.current=s;this.carrier=s.h;
    this.points=s.p.slice();this.prev=s.p.slice();
    this.open=new Set(open);this.lobs=new Set(lobs);
  }
  private windUp(i:number,to:Point,lob:boolean,noLook=false){
    const from=this.points[i], tag=lob?'Free_Throw':'Jab',ms=lob?54:51;
    const frame=lob?releaseIndex(tag)-1:3;
    const flip=(to.x<from.x)!==noLook;
    this.clip(i,tag,ms,flip?-Math.PI/2:Math.PI/2);
    return {start:hand(from,tag,frame,flip),duration:(frame+.9)*ms/1000};
  }
  private async pass(s:State,q:Play,ok:boolean):Promise<Outcome>{
    const {h,p}=s, a=p[h],b=q.after.p[q.who];
    const launch=this.windUp(h,b,false,q.name==='No-look');
    await this.animate(launch.duration);
    const defender=[5,6,7,8,9].sort((i,j)=>dist(p[i],mix(a,b,.58))-dist(p[j],mix(a,b,.58)))[0];
    const arc=ok?passArc(s,q):new ArcCurve(launch.start,vec(p[defender],1.72),.32);
    this.carrier=-1; sfx.pass();
    if(this.effects)this.world.ballTrail('wind',false);
    const plan=movement(s,q);
    let received=false;
    await this.animate(ok?plan.duration:.65,t=>{
      if(!ok){this.loose=arc.getPoint(t);return;}
      this.points=plan.tracks.map(r=>r.at(t));
      const k=unit(t/plan.flight);
      if(k<1)this.loose=arc.getPoint(k);
      else if(!received){
        received=true;this.carrier=q.who;
        this.world.ballTrail(null);
        this.clip(q.who,'Idle_Ball_2',50,a.x<b.x?-Math.PI/2:Math.PI/2);
        fx.dribble();if(q.after.chain>1)fx.combo(q.after.chain);
        this.world.puff(b.x,b.y,1,'spark',5);
      }
    });
    this.world.ballTrail(null);
    if(!ok){
      this.carrier=defender;this.clip(defender,'Steal',54);sfx.steal();
      this.say('PICKED OFF',red);await this.animate(.8);
      return {pts:0,result:'Pass intercepted'};
    }
    return {pts:0,next:q.after,result:q.linked?'In sync · catch and shoot':q.name,caught:q.who};
  }
  private async move(s:State,q:Play,ok:boolean):Promise<Outcome>{
    const h=s.h,a=s.p[h],w=this.world,screen=q.kind==='screen',drive=q.kind==='drive';
    const end=ok?q.after:stopped(s,q.after.p[h]);
    if(drive){
      this.duel(h,q.name);sfx.duel();
      this.clip(h,h===SF?'Side_Step':'Crossover',55,face(a,q.after.p[h]));
      await this.animate(.32);
      if(this.effects)w.aura(h,'wind',.51,false);
    }else if(q.kind==='fake')this.clip(h,'Hesi',72);
    const plan=movement(s,ok?q:{...q,after:end});
    let planted=false;
    fx.squeak();
    await this.animate(plan.duration,t=>{
      this.points=plan.tracks.map(r=>r.at(t));
      if(!planted && ((screen && t>=plan.plant) || (q.screener!==undefined && t>=.43))){
        planted=true;
        const screener=q.screener??q.who;
        const spot=this.points[screener];
        if(screen){
          this.clip(h,'Behind_Back',46,face(a,end.p[h]));
          w.hitStop(.05);
        }
        w.puff(spot.x,spot.y,.14,'dust',5);fx.thud();
      }
      if(drive&&!ok)this.points[h]=mix(a,end.p[h],unit(t*2)+.45*Math.sin(Math.PI*t));
    });
    if(!ok) {
      this.say('STOPPED',red,.48);fx.thud();w.hitStop(.055);
      await this.animate(.5);
    }
    const result=!ok?'Stopped · you keep the ball':end.roll>=0?`${roles[end.roll].name} rolls · look for the lob`:
      q.helper>=0?`Help came from ${roles[q.helper].name}’s side`:q.why;
    return {next:end,pts:0,result};
  }
  private async finish(q:Play):Promise<Outcome>{
    const w=this.world, slam=q.kind!=='shot';
    if(slam){ w.kickRim();fx.slam();w.shake=.22; }
    w.rimImpact(slam?q.pts/2:0); w.kickNet();w.hitStop(slam?.088:.045);
    sfx.swish();fx.crowd(slam?.94:.6);
    this.say(`${slam?q.name:q.pts===3?'Splash':'Swish'} +${q.pts}`,slam?titleGold:mint);
    const end=vec(pt(7.5,2.4),.15);
    const i=q.who;
    const elevation=this.lift[i];
    await this.animate(.93,t=>{
      this.lift[i]=elevation*(1-ease(unit(3*t)));
      this.loose=RIM.clone().lerp(end,unit(t*3));
      if(t>1/3)this.loose.y+=Math.abs(Math.sin((t-1/3)*Math.PI*3))*.94*(1-t);
    });
    this.lift[i]=0;w.endCinematic();
    return {pts:q.pts,result:q.name,caught:q.kind==='lob'?q.who:undefined};
  }
  private async miss(s:State,origin:Vector3,blocked=false):Promise<Outcome>{
    const w=this.world;
    if(blocked){fx.thud();w.hitStop(.075);this.say('BLOCK!',red,.5);}
    else {sfx.rim();w.kickRim();}
    fx.ooh();w.shake=.18;
    const battle=rebound(s);
    const {winner,loser,after,win}=battle;
    const start=this.points.slice(), end=after.p;
    const arc=new ArcCurve(origin,vec(end[winner],2.08),.72);
    this.carrier=-1;w.endCinematic();this.lift.fill(0);
    let leap=false;
    await this.animate(.77,t=>{
      this.showPositions(start,end,t);
      this.loose=arc.getPoint(t);
      if(t>.54&&!leap){
        leap=true;
        this.clip(winner,'Rebound_1',63,face(end[winner],end[loser]));
        this.clip(loser,'Rebound_2',64,face(end[loser],end[winner]));
      }
    });
    this.carrier=winner;this.clips[winner]=null;
    fx.thud();w.puff(end[winner].x,end[winner].y,.1,'dust',6);
    this.say(win?'Second chance':'Boxed out',win?mint:red,.69);
    await this.animate(.75);
    return {pts:0,next:win?after:undefined,board:win?winner:undefined,result:win?`${roles[winner].name} grabbed it · 3 new turns`:'Defensive rebound'};
  }
  private async shoot(s:State,q:Play,ok:boolean){
    const w=this.world,h=s.h,p=s.p[h],a=q.via??p;
    const tag=shotTag(q);
    this.portrait(h,q.name,q.via?810:620);
    if(q.via){
      this.clip(h,'Dribbble_3_Left',46);fx.squeak();
      await this.animate(.31,t=>{this.points[h]=mix(p,a,ease(t));});
    } else if(tag==='Layup'||tag==='Double_Clutch'){
      this.clip(h,'Jump_OneFeet_Ball',54,face(p,rim));
      await this.animate(.14);
    }
    const def=q.helper;
    const ms=63, rel=releaseIndex(tag)*ms/1000;
    this.clip(h,tag,ms,a.x>rim.x?-Math.PI/2:Math.PI/2);
    const close=dist(a,s.p[def])<1.78;
    if(close)this.clip(def,'Block_2',66,face(s.p[def],a));
    await this.animate(rel);
    const from=shotStart(a,q);
    this.carrier=-1;
    const path=shotPath(from,dist(a,rim));
    fx.whoosh();
    if(this.effects)w.shotTrail();
    const block=close&&!ok&&Math.random()<.25;
    const tEnd=block?.14:1;
    await this.animate((.49+dist(a,rim)*.052)*tEnd,t=>{this.loose=path.getPoint(t*tEnd);});
    w.ballTrail(null);
    return ok?this.finish(q):this.miss(s,this.loose.clone(),block);
  }
  private async slam(s:State,q:Play,ok:boolean){
    const w=this.world,i=q.who,lob=q.kind==='lob';
    const {take,side,receiver,arc,tag,index,end,jump,approach,rise,lift}=dunkPath(s,q);
    if(lob){
      const launch=this.windUp(s.h,take,true);
      await this.animate(launch.duration);
      this.carrier=-1;fx.whoosh();
      if(this.effects)w.ballTrail('wind',false);
      let rising=false;
      await this.animate(.69,t=>{
        this.loose=arc.getPoint(t);
        this.points[i]=approach(t);
        if(t>.56&&!rising){
          rising=true;this.portrait(i,q.name,640);
          this.clip(i,'Jump_TwoFeet_Ball',56,-side*Math.PI/2);
          fx.squeak();
        }
      });
      w.ballTrail(null);
      if(!ok){this.clip(q.helper,'Block_3',58);return this.miss(s,receiver,true);}
      this.carrier=i;fx.combo(s.chain+1);
    }else{
      this.portrait(i,q.name,620);
      this.clip(i,'Jump_TwoFeet_Ball',51,-side*Math.PI/2);fx.squeak();
      await this.animate(.28,t=>{this.points[i]=approach(t);});
    }
    const ms=111;
    this.clip(i,tag,ms,side*Math.PI/2);
    if(this.effects)w.cinematic(rim.x,rim.y,3.05,1);
    this.clip(q.helper,'Block_1',70,face(s.p[q.helper],rim));
    await this.animate((index+1)*ms/1000,t=>{
      this.points[i]=rise(t);
      this.lift[i]=lift(t);
    });
    this.carrier=-1;
    const drop=new LineCurve3(hand(end,tag,index,side<0,jump),RIM);
    await this.animate(.065,t=>{this.loose=drop.getPoint(t);});
    return this.finish(q);
  }
  async play(s:State,q:Play):Promise<Outcome>{
    this.speed=false;this.current=null;this.world.clearPreview();
    const ok=Math.random()<q.odds;
    switch(q.kind) {
      case 'pass': case 'cut': return this.pass(s,q,ok);
      case 'shot': return this.shoot(s,q,ok);
      case 'lob': case 'dunk': return this.slam(s,q,ok);
      default: return this.move(s,q,ok);
    }
  }
}

import { A, FEET, releaseIndex, atlasImage, drawPiece, tagLen, type Look } from '../pixel/sprites';
import { facing, hoop, project, reverse, up, W, H, length } from './geometry';
import { basketPanel, ballInk, driveLines, type Trail } from './ink';
import {drawDefense,type MapView} from './defense';
import { drawGuide, planGuide, type Guide, type Preview } from './guides';
import { playerStamp, type Stamp } from './stamp';
import { defenders, N, rivals, looksHome } from './team';
import { pt, mix, type Point } from './plays';

const home={jersey:'#fffcf4',shade:'#bcd9cd',stripe:'#065947',stripe2:'#ee7420',band:null};
const away={jersey:'#942246',shade:'#48132c',stripe:'#ff6842',stripe2:null,band:'#fff6da'};
export const looks:Look[]=[
  ...looksHome.map(p=>({skin:p.skin,hair:p.hair,hairStyle:p.style,kit:home})),
  ...['#ae5f3b','#f4bd86','#794131','#d6905b','#663927'].map((skin,i)=>({skin,hair:'#251d35',hairStyle:[3,2,0,1,4][i],kit:away})),
];
type Player = {p:Point; flip:boolean; lift:number; frame:number; stamp?:Stamp};
const round=Math.round;
export class Court {
  private g: CanvasRenderingContext2D;
  // The painted surface and both clocks move together below the sprite layer.
  private surface=document.getElementById('surface')!;
  private lastScroll=-1;
  scroll=0;
  away=false;
  get hoop() {return hoop(this.away);}
  project(p:Point,lift=0) {return project(p,this.away,lift);}
  flip(from:Point,to:Point) {return facing(from,to,this.away);}
  // Positions and the loose ball live in court/world coordinates. Only
  // drawing and touch targets subtract the camera offset.
  palm(p:Point,tag:string,index:number,flip:boolean,lift=0) {
    const box=A.p['ball:'+(A.tags[tag][0]+index)];
    const at=this.project(p,lift);
    return pt(at.x+(box[4]+box[2]/2-FEET.x)*(flip?-1:1), at.y+box[5]+box[3]/2-FEET.y);
  }
  attack(away:boolean) {
    if(this.away!==away){
      // Change playbook roles in place. Jerseys, feet, animation frames,
      // and the live ball all stay on the same pixels as the last frame.
      this.players=[...this.players.slice(N),...this.players.slice(0,N)];
      for(const v of this.players)v.p=reverse(v.p);
      if(this.carrier>=0)this.carrier=(this.carrier+N)%(2*N);
      this.away=away;
    }
    this.impact=null; this.trail=null; this.net=0;
  }
  players: Player[]=looks.map(()=>({p:pt(0,0),frame:0,flip:false,lift:0}));
  carrier=0;
  ball=pt(0,0);
  time=0;
  net=0;
  impact: 'dunk' | 'swish' | null=null;
  trail:Trail|null=null;
  stride?:{at:Point;direction:Point;remaining:number};
  guide?:Preview;
  map?:MapView;
  fly(at:Trail['at'],t:number,kind:Trail['kind']){
    this.ball=at(t);
    this.trail={at,t,kind};
  }
  plan(guide:Guide){
    const v=this.players[this.carrier];
    if(!v)return;
    const local=(p:Point)=>pt(p.x-this.scroll,p.y);
    const positions=this.players.map(p=>local(this.project(p.p)));
    const hand=A.p['ball:'+v.frame];
    const feet=this.project(v.p,v.lift);
    const ball=hand?pt(feet.x+(hand[4]+hand[2]/2-FEET.x)*(v.flip?-1:1),feet.y+hand[5]+hand[3]/2-FEET.y):
      pt(feet.x,feet.y-15);
    const jump=guide.kind==='shot'?guide.release:undefined;
    const from=jump?this.palm(v.p,jump,releaseIndex(jump)-1,this.away):ball;
    return planGuide(guide,local(ball),positions,local(this.hoop),local(from));
  }
  private motionPreference=matchMedia('(prefers-reduced-motion: reduce)');
  get reduced(){return this.motionPreference.matches}
  constructor(canvas: HTMLCanvasElement) {
    canvas.width=W; canvas.height=H;
    this.surface.style.width=100*length/W+'%';
    for(const away of [true,false]){
      const clock=document.createElement('span'),r=hoop(away);
      clock.style.left=100*(Math.round(r.x)+(away?-12:12))/length+'%';
      clock.style.top=100*(Math.round(r.y)-41)/H+'%';
      this.surface.append(clock);
    }
    this.g=canvas.getContext('2d')!;
    this.g.imageSmoothingEnabled=false;
  }
  uniform(team:number) {
    const [jersey,shade,stripe,band]=rivals[team].kit;
    looksHome.forEach((p,i)=>{
      Object.assign(looks[i],{skin:p.skin,hair:p.hair,hairStyle:p.style});
      this.players[i].stamp=undefined;
    });
    for(const i of defenders){
      looks[i].kit={jersey,shade,stripe,stripe2:null,band};
      this.players[i].stamp=undefined;
    }
  }
  pose(i: number, p: Point, tag: string, f: number, flip: boolean, lift=0) {
    const player=this.players[i];
    player.p=p; player.flip=flip; player.lift=lift;
    player.frame=A.tags[tag][0]+Math.min(tagLen(tag)-1,Math.floor(f));
  }
  atRest(i: number,p: Point) {
    this.pose(i,p,i===this.carrier?'Idle_Ball_2':i>=N?'Idle_2':'Idle',i%4,i<N?this.away:!this.away);
  }
  private shadows() {
    const g=this.g;
    this.players.forEach((v,i)=>{
      const p=this.project(v.p);
      const x=round(p.x),y=round(p.y);
      v.stamp=playerStamp(v.stamp,looks[this.away?(i+N)%(2*N):i],v.frame,v.flip,i===this.carrier);
      g.save();
      g.globalAlpha=.22;
      g.transform(.9,0,-.56,-.26,x,y);
      g.drawImage(v.stamp.shade.canvas,-FEET.x,-FEET.y-round(v.lift*up));
      g.restore();
      g.fillStyle='#30163355';
      for(let j=-2;j<=2;j++)g.fillRect(x-8+j*j,y+j,17-j*j*2,1);
      if(this.carrier!==i) return;
      // One persistent ring marks possession, including during a freeze.
      for(let k=0;k<2;k++){
        g.fillStyle=k?'#ffdf31':'#142625';
        for(let dx=-11;dx<=11;dx++) {
          const dy=round(4.5*Math.sqrt(1-(dx/11)**2));
          for(const d of [-1,1])g.fillRect(x+dx,y+dy*d-1,k?1:2,k?2:3);
        }
      }
    });
  }
  private drawBall() {
    drawPiece(this.g,atlasImage(),'b'+(Math.floor(this.time*25)%3),round(this.ball.x)-5,round(this.ball.y)-5);
  }
  // The veil is composited below the live ball and the active sprites.
  // Shade other silhouettes in normal depth order to preserve occlusion.
  focus?:{ids:number[],strength:number};
  private veil(){
    const f=this.focus, g=this.g;
    if(!f || this.reduced || f.strength<=0)return 0;
    const points=f.ids.map(id=>{
      const v=this.players[id],p=this.project(v.p,v.lift);
      return pt(p.x,p.y-17);
    });
    const mid=points.length>1?mix(points[0],points[1],.5):points[0];
    const radius=points.length>1?102:80;
    const wash=g.createRadialGradient(mid.x,mid.y,6,mid.x,mid.y,radius*1.65);
    wash.addColorStop(0,'rgba(12,21,36,0.12)');
    wash.addColorStop(.38,'rgba(9,22,44,0.38)');
    wash.addColorStop(1,'rgba(5,15,36,0.62)');
    g.save();
    g.globalAlpha=f.strength;g.fillStyle=wash;g.fillRect(this.scroll,0,W,H);
    g.restore();
    return f.strength;
  }
  draw() {
    const g=this.g;
    g.save();
    g.translate(-this.scroll,0);
    g.clearRect(this.scroll,0,W,H);
    if(this.lastScroll!==this.scroll){
      this.surface.style.transform='translate3d('+(-100*this.scroll/length)+'%,0,0)';
      this.lastScroll=this.scroll;
    }
    this.shadows();
    if(this.map){
      g.save();g.translate(this.scroll,0);
      drawDefense(g,this.map);g.restore();
    }
    if(this.guide){
      g.save();g.translate(this.scroll,0);
      drawGuide(g,this.guide);g.restore();
    }
    const shade=this.veil();
    if(this.stride&&!this.reduced)driveLines(g,this.stride.at,this.stride.direction,this.stride.remaining);
    if(!this.reduced && this.impact)basketPanel(g,this.hoop,this.net,this.impact==='dunk');
    const rings=[true,false].map(away=>{
      const r=hoop(away), x=round(r.x), y=round(r.y);
      return {x,y,active:away===this.away};
    });
    const order=this.players.map((v,i)=>({i,z:v.p.x+(v.lift>0?16:0)})).sort((a,b)=>a.z-b.z);
    for(const {i} of order) {
      const v=this.players[i],stamp=v.stamp!;
      const p=this.project(v.p,v.lift),u=round(p.x)-FEET.x,l=round(p.y)-FEET.y;
      const active=shade && (this.focus!.ids.includes(i)||i===this.carrier);
      if(active){
        g.globalAlpha=shade*.9;
        for(const [x,y] of [[-1,0],[1,0],[0,-1],[0,1]])g.drawImage(stamp.light.canvas,u+x,l+y);
      }
      g.globalAlpha=.73;
      g.drawImage(stamp.shade.canvas,u+1,l+1);
      g.globalAlpha=.66;
      g.drawImage(stamp.light.canvas,u-1,l-1);
      g.globalAlpha=1;
      g.drawImage(stamp.art.canvas,u,l);
      if(shade&&!active){
        g.globalAlpha=shade*.54;
        g.drawImage(stamp.shade.canvas,u,l);
        g.globalAlpha=1;
      }
    }
    const sheet=atlasImage();
    const shake=this.impact==='dunk' && this.net<.17 && !this.reduced ? round(Math.sin(this.net*87)) : 0;
    for(const {x,y,active} of rings)drawPiece(g,sheet,'rim',x-8+(active?shake:0),y-5);
    if(this.trail&&!this.reduced&&this.carrier<0)ballInk(g,this.trail);
    const through=this.carrier<0 && rings.some(({x,y})=>Math.abs(this.ball.x-x)<10 && this.ball.y>y-6 && this.ball.y<y+16);
    if(through)this.drawBall();
    const net=A.p.net;
    const stretch=this.impact ? round(Math.max(0,1-this.net*3.5)*(this.impact==='dunk'?5:3)) : 0;
    for(const {x,y,active} of rings)g.drawImage(sheet,net[0],net[1],14,13,x-7,y-2,14,13+(active?stretch:0));
    if(this.carrier<0 && !through)this.drawBall();
    g.restore();
  }
}

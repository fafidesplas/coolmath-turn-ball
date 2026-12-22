import { A, FEET, atlasImage, drawPiece, tagLen, type Look } from '../pixel/sprites';
import { facing, hoop, project, reverse, up, W, H } from './geometry';
import { basketPanel, passLines, shotLines } from './ink';
import { playerStamp, type Stamp } from './stamp';
import { board, sideline } from './transition';
import { rivals } from './rivals';
import { pt, type Point } from './plays';

const home={jersey:'#fff6e4',shade:'#bfb1a5',stripe:'#ef632b',stripe2:'#211835',band:null};
const away={jersey:'#164d60',shade:'#142439',stripe:'#4dcebc',stripe2:null,band:'#bffff0'};
export const looks: Look[]=[
  {skin:'#c98a5a',hair:'#2e222f',hairStyle:1,kit:home},
  {skin:'#e0b090',hair:'#6b3a2a',hairStyle:4,kit:home},
  {skin:'#5a3825',hair:'#1b1029',hairStyle:-1,kit:home},
  {skin:'#7a4a32',hair:'#1b1029',hairStyle:3,kit:away},
  {skin:'#f0c6a0',hair:'#b23a48',hairStyle:2,kit:away},
  {skin:'#6b4430',hair:'#3a2a55',hairStyle:0,kit:away},
];

type Player = {p:Point; flip:boolean; lift:number; frame:number; stamp?:Stamp};
const round=Math.round;
export class Court {
  private g: CanvasRenderingContext2D;
  private full=sideline();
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
      this.players=[...this.players.slice(3),...this.players.slice(0,3)];
      for(const v of this.players)v.p=reverse(v.p);
      if(this.carrier>=0)this.carrier=(this.carrier+3)%6;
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
  trail: 'shot'|'lob'|null=null;
  private samples: Point[]=[];
  readonly reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  constructor(canvas: HTMLCanvasElement) {
    canvas.width=W; canvas.height=H;
    this.g=canvas.getContext('2d')!;
    this.g.imageSmoothingEnabled=false;
  }
  uniform(team:number) {
    const [jersey,shade,stripe,band]=rivals[team].kit;
    for(const i of [3,4,5]){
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
    this.pose(i,p,i===this.carrier?'Idle_Ball_2':i>=3?'Idle_2':'Idle',i%4,i<3?this.away:!this.away);
  }
  private shadows() {
    const g=this.g;
    this.players.forEach((v,i)=>{
      const p=this.project(v.p);
      const x=round(p.x),y=round(p.y);
      v.stamp=playerStamp(v.stamp,looks[this.away?(i+3)%6:i],v.frame,v.flip,i===this.carrier);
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
        g.fillStyle=k?'#ffcd49':'#21152f';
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
  draw() {
    const g=this.g;
    g.save();
    g.translate(-this.scroll,0);
    g.drawImage(this.full,0,0);
    this.shadows();
    if(!this.reduced && this.impact)basketPanel(g,this.hoop,this.net,this.impact==='dunk');
    const rings=[true,false].map(away=>{
      const r=hoop(away), x=round(r.x), y=round(r.y);
      board(g,x,y,away);
      return {x,y,active:away===this.away};
    });
    const order=this.players.map((v,i)=>({i,z:v.p.x+(v.lift>0?16:0)})).sort((a,b)=>a.z-b.z);
    for(const {i} of order) {
      const v=this.players[i],stamp=v.stamp!;
      const p=this.project(v.p,v.lift),u=round(p.x)-FEET.x,l=round(p.y)-FEET.y;
      g.globalAlpha=.73;
      g.drawImage(stamp.shade.canvas,u+1,l+1);
      g.globalAlpha=.66;
      g.drawImage(stamp.light.canvas,u-1,l-1);
      g.globalAlpha=1;
      g.drawImage(stamp.art.canvas,u,l);
    }
    const sheet=atlasImage();
    const shake=this.impact==='dunk' && this.net<.17 && !this.reduced ? round(Math.sin(this.net*87)) : 0;
    for(const {x,y,active} of rings)drawPiece(g,sheet,'rim',x-8+(active?shake:0),y-5);
    if(this.trail && !this.reduced) {
      this.samples.push(this.ball);
      if(this.samples.length>14)this.samples.shift();
      (this.trail==='shot'?shotLines:passLines)(g,this.ball,this.samples);
    } else this.samples.length=0;
    const through=this.carrier<0 && rings.some(({x,y})=>Math.abs(this.ball.x-x)<10 && this.ball.y>y-6 && this.ball.y<y+16);
    if(through)this.drawBall();
    const net=A.p.net;
    const stretch=this.impact ? round(Math.max(0,1-this.net*3.5)*(this.impact==='dunk'?5:3)) : 0;
    for(const {x,y,active} of rings)g.drawImage(sheet,net[0],net[1],14,13,x-7,y-2,14,13+(active?stretch:0));
    if(this.carrier<0 && !through)this.drawBall();
    g.restore();
  }
}

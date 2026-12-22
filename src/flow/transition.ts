import { panorama } from './skyline';
import { center, depth, half, H, hoop, length, middle, scale } from './geometry';
import { rim } from './plays';

// One continuous rooftop. The court lines use the inverse of the same
// projection used by the players, including the two mirrored three-point arcs.
export function sideline() {
  const c=document.createElement('canvas');
  c.width=length; c.height=H;
  const g=c.getContext('2d')!;
  g.imageSmoothingEnabled=false;
  g.drawImage(panorama(940,144,129,true),0,0,length,86);
  const box=(color:string,x:number,y:number,w=1,h=1)=>{
    g.fillStyle=color;g.fillRect(x,y,w,h);
  };
  const dark='#271d3a',paper='#fff1ca';
  for(let y=37;y<55;y++)for(let x=0;x<length;x+=8) {
    box('#39173788',x+y%8,y);
    box('#39173788',x+7-y%8,y);
  }
  for(let x=5;x<length;x+=44)box(dark,x,35,2,20);
  box('#ff9861',0,35,length);
  box(dark,0,36,length,2);
  box(dark,0,53,length,H-53);
  box('#653455',0,55,length,7);
  box('#ff8c56',0,54,length);
  for(const x of [49,253,length-253,length-49]){
    box(dark,x-1,18,3,35);
    box('#dc755e',x-1,18,1,34);
    box(dark,x-9,11,19,10);
    for(let j=-7;j<8;j+=4)for(const y of [13,17]){
      box('#fc9454',x+j,y,3,3);
      box('#fff9cd',x+j,y,3,2);
    }
    const glow=g.createRadialGradient(x,16,1,x,16,20);
    glow.addColorStop(0,'#ffec8a8c');glow.addColorStop(1,'#ffad6500');
    g.fillStyle=glow;g.fillRect(x-20,0,40,36);
  }
  const glyphs=[[7,4,7,1,7],[5,5,5,5,7],[5,7,7,7,5],[7,4,7,1,7],[7,4,6,4,7],[7,2,2,2,2]];
  for(const x of [88,middle,length-88]) {
    glyphs.forEach((glyph,n)=>glyph.forEach((bits,row)=>{
      for(let b=0;b<3;b++)if(bits & (4>>b))box('#ffd381',x-11+4*n+b,56+row);
    }));
    for(let i=0;i<5;i++)for(const k of [-27,-22,18,23])box('#ea714e',x+k-i,56+i,3);
  }
  const wood=['#da8255','#e68c57','#e89157','#e38d59','#dc8555','#e78e54'];
  const paint=['#623553','#6c3958','#653553','#6c3855','#673553','#693654'];
  for(let y=65;y<=251;y++)for(let x=0;x<length;x++){
    const dx=Math.abs(x-middle)/scale(y),dy=Math.abs(y-center)/depth;
    const base=half-dx,r=Math.hypot(base-rim.y,dy),circle=Math.hypot(dx,dy);
    if(base<0)continue;
    const stripe=base<.09||dy>7.38||dx<.048||Math.abs(circle-1.85)<.055||
      Math.abs(r-6.3)<.055||Math.abs(Math.hypot(base-5.8,dy)-1.8)<.052||
      (base<5.8 && Math.abs(dy-2.45)<.07)||(dy<2.5 && Math.abs(base-5.8)<.05)||
      (base>rim.y && Math.abs(r-1.25)<.046)||
      (base>1 && base<5 && Math.abs(base-Math.round(base))<.055 && dy>2.45 && dy<2.79);
    const row=Math.floor(y/5);
    const palette=(base<5.8&&dy<2.45)||circle<1.78?paint:wood;
    box(stripe?paper:palette[(row*7+Math.floor((x+row*23)/43)*5)%6],x,y);
    if(!stripe && (y%5===0||(x+row*23)%43===0))box('#5116331c',x,y);
    if(!stripe && r<6.24 && palette===wood)box('#ffdf832f',x,y);
    if(!stripe && (x*7+y*43)%97<7)box('#ffe2aa20',x,y);
    if(!stripe && Math.abs(x-middle)<13+(y-65)*.22 && y%7<3)box('#ffde8122',x,y);
  }

  // Put the stanchions in the scenery. The glass, rim and stretching
  // net are drawn separately so that the ball can pass through them.
  for(const mirror of [false,true]){
    g.save();
    if(mirror)g.setTransform(-1,0,0,1,length,0);
    const y=Math.round(hoop(true).y);
    box('#30163350',6,center-1,32,4);
    box('#161229',10,y-12,9,65);box('#75435c',12,y-11,5,61);
    for(let j=0;j<20;j++){
      box('#17152e',17+j,y+10-j,4,5);
      box('#85546a',17+j,y+11-j,2,2);
    }
    box('#17152e',10,y-14,45,9);box('#8e5468',12,y-12,41,5);
    box('#fb9861',12,y-12,41);box('#efa371',16,y-7,1,20);
    box(dark,6,center-3,18,5);box('#a74352',7,center-3,16,2);
    box(dark,9,y+13,11,37);box('#a34154',11,y+14,7,36);
    box('#f17851',11,y+15,2,33);
    g.restore();
  }
  return c;
}
export function board(g:CanvasRenderingContext2D,x:number,y:number,away:boolean) {
  g.save();
  g.translate(x,y);
  if(!away)g.scale(-1,1);
  const box=(color:string,u:number,v:number,w:number,h:number)=>{
    g.fillStyle=color;g.fillRect(u,v,w,h);
  };
  box('#211730',-19,-32,10,37);
  box('#933f53',-18,-31,8,35);
  box('#fff2cc',-17,-31,7,32);
  box('#271c3c',-16,-29,5,27);
  box('#95728a',-15,-28,3,25);
  box('#ffd3a0',-15,-26,1,20);
  box('#ff603e',-18,-1,8,3);
  box('#211730',-12,-4,8,5);
  box('#ff8c55',-11,-3,7,2);
  g.restore();
}

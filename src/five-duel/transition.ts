type G=CanvasRenderingContext2D;
function box(g:G,color:string,x:number,y:number,w=1,h=1){
  g.fillStyle=color;g.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h));
}
function poly(g:G,color:string,...p:number[]){
  g.fillStyle=color;g.beginPath();g.moveTo(p[0],p[1]);
  for(let i=2;i<p.length;i+=2)g.lineTo(p[i],p[i+1]);
  g.closePath();g.fill();
}
function gradient(g:G,y:number,h:number,start:string,end:string){
  const grad=g.createLinearGradient(0,y,0,y+h);
  grad.addColorStop(0,start);grad.addColorStop(1,end);g.fillStyle=grad;g.fillRect(0,y,g.canvas.width,h);
}
function halogen(g:G,x:number,y:number,n:number){
  const glow=g.createRadialGradient(x,y,1,x,y,49*n);
  glow.addColorStop(0,'#ffffff');glow.addColorStop(.12,'#92ead6b8');glow.addColorStop(.48,'#47dcba65');glow.addColorStop(1,'#51debe00');
  g.fillStyle=glow;g.fillRect(x-50*n,y-50*n,100*n,100*n);
  box(g,'#196755',x-14*n,y-5*n,28*n,10*n);
  for(let j=0;j<2;j++)for(let i=0;i<5;i++){
    box(g,'#8be9d4',x+(i*5-12)*n,y+(j*4-4)*n,4*n,3*n);
    box(g,'#f9fefd',x+(i*5-12)*n,y+(j*4-4)*n,4*n,2*n);
  }
  g.fillStyle=glow;g.fillRect(x-20*n,y-7*n,40*n,14*n);
  box(g,'#d0f6ed99',x-31*n,y,62*n,1);
}
function crowd(g:G,y:number,rows:number){
  let seed=684;
  const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  const shirts=['#305351','#337266','#ad533a','#368871','#1e3840','#192f32','#e68e47','#6e9992','#ffc048','#e9eddf','#fc6346'];
  const faces=['#e9b282','#996a53','#895546','#e7a396','#684641'];
  for(let r=0;r<rows;r++){
    const v=y+9*r;
    box(g,'#22453d',0,v+2,g.canvas.width,8);
    for(let i=-1;i<g.canvas.width;i+=7){
      const x=i+(r%2)*3+Math.floor(rand()*2),b=v+(rand()<.4?0:1);
      const shirt=shirts[Math.floor(Math.pow(rand(),1.7)*shirts.length)];
      const face=faces[Math.floor(rand()*faces.length)];
      if((x+44)%138<15){
        box(g,'#408676',x,v+3,7,6);box(g,'#7fd5c1',x,v+4,7,1);box(g,'#a3eedd',x,v+8,7);continue;
      }
      box(g,'#1d3933',x+1,b-2,4,5);box(g,face,x+1,b,4,3);
      box(g,'#1d3933',x+1,b,2,1);box(g,shirt,x,b+3,6,6);
      box(g,'#e7faf666',x+1,b+3,3);box(g,'#18302b66',x+4,b+4,2,5);
      if(rand()<.18){box(g,shirt,x-1,b+1,2,5);box(g,face,x-1,b-1,2,2);}
      if(rand()<.075){box(g,'#ffffff',x+3,b-4,1,5);box(g,'#fff',x+1,b-2,5);}
    }
  }
}
function ribbon(g:G,y:number,n=1){
  const w=g.canvas.width;
  box(g,'#122722',0,y,w,14*n);box(g,'#40dbb7',0,y+1,w,n);
  box(g,'#2bb797',0,y+2*n,w,10*n);
  box(g,'#77e5cc',0,y+12*n,w,n);
  for(let x=0;x<w;x+=135*n){
    poly(g,'#2fd7b1',x,y+2*n,x+107*n,y+2*n,x+87*n,y+12*n,x,y+12*n);
    for(const offset of [2,8,14,80,86,92])for(let i=0;i<7*n;i++)box(g,offset<18?'#ffde34':'#76e5cc',x+offset*n-i*.62,y+4*n+i,3*n);
    g.font='italic 900 '+9*n+'px "Barlow Condensed"';g.fillStyle='#f9fefd';g.fillText('FLOW   ARENA',x+24*n,y+10*n);
  }
}
// A wider establishing view beyond the playable area.
export function arena(c:HTMLCanvasElement){
  const w=c.width=800,h=c.height=472;
  const g=c.getContext('2d')!;
  gradient(g,0,h,'#122924','#30c4a2');
  for(const right of [false,true]){
    g.save();if(right)g.setTransform(-1,0,0,1,w,0);
    for(let x=-420;x<400;x+=136){
      poly(g,'#1d6756',x,0,x+22,0,389,216,382,216);
      poly(g,'#30947d',x,0,x+3,0,383,216,382,216);
    }
    for(let j=0;j<6;j++){
      const y=22*j-40;
      poly(g,'#1a3630',0,y,400,y+85,400,y+94,0,y+13);
      poly(g,'#3eba9d',0,y,400,y+85,400,y+87,0,y+2);
    }
    g.restore();
  }
  gradient(g,110,278,'#30be9e','#162f29');
  for(let j=0;j<3;j++){
    const y=124+j*90;
    crowd(g,y,9);
    ribbon(g,y+71);
    for(let i=0;i<7;i++)box(g,'#23826c',i*135+46,y-4,5,78);
  }
  for(const x of [38,176,314,486,624,762]){
    const y=57+Math.min(x,800-x)*.12;
    poly(g,'#7de6ce29',x-13,y,x+13,y,x+285,y+365,x-56,y+365);
    poly(g,'#78e5cc2e',x-13,y,x+13,y,x+56,y+365,x-285,y+365);
    halogen(g,x,y,2.1);
  }
  gradient(g,387,85,'#47dcba','#1a7560');
  poly(g,'#bb803d',9,h,182,387,618,387,791,h);
  for(let i=1;i<35;i++){
    const y=387+Math.pow(i/34,1.4)*85;
    box(g,'#f6ba65',180-2*(y-387),y,440+4*(y-387),1+Math.floor(i/14));
  }
  for(let i=0;i<8;i++)box(g,'#ffffff0d',0,387+i*10,w,3);
}

// Half court in metres. A preview is the same immutable plan that the animation consumes.
export type Point = { x: number; y: number };
export const pt = (x:number, y:number):Point => ({x,y});
export const rim = pt(7.5,1.575);
export const dist = (a:Point,b:Point) => Math.hypot(a.x-b.x,a.y-b.y);
export const mix = (a:Point,b:Point,t:number) => pt(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t);
const toward = (a:Point,b:Point,d:number) => mix(a,b,Math.min(1,d/Math.max(.001,dist(a,b))));
export const clamp = (n:number,lo:number,hi:number) => Math.max(lo,Math.min(n,hi));
const bounds = (q:Point) => pt(clamp(q.x,.75,14.25),clamp(q.y,1.15,10.05));
export const PG=0, SG=1, SF=2, PF=3, C=4;
export const five = [PG,SG,SF,PF,C];
export const starters = [
  {name:'Kai', no:3, pos:'PG', role:'Point guard', skill:'Thread passes', three:.39, two:.51, lay:.61, drive:.65, board:1},
  {name:'Finn', no:11, pos:'SG', role:'Shooting guard', skill:'Deep shooting', three:.54, two:.55, lay:.56, drive:.56, board:1},
  {name:'Jax', no:23, pos:'SF', role:'Small forward', skill:'Euro steps', three:.37, two:.54, lay:.73, drive:.79, board:1.35},
  {name:'Rudy', no:34, pos:'PF', role:'Power forward', skill:'Hard screens', three:.26, two:.49, lay:.68, drive:.58, board:1.82},
  {name:'Duke', no:55, pos:'C', role:'Center', skill:'Putbacks', three:.16, two:.42, lay:.71, drive:.44, board:2.28},
];
export const roster=[...starters,
  {...starters[SG],name:'Miles',no:9,skill:'Inside scorer',three:.41,lay:.74,drive:.72},
  {...starters[SF],name:'Leon',no:17,skill:'Wing threes',three:.49,lay:.64,drive:.63},
  {...starters[PF],name:'Bruno',no:44,skill:'Box outs',three:.18,drive:.46,board:2.55,lay:.72},
];
export const roles=[...starters], lineup=[...five];
export function linkKey(a:number,b:number) {
  const x=lineup[a],y=lineup[b];
  return Math.min(x,y)*roster.length+Math.max(x,y);
}
export type Growth = { level:number[]; links:number[] };
export const rookie = ():Growth => ({level:five.map(()=>0), links:Array(roster.length**2).fill(0)});
export type State = {
  p:Point[]; h:number; chain:number; clock:number; ball:number;
  roll:number; free:number; second:boolean; growth:Growth;
};
export const isThree = (q:Point) => dist(q,rim)>6.3;
const paint = (q:Point) => dist(q,rim)<2.78;
const sign = (p:Point) => p.x<rim.x ? -1 : 1;
const block = (side:number) => pt(7.5+side*1.65,2.85);
const wing = (side:number) => pt(7.5+side*5.45,6.85);
const corner = (side:number) => pt(7.5+side*6.6,2.2);
const top = pt(7.5,9.25);
const elbow = (side:number) => pt(7.5+side*2.35,5.75);
const lanes = [-1,1].flatMap(d=>[corner(d),wing(d),elbow(d),block(d)]);
const near = (p:Point[],q:Point) => Math.min(...p.slice(5).map(b=>dist(b,q)));
const closest = (p:Point[],q:Point) => five.reduce((a,b)=> dist(p[b+5],q)<dist(p[a+5],q)?b:a)+5;

// Leave a jersey's width horizontally or a whole jump pose vertically. The handler
// has priority, then cutters, then defenders. Use the same solver after rebounds.
export function spread(p:Point[],h:number) {
  const pos=p.map(bounds);
  for (let k=0;k<16;k++) for(let i=0;i<10;i++) for(let j=i+1;j<10;j++){
    const a=pos[i], b=pos[j], dy=Math.abs(a.y-b.y);
    if(dy>=2.1) continue;
    const gap=1.27*Math.sqrt(1-(dy/2.1)**2)-Math.abs(a.x-b.x);
    if(gap<=0) continue;
    const dx=Math.sign(b.x-a.x)||((i+j)%2?1:-1);
    const w=i===h?0:j===h?1:i<5&&j>=5?.18:.5;
    const required=Math.abs(b.x-a.x)+gap;
    const left=clamp(a.x-w*dx*gap,.75,14.25);
    b.x=clamp(left+dx*required,.75,14.25);
    a.x=clamp(b.x-dx*required,.75,14.25);
  }
  // A line of bodies pinned to the same sideline needs a little depth as
  // well. Resolve only residual overlaps, giving the ball handler first choice.
  const placed:Point[]=[];
  for(const i of [h,...pos.map((_,k)=>k).filter(k=>k!==h)]) {
    const free=(q:Point)=>placed.every(b=>Math.hypot((q.x-b.x)/1.22,(q.y-b.y)/2.02)>=1);
    if(!free(pos[i])){
      search: for(let r=.12;r<12;r+=.12) for(let j=0;j<24;j++){
        const angle=Math.PI*j/12;
        const q=bounds(pt(pos[i].x+r*Math.cos(angle),pos[i].y+r*Math.sin(angle)));
        if(free(q)){pos[i]=q;break search;}
      }
    }
    placed.push(pos[i]);
  }
  return pos;
}

export function tipoff(ball:number, growth:Growth):State {
  const side=ball%2 ? 1:-1;
  const off=[top,wing(-side),wing(side),elbow(side),block(-side)];
  if (ball%3===2) {off[SG]=corner(-side); off[C]=elbow(-side); off[PF]=block(side);}
  if (ball%3===0) {off[SF]=corner(side); off[PF]=wing(side);}
  const def=off.map((a,i)=>toward(a,rim,roles[i].three>.45?1.12:i===PF?1.95:1.5));
  return {p:spread([...off,...def],PG),h:PG,chain:0,clock:8,ball,roll:-1,free:-1,second:false,growth};
}

export type Kind = 'pass'|'screen'|'cut'|'drive'|'hold'|'fake'|'shot'|'dunk'|'lob';
export type Play = {
  kind:Kind; name:string; why:string; who:number; odds:number; pts:number;
  after:State; focus:number; helper:number; via?:Point; linked?:boolean; screener?:number;
};
export type Target = {key:string; title:string; spot:Point; player?:number; opts:Play[]};
const corridor = (a:Point,b:Point,q:Point) => {
  const t=((q.x-a.x)*(b.x-a.x)+(q.y-a.y)*(b.y-a.y))/Math.max(.01,dist(a,b)**2);
  return t<.12||t>.88?99:dist(q,mix(a,b,t));
};
// Keep the receiver's spot first, then the cut or roll. Other players rotate
// into the gaps. A slot on the same side is preferable to a cross-court sprint.
const arcSlot = (d:number)=>pt(7.5+3.1*d,8.35);
const shortCorner = (d:number)=>pt(7.5+4.55*d,2.1);
const sameSide = (q:Point, fallback:number)=>Math.abs(q.x-7.5)<.65?fallback:sign(q);
function motion(s:State,kind:Kind,who:number,target:Point,linked=false):Play {
  const {h,p}=s, a=p[h], side=sign(a);
  const pass=kind==='pass'||kind==='cut', screen=kind==='screen', drive=kind==='drive';
  const handler=pass?who:h;
  const q:Play={kind,name:'',why:'',who,odds:1,pts:0,after:s,focus:-1,helper:-1,linked};
  const next=p.slice();
  let free=-1,roll=-1;
  const locked=new Set<number>();
  const assign=(i:number,b:Point)=>{next[i]=b; locked.add(i);};
  const nearest=(b:Point,ids=five)=>ids.filter(i=>!locked.has(i)).sort((i,j)=>dist(p[i],b)-dist(p[j],b))[0];
  const options=(d:number)=>[arcSlot(d),wing(d),corner(d),elbow(d),shortCorner(d),top,arcSlot(-d),wing(-d)];
  const relocate=(i:number,spots:Point[],force=true)=>{
    const rating=(b:Point,k:number)=>{
      const conflict=five.reduce((v,j)=>j===i?v:v+Math.max(0,2.55-dist(next[j],b))*(locked.has(j)?25:3.3),0);
      const travel=dist(p[i],b);
      return conflict + Math.max(0,travel-6)*4 + travel*.15 + (force&&travel<1.6?18:0) + k*1.35;
    };
    assign(i,spots.map((b,k)=>({b,cost:rating(b,k)})).sort((a,b)=>a.cost-b.cost)[0].b);
  };
  if(pass){
    assign(who,target);
    const d=sameSide(target,-side);
    const cut=kind==='pass' && !paint(target) && dist(a,rim)>4.4;
    if(cut){
      // Give and go. Choose the emptier block, then lift a teammate behind the cutter.
      const lane=(k:number)=>dist(a,block(k))*.5+five.filter(j=>j!==h&&dist(p[j],block(k))<2.1).length*4;
      const to=lane(side)<=lane(-side)?side:-side;
      assign(h,block(to));
      if(linked)roll=h;
    }else{
      // On an entry pass the passer drifts for a kick-out or vacates the paint.
      relocate(h,[corner(d),wing(d),arcSlot(side),wing(side),arcSlot(-side),top,corner(side)]);
    }
    const empty=dist(a,rim)>4.3 && dist(a,next[h])>2.6?a:arcSlot(-d);
    const fill=nearest(empty);
    const k=sign(p[fill]);
    relocate(fill,[empty,arcSlot(k),wing(k),elbow(k),shortCorner(k),corner(k),top]);
    q.focus=kind==='cut'?who:h;
    if(kind==='cut'||linked||s.free===who) free=who;
  }else if(screen){
    // Screen, turn the corner, then roll. The far big clears the paint.
    const pickSide=sign(p[who]);
    const attackSide=sameSide(a,-pickSide);
    const d=Math.abs(a.x-rim.x)>3.6?attackSide:pickSide;
    q.via=blendScreen(a,p[h+5],pickSide);
    const turn=dist(a,rim)>5?elbow(attackSide):arcSlot(attackSide);
    assign(h,dist(turn,a)<1.9?wing(attackSide):turn);
    assign(who,block(d));
    q.focus=who;roll=who;free=h;
    const big=who===C?PF:C;
    if(big!==h && dist(p[big],rim)<4.5){
      const k=sign(p[big]);
      relocate(big,[shortCorner(k),corner(k),elbow(k),wing(k),arcSlot(k)]);
    }
    const wingId=nearest(wing(attackSide),[SG,SF,PG]);
    const k=sign(p[wingId]);
    relocate(wingId,[corner(k),wing(k),arcSlot(k),top]);
  }else if(drive){
    assign(h,target);
    const driveSide=sameSide(target,sameSide(a,sign(p[SG])));
    const inside=dist(target,rim)<dist(a,rim)-.5 && !isThree(target);
    const shooter=nearest(corner(driveSide),[SG,PG,SF]);
    const cornerSide=dist(p[shooter],corner(driveSide))>8?sign(p[shooter]):driveSide;
    relocate(shooter,[corner(cornerSide),wing(cornerSide),arcSlot(cornerSide),top,wing(-cornerSide)],dist(p[shooter],corner(cornerSide))>1.3);
    q.focus=shooter;
    const big=nearest(rim,[C,PF]);
    const k=sign(p[big]);
    relocate(big,[shortCorner(k),elbow(k),wing(k),arcSlot(k),shortCorner(-k)]);
    // Keep an extra lane open if both bigs were inside.
    for(const i of [C,PF])if(!locked.has(i) && (paint(p[i])||corridor(a,target,p[i])<1.32)){
      relocate(i,options(sign(p[i])));
    }
    if(inside){
      // The defender who has to tag the drive gives up the kick-out.
      const help=nearestHelp(p,h,target,shooter);
      if(help!==-1)q.helper=help;
    }
  }else{
    assign(h,a);
    const shooter=h===SG?SF:SG;
    const d=sign(p[shooter]);
    if(kind==='hold'){
      // Pin-down away from the ball. A shooter curls behind a planted big.
      const big=nearest(elbow(d),[PF,C]);
      const low=p[shooter].y<4.4;
      relocate(shooter,low?[wing(d),arcSlot(d),top]:[corner(d),shortCorner(d),wing(d),arcSlot(d)]);
      const mid=mix(p[shooter],next[shooter],.52);
      const screenAt=toward(mid,rim,1.24);
      relocate(big,[screenAt,elbow(d),block(d),shortCorner(d),arcSlot(d)],false);
      q.screener=big;q.focus=shooter;free=shooter;
      const cutter=nearest(block(-d),[SF,PG,PF,C]);
      if(cutter!==undefined && dist(p[cutter],block(-d))>2.5 && dist(p[cutter],block(-d))<7.7 &&
        five.every(i=>i===cutter||dist(next[i],block(-d))>2.2)){
        assign(cutter,block(-d));roll=cutter;
      }else if(dist(p[big],next[big])<1.6){
        // When the screen is already set, clear the weak side for the curl.
        const lift=nearest(arcSlot(-d));
        relocate(lift,options(sign(p[lift])));
      }
    }else{
      free=h;q.focus=shooter;
      relocate(shooter,[wing(d),arcSlot(d),corner(d),top,shortCorner(d)]);
    }
  }
  // Anyone displaced by the action fills a free slot on their side.
  for(const i of five)if(!locked.has(i)){
    if([...locked].some(j=>dist(next[i],next[j])<2.18))relocate(i,options(sign(p[i])));
    else locked.add(i);
  }
  for(const i of five){
    const b=next[i],orig=p[i+5];
    const tight=roles[i].three>.45 && isThree(b);
    const anchor=toward(b,rim,tight?1.12:1.55);
    next[i+5]=toward(orig,anchor,tight?7.3:5.7);
    if(i===free)next[i+5]=paint(b)?elbow(sign(b)):toward(b,rim,2.85);
    if(i===roll)next[i+5]=elbow(sign(b));
  }
  if(screen){
    next[h+5]=toward(q.via!,rim,.7);
    next[who+5]=toward(next[h],rim,2.35);
  }
  if(drive){
    next[h+5]=toward(target,a,2.38);
    if(q.helper!==-1){
      const b=next[q.helper];
      next[q.helper+5]=toward(toward(target,b,1.15),rim,.87);
      if(dist(next[q.helper+5],b)>2.35)free=q.helper;
    }
  }
  if(q.screener!==undefined)next[q.focus+5]=toward(next[q.screener],p[q.focus],.97);
  const arranged=spread(next,handler);
  if(roll!==-1&&!paint(arranged[roll]))roll=-1;
  if(free!==-1 && near(arranged,arranged[free])<1.9)free=-1;
  q.after={...s,p:arranged,h:handler,chain:s.chain+(pass?1:0),clock:s.clock-1,roll,free,second:false};
  return q;
}
function nearestHelp(p:Point[],h:number,target:Point,shooter:number){
  const rank=(i:number)=>dist(p[i+5],target)-(i===shooter?1.65:0);
  return five.filter(i=>i!==h && dist(p[i+5],target)<5.9).sort((a,b)=>rank(a)-rank(b))[0]??-1;
}
function blendScreen(a:Point,def:Point,d:number) {
  // A beaten marker may still be chasing from the previous action.
  const near=toward(a,def,1.8);
  return bounds(pt((a.x+near.x)/2+d*.68,(a.y+near.y)/2-.2));
}

const finish = (s:State,who:number,kind:Kind,name:string,why:string,odds:number,pts:number):Play =>
  ({kind,who,name,why,odds,pts,after:s,helper:closest(s.p,s.p[who]),focus:-1});
const pair = (s:State,i:number) => s.growth.links[linkKey(i,s.h)]>=2;
const canFinish = (s:State,i:number) => paint(s.p[i]) && near(s.p,s.p[i])>1.82;
export const pct = (k:number)=>Math.round(k*100)+'%';
const pressure = (d:number) => d<1.46?'Tight defense':d<2?'Contested':'Open look';
export function shotOptions(s:State):Play[]{
  const {p,h}=s, a=p[h], d=near(p,a), r=roles[h], three=isThree(a), lay=paint(a);
  const pts=three?3:2;
  const chance=clamp((three?r.three:lay?r.lay:r.two)+(clamp(d,1,2.7)-1.65)*.17+s.growth.level[h]*.015,.13,.92);
  const opts:Play[]=[];
  if(canFinish(s,h)) opts.push(finish(s,h,'dunk',s.second?'Putback':'Dunk','Clear at the rim',1,2*Math.max(s.chain,1)));
  opts.push(finish(s,h,'shot',three?'Three':lay?(h===SF?'Double clutch':'Layup'):'Jumper',pressure(d),chance,pts));
  if(h===SG && !lay && d<2.1 && dist(a,rim)>5.5) {
    const back=bounds(mix(rim,a,1+.95/dist(a,rim)));
    if(isThree(back) && dist(back,a)>.5 && p.every((v,k)=> k===h || dist(v,back)>1.1))
      opts.push({...finish(s,h,'shot','Step-back','Make space',clamp(chance+(three?.12:-.02),.2,.8),3),via:back});
  }
  return opts;
}
function teammate(s:State,i:number) {
  const {p,h}=s, a=p[h], b=p[i], opts:Play[]=[];
  const big=i===PF||i===C, clear=canFinish(s,i);
  const lane=Math.min(...p.slice(5).map(v=>corridor(a,b,v)));
  const roll=s.roll===i && paint(b);
  const bond=pair(s,i);
  const highLow=h===PF && i===C && paint(b) && s.chain>0;
  if(clear || roll || highLow) {
    const open=near(p,b)>1.68;
    const odds=clamp((open?1:roll?.89:.72)+(bond?.08:0)+(i===PF?.012*s.growth.level[PF]:0),.55,1);
    opts.push(finish(s,i,'lob',highLow?'High-low':'Alley-oop',roll?'Cut to the rim':highLow?'Bigs connected':'Open at rim',odds,2*(s.chain+1)));
  }
  if(s.clock===1) return opts;
  const dish=motion(s,'pass',i,b,bond);
  const noLook=h===PG&&lane<.72;
  dish.odds=clamp(1-(lane<.72?.19:0)-(dist(a,b)>9?.08:0)+(h===PG?.11+.02*s.growth.level[PG]:0)+(bond?.1:0),.6,1);
  dish.name=bond&&dish.after.roll===h?'Give & go':noLook?'No-look':'Pass';
  dish.why=`${bond?'In sync':lane<.72?'In traffic':s.free===i?'Wide open':'Catch'} · ×${s.chain+1}`;
  // A big on the far sideline cannot sprint over, screen and roll in a beat.
  if(big && !paint(a) && s.roll!==i && !clear && dist(a,b)<8.6){
    const pick=motion(s,'screen',i,b);
    pick.name='Pick & roll';
    pick.why=paint(pick.after.p[i]) ? `${roles[i].name} rolls for lob` : 'Screen and drive';
    if(i===PF || lane<.72) opts.push(pick); else opts.push(dish,pick);
  }
  if(!opts.includes(dish)) opts.push(dish);
  if(i===SF && !paint(b) && !clear){
    const back=motion(s,'cut',i,block(sign(b)),bond);
    back.name='Backdoor';
    back.why=`Cut inside · ×${s.chain+1}`;
    back.odds=clamp(.79+(h===PG?.1:0)+(bond?.08:0),.6,1);
    opts.push(back);
  }
  return opts;
}

export function targets(s:State):Target[]{
  const a=s.p[s.h], h=s.h;
  const all:Target[]=[{key:'rim',spot:rim,title:'The rim',opts:shotOptions(s)}];
  for(const i of five){
    const b=s.p[i];
    let opts:Play[];
    if(i!==h) opts=teammate(s,i);
    else if(s.clock===1) opts=shotOptions(s);
    else {
      const fake=motion(s,'fake',i,b), wait=motion(s,'hold',i,b);
      fake.name='Jab step'; fake.why='Create space';
      wait.name='Hold'; wait.why=`${roles[wait.screener!].name} screens for ${roles[wait.focus].name}`;
      opts=[fake,wait];
    }
    if(opts.length)all.push({key:'p'+i,player:i,spot:b,title:roles[i].name,opts});
  }
  if(s.clock===1)return all;
  const available=(b:Point)=>dist(a,b)>1.7 && dist(a,b)<7.8
    && s.p.every(t=>Math.hypot((t.x-b.x)*.91,(t.y-.6-b.y)*.67)>1.08);
  const spots=[...lanes,top,pt(7.5,4.15)].filter(available);
  // Recover a clear dribbling lane when all the usual spots nearby are occupied.
  for(const r of [3.2,4.6,6]) for(let i=0;i<16 && spots.length<2;i++){
    const angle=Math.PI*i/8;
    const q=bounds(pt(a.x+r*Math.sin(angle),a.y-r*Math.cos(angle)));
    if(available(q)&&spots.every(v=>dist(v,q)>2))spots.push(q);
  }
  const inside=spots.filter(b=>!isThree(b)&&dist(b,rim)<dist(a,rim)-.5);
  const outside=spots.filter(b=>!inside.includes(b));
  const byDistance=(x:Point,y:Point)=>dist(a,x)-dist(a,y);
  const ordered=[...inside.sort(byDistance).slice(0,2),...outside.sort(byDistance),...inside.slice(2)];
  for(const [k,b] of [...new Set(ordered)].slice(0,3).entries()){
    const move=motion(s,'drive',h,b);
    const hard=inside.includes(b);
    const congested=s.p.slice(5).filter((q,n)=>n!==h && corridor(a,b,q)<1.02).length;
    move.name=h===SF?'Euro step':'Drive';
    move.odds=clamp((hard?roles[h].drive:.91)+(s.free===h?.12:0)-congested*.1+s.growth.level[h]*.012,.35,.97);
    move.why=move.after.free>=0?`${roles[move.after.free].name} gets open`:move.helper>=0?`Help off ${roles[move.helper].name}`:hard?'Attack the rim':'Move outside';
    const zone=paint(b)?'post':isThree(b)?(b.y<3?'corner':b.y>8?'top':'wing'):'lane';
    const direction=Math.abs(b.x-rim.x)<.4?'middle':b.x<rim.x?'left':'right';
    all.push({key:'d'+k,title:`Drive ${direction} ${zone}`,spot:b,opts:[move]});
  }
  return all;
}
export function stopped(s:State,dest:Point):State{
  const p=[...s.p];
  p[s.h]=toward(p[s.h],dest,.75);
  p[5+s.h]=toward(p[s.h],dest,1.08);
  return {...s,clock:s.clock-1,p:spread(p,s.h),free:-1,roll:-1};
}

// Both teams chase the same carom. Proximity, size and inside position decide
// the contest. An offensive board is a fresh three-turn chance on this ball.
export function rebound(s:State,rand:()=>number=Math.random){
  const spot=pt(5.4+rand()*4.2,3+rand()*1.75);
  const score=s.p.map((p,i)=>{
    const rating=i>=5?1.38:roles[i].board+(i===C?s.growth.level[C]*.07:0);
    return rating*1.07-dist(p,spot)*.67+(i===s.h?0:.26);
  });
  const pick=(ids:number[])=>ids.reduce((i,j)=>score[i]>=score[j]?i:j);
  const off=pick(five),def=pick(five.map(i=>i+5));
  const odds=clamp(.33+(score[off]-score[def])*.22-(s.second?.14:0),.1,.69);
  const win=rand()<odds, winner=win?off:def, loser=win?def:off;
  const pos=s.p.map(q=>toward(q,spot,.65));
  pos[winner]=spot;pos[loser]=pt(spot.x+sign(s.p[loser])*1.34,spot.y+.55);
  const p=spread(pos,winner);
  const after:State={...s,p,clock:3,h:off,chain:0,second:true,roll:-1,free:-1};
  return {after,win,winner,loser,odds};
}

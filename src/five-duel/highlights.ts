import {board,resolve,type Lane} from './match';
import {setup,type State} from './plays';
import {roster,surge,DUKE,KAI,RUDY,JAX,FINN} from './team';
import {onCourtRead} from './feedback';
import {get} from './ui';
import type {Game} from './game';

// Curated possessions run through the same resolver and animations as Tip off.
// The fixed rolls never enter the live match or its history.
export async function highlights(game:Game,call:(id:number,text:string)=>void){
  const review=get('review') as HTMLButtonElement;
  const exit=new AbortController();
  const original=review.onclick;
  game.replay=exit.signal;
  review.onclick=()=>exit.abort();
  review.setAttribute('aria-label','Exit highlights');
  review.classList.add('reel');
  get('time').textContent='Demo';
  get('time').classList.remove('urgent');
  get('period').textContent='';
  get('phase').textContent='Highlights';
  get('surface').style.setProperty('--seconds','"24"');
  get('us').textContent=get('them').textContent='0';
  get('hand').replaceChildren();
  game.prepare(0);
  async function start(away:boolean){
    get('time').textContent='Demo';
    get('time').classList.remove('urgent');
    get('surface').style.setProperty('--seconds','"24"');
    get('match').classList.toggle('away',away);
    const s=setup('check',1,'help');
    await game.takeCourt(s,away,true);
    return s;
  }
  async function play(s:State,away:boolean,lane:Lane,guard:Lane,roll:number,lastShot=false){
    game.decision();
    const b=board(s,away?surge:roster,away?roster:surge,lastShot?1:24);
    const p=b.plays.find(v=>v.lane===lane)!,g=b.guards.find(v=>v.lane===guard)!;
    const r=resolve(b,p,g,roll,1);
    game.callout.start(onCourtRead(b,p,g,r,away));
    if(r.steal!==undefined){
      await game.intercept(s,p.action.kind!=='drive',r.steal);
    }else if(r.next){
      await game.move(s,r.move!,r.next,g,r);
      return r.next;
    }else{
      function clock(seconds:string){
        get('time').textContent='0:'+seconds;
        get('time').classList.add('urgent');
        get('surface').style.setProperty('--seconds','"'+seconds+'"');
      }
      if(lastShot)clock('01');
      const shot=await game.finish(s,r.shot!,result=>{
        const score=get(away?'them':'us');
        score.textContent=String(Number(score.textContent)+result.points);
      },{response:r.response!,lastShot,ability:r.ability,onBuzzer:()=>clock('00')});
      if(!lastShot&&!shot.points)await game.rebound(s,DUKE);
    }
  }
  const clips:[number,string,()=>Promise<void>][]=[
    [FINN,'Finn shoots over the closeout.',async()=>{
      const wing=await play(await start(false),false,'wing','point',.2);
      await play(wing!,false,'shot','shot',.65);
    }],
    [FINN,'Finn jumps to block the three.',async()=>{
      const wing=await play(await start(true),true,'wing','point',.2);
      await play(wing!,true,'shot','shot',.999);
    }],
    [FINN,'One second left. Can Finn beat the buzzer?',async()=>{
      const wing=await play(await start(false),false,'wing','point',.2);
      await play(wing!,false,'shot','shot',.01,true);
    }],
    [RUDY,'Rudy chases down Ace at the rim.',async()=>{
      const lane=await play(await start(true),true,'drive','wing',.34);
      await play(lane!,true,'rim','rim',.999);
    }],
    [DUKE,'Fast break! Kai lobs it to Duke.',async()=>{
      get('match').classList.remove('away');
      const rush=await game.cross(false,{cause:'block',owner:DUKE},'push',true,(_,wing)=>setup('rush',wing,'help',1));
      const lane=await play(rush,false,'drive','wing',.27);
      await play(lane!,false,'lob','lob',.22);
    }],
    [KAI,'Kai strips the ball on the drive.',async()=>{
      await play(await start(true),true,'drive','drive',.999);
    }],
    [FINN,'Duke sets the screen. Finn fires from the corner.',async()=>{
      const point=await play(await start(false),false,'point','wing',.3);
      const screen=await play(point!,false,'screen','wing',.2);
      const corner=await play(screen!,false,'wing','lob',.2);
      await play(corner!,false,'shot','cut',.12);
    }],
    [KAI,'Kai cuts off the drive. Rio misses from deep.',async()=>{
      const lane=await play(await start(true),true,'drive','drive',.65);
      const corner=await play(lane!,true,'wing','rim',.22);
      await play(corner!,true,'shot','cut',.94);
    }],
    [JAX,'Jax finds the cutter with a no-look pass.',async()=>{
      const point=await play(await start(false),false,'point','wing',.2);
      const cut=await play(point!,false,'cut','wing',.2);
      await play(cut!,false,'rim','lob',.21);
    }],
    [DUKE,'Bo finishes above the rim for Surge.',async()=>{
      const lane=await play(await start(true),true,'drive','wing',.3);
      await play(lane!,true,'lob','rim',.19);
    }],
    [KAI,'Kai beats his man and finishes through contact.',async()=>{
      const lane=await play(await start(false),false,'drive','drive',.21);
      await play(lane!,false,'rim','rim',.1);
    }]
  ];
  try{
    for(const [index,[id,text,show]] of clips.entries()){
      review.innerHTML='<b>Highlights</b> '+(index+1)+' / '+clips.length;
      call(id,text);
      await show();
    }
  }catch(err){
    if(!exit.signal.aborted||err!==exit.signal.reason)throw err;
  }finally{
    game.replay=undefined;
    game.prepare(0);
    review.classList.remove('reel');
    review.setAttribute('aria-label','View play history');
    review.onclick=original;
  }
}

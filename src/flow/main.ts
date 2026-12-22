import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/barlow-condensed/900-italic.css';
import '@fontsource/jersey-10/400.css';
import './style.css';
import './title.css';
import './pregame.css';
import { avatarURL, loadAtlas } from '../pixel/sprites';
import { initIcons } from '../pixel/pxicons';
import { sfx, unlockAudio } from '../audio';
import { actor, read, type FinishResult } from './reads';
import { matchup, rivals, type Focus } from './rivals';
import { actionSeconds, matchActions, attemptsAt, balls, check, react, roster, GLASS, KAI, FINN, DUKE, type Shot, type Point, type Action, type State } from './plays';
import { looks } from './court';
import { hoop, project, screen, spread } from './geometry';
import { positionFlags } from './flags';
import { Game } from './game';
import { paintSunset } from './skyline';
import { bindControls, boardHTML, showBrief, showResult, showMatchResult } from './scoreboard';

import { advance, breakState, clock, credit, final, newPeriod, counters, counterplay, liveBall, opening, period, recovery, reveal, secondChance,
  threat, tipoff, wingPass, wingSetup, type Change, type Break, type Response, type Score, type Threat } from './match';

const app=document.querySelector<HTMLElement>('#app')!;
const get=(id:string)=>document.getElementById(id)!;
const key='turnball-3v3-flow-best-v1';
let best=0;
try { best=Number(localStorage.getItem(key))||0; } catch { /* Private browsing. */ }

function setTeam(id:number){
  const rival=rivals[id];
  const change=get('change');
  const prefix=get('start').classList.contains('results')?'Next':'VS';
  change.innerHTML='<small>'+prefix+'</small> '+rival.name+' <span aria-hidden="true">↻</span>';
  change.setAttribute('aria-label','Opponent '+rival.name+'. Change opponent');
  get('rival').innerHTML='<small>VS</small> '+rival.name;
  get('scout').innerHTML='<strong>'+rival.name+'</strong> '+rival.note+' '+rival.offense;
  app.style.setProperty('--rival',rival.kit[3]);
  app.style.setProperty('--rival-edge',rival.kit[2]);
}
function hud(score:number,ball:number){
  const pts=get('score');
  if(score>Number(pts.textContent)) {
    pts.classList.remove('scored');
    void pts.offsetWidth;
    pts.classList.add('scored');
  }
  pts.textContent=String(score);
  get('count').textContent='Ball '+ball+'/'+balls;
  document.querySelectorAll('#balls svg').forEach((el,k)=>{
    el.classList.toggle('used',k+1<ball);
    el.classList.toggle('current',k+1===ball);
  });
}
function call(who:number, text:string, live=false){
  const player=roster[who];
  const el=get('call');
  el.classList.toggle('live',live);
  el.innerHTML=`<div class="identity"><img alt="" src="${avatarURL(looks[who])}"><div><b>${player.name}</b><small>${player.role}</small></div></div><span>${text}</span>`;
}
function report(result:FinishResult,ball:number) {
  const {who,reason,points}=result;
  call(who,reason);
  const rec=get('last');
  rec.hidden=false;
  rec.innerHTML=`<strong>Ball ${ball} · ${roster[who].name} ${points?'+'+points:'0 pts'}</strong> ${reason}`;
}
type Pick<T>={value:T; label:string; grade:string; at:Point; who:number; detail:string; glass?:boolean; signature?:boolean};
function pick<T>(items:Pick<T>[],current:number,summary:string,players:Point[],ring?:Point):Promise<T>{
  const floor=get('choices');
  call(current,summary);
  return new Promise(resolve=>{
    const buttons:HTMLButtonElement[]=[];
    const layout=()=>positionFlags(buttons,items,players,ring);
    const resize=new ResizeObserver(layout);
    for(const {value,label,grade,who,detail,glass,signature} of items){
      const el=document.createElement('button');
      el.className='pick'+(glass?' glass':'')+(signature?' signature':'');
      buttons.push(el);
      el.dataset.pressure=grade;
      el.innerHTML='<span>'+label+'</span><small>'+grade+'</small>';
      el.setAttribute('aria-label',[label,roster[who].name,grade].join(' · '));
      el.setAttribute('aria-description',detail);
      const explain=()=>call(who,detail);
      const restore=()=>{if(el.isConnected)call(current,summary);};
      // A stationary pointer after a pass should not hide the defensive read.
      el.onpointermove=e=>{if(e.pointerType==='mouse' && !el.classList.contains('inspect')){
        el.classList.add('inspect');explain();
      }};
      el.onpointerleave=()=>{el.classList.remove('inspect');restore();};
      el.onfocus=()=>{if(el.matches(':focus-visible'))explain();};
      el.onblur=restore;
      el.onclick=()=>{
        sfx.tap();
        resize.disconnect();
        floor.replaceChildren();
        resolve(value);
      };
      floor.append(el);
    }
    layout();
    resize.observe(floor);
  });
}
function anchors(s:State,away:boolean){
  return {ring:screen(hoop(away),away),players:spread(s.p).map(p=>screen(project(p,away),away))};
}
function choose(s:State,seconds=60):Promise<Action>{
  const {ring,players}=anchors(s,false);
  const items=matchActions(s,seconds).map(a=>{
    const {pressure,detail}=read(s,a),glass=a.target===GLASS;
    const grade=(s.phase==='rush'||s.phase==='check') && a.kind==='three'?'Long range':pressure;
    const signature='signature' in a && !!a.signature;
    return {value:a,label:a.label,grade,who:actor(s,a),signature,
      detail:seconds<=3 && !('next' in a)?'Last shot · '+detail:
        seconds<=10?detail+' · '+actionSeconds(a)+'s':detail,
      glass,at:glass?ring:players[a.target]};
  });
  const special=items.find(a=>a.signature);
  // The gold flag names the move. Keep the defensive read visible so
  // a signature doesn't hide an open teammate or an incoming closeout.
  const cue=special?.who===KAI?'Kai can sidestep.':special?.who===FINN?'Quick release.':
    special?.who===DUKE && !s.read.includes('Duke')?'Duke rolls.':'';
  const summary=cue && s.read.length+cue.length<48?s.read+' '+cue:s.read;
  return pick(items,s.h,seconds<=2?'Beat the buzzer!':summary,players,ring);
}
function defend(s:State,t:Threat) {
  const {ring,players}=anchors(s,true);
  return pick(counters(s,t).map(({value,label,protect,target,who,why})=>{
    const glass=target===GLASS;
    return {value,label,grade:'vs '+protect,who,detail:why,glass,at:glass?ring:players[target]};
  }),s.h,t.hint,players,ring);
}
function fastBreak(p:Point[],lead:boolean,cause:Change['cause'],seconds:number) {
  const cue=cause==='steal'?'Steal!':cause==='block'?'Block recovered!':'Defensive rebound.';
  return pick<Break>([
    {value:'push',label:'Push',grade:'Pace',at:p[KAI],who:KAI,detail:'Attack early or pull up from deep.'},
    {value:'outlet',label:'Long pass',grade:lead?'Open':'Contested',at:p[FINN],who:FINN,
      detail:lead?'Hit Finn before they get back.':'A defender can catch up to Finn.'},
    {value:'set',label:'Set up',grade:seconds<=6?'Shoot':'Screen',at:p[DUKE],who:DUKE,
      detail:seconds<=6?'Set up a deep shot before the horn.':'Slow down and bring Duke into the play.'},
  ],KAI,cue+(lead?' Finn is ahead.':' They’re tracking Finn.'),p);
}

function showClock(score:Score){
  get('count').textContent=period(score.half)+' · '+clock(score.left);
  get('count').classList.toggle('clutch',score.left<=6);
}
function scoreboard(score:Score,team:number,phase:string){
  const [ours,theirs]=score.points;
  get('score').textContent=String(ours);
  get('rival').innerHTML=rivals[team].name+' <b>'+theirs+'</b>';
  showClock(score);
  get('phase').textContent=phase;
  get('match').classList.toggle('defending',score.side===1);
}
async function playMatch(game:Game,team:number) {
  const score=tipoff(Math.random()<.5?0:1),attempts:Focus[]=[];
  const name=rivals[team].name;
  let change:Change|undefined;
  // Charge game seconds to completed actions, animating the clock only
  // on active frames. Reserve the last tick for the shot on a short trip.
  async function timed<T>(cost:number,play:()=>Promise<T>,finish=false){
    const from=score.left;
    const used=Math.min(cost,from-(finish?0:1));
    let elapsed=0;
    game.onFrame=dt=>{
      elapsed+=dt;
      const left=from-Math.min(used,Math.floor(elapsed*2.35));
      if(score.left!==left){score.left=left;showClock(score);}
    };
    try{return await play();}
    finally{
      game.onFrame=undefined;
      score.left=from-used;
      showClock(score);
    }
  }

  game.prepare(team);
  scoreboard(score,team,'Tip-off');
  get('match').classList.remove('defending');
  get('call').innerHTML='<span>Two 1-minute halves · The clock stops while you choose.</span>';
  await showBrief(get('brief'),score,name);
  call(DUKE,'Duke goes up for the tip.',true);
  await game.jumpBall(score.side===1,()=>{
    scoreboard(score,team,score.side===1?'Defense':'Offense');
    call(DUKE,score.side===1?name+' win the tip.':'Duke tips it to Kai!',true);
  });
  for(;;){
    const {round,side}=score,away=side===1;
    const update=(phase=away?'Defense':'Offense')=>scoreboard(score,team,phase);
    const defense=matchup(team,attempts);
    const live=!!change && liveBall(change.cause);
    const start=opening(team,round,live,Math.random());
    let state:State,assist=-1;
    if(change){
      const trip=change,{cause}=trip;
      const lead=away || (defense.focus!=='arc' && (cause==='steal'||cause==='block'||team!==1));
      const hurry=score.left<=4;
      const afterCross=score.left-3;
      const decide=live && !away && !hurry?(p:Point[])=>fastBreak(p,lead,cause,afterCross):undefined;
      update(hurry?'Last shot':live?'Fast break':'Inbound');
      call(trip.owner,away?name+(live?' on the break.':' brings it up.'):
        live?'We secured the ball.':'Our inbound.',true);
      const setup=(way:Break)=>breakState(round,away?start.s.defense:defense,way,lead);
      state=await timed(live?3:4,()=>game.cross(away,trip,hurry?'push':away?start.way:'set',lead,setup,decide));
      if(!away && state.h===FINN)assist=KAI;
    }else{
      state=check(round,away?start.s.defense:defense);
      update();
      if(score.half>1)call(KAI,away?name+' ball.':'We start with the ball.',true);
      await timed(3,()=>game.takeCourt(state,away,score.half>1));
    }
    update();
    if(away && start.pass && score.left>4){
      const wing=wingSetup(state);
      call(FINN,'They swing it out to the wing.',true);
      await timed(2,()=>game.move(state,wingPass,wing));
      state=wing;
    }
    let second=false;
    for(;;){
      let shot:Shot,reply:Response|undefined;
      if(score.left<=3)update('Last shot');
      if(away) {
        const needThree=score.half>=2 && score.left<=9 && score.points[0]-score.points[1]===3;
        const t=threat(state,team,score.left<=3?0:Math.random(),score.left<=3?1:Math.random(),needThree && score.left>3);
        await timed(1,()=>game.telegraph(state,t));
        const choice=await defend(state,t);
        const response=counterplay(state,t,choice,Math.random());
        reply=response;
        const marker=choice==='steal'?t.receiver:state.h;
        call(marker,reveal(t,choice),true);
        state=await game.commit(state,t,choice,response.matched);
        if(!response.play)response.end=state;
        if(response.steal){
          score.steals++;
          score.lines[marker].stops++;
          change={cause:'steal',owner:marker};
          await timed(2,()=>game.intercept(state,t.intent==='pass',marker),true);
          recap(score,response.result.reason,marker,'Steal');
          break;
        }
        const move=response.play;
        if(move)await timed(actionSeconds(move),()=>game.move(state,move,response.end));
        state=response.end;
        shot=response.shot;
      }else{
        const a=await choose(state,score.left);
        call(actor(state,a),a.label,true);
        if('next' in a){
          const next=react(state,a,Math.random());
          assist=next.h!==state.h?state.h:-1;
          await timed(actionSeconds(a),()=>game.move(state,a,next));
          state=next;
          continue;
        }
        shot=a;
        if(shot.target===DUKE)assist=state.h;
        attempts.push(attemptsAt(shot));
      }
      const cost=score.left<=3?score.left:actionSeconds(shot);
      const lastShot=cost>=score.left;
      const result=await timed(cost,()=>game.finish(state,shot,r=>{
        const player=reply?reply.defender-3:r.who;
        credit(score,shot,r,assist,player);
        update();
        const label=away?name:roster[r.who].name;
        recap(score,r.reason,player,label+(r.points?' +'+r.points:' · 0 pts'));
      },{response:reply,lastShot}),true);
      if(!score.left)break;
      const next=recovery(state,shot,result,second,Math.random());
      if(next==='again'){
        second=true;
        const board=secondChance(state);
        if(!away){score.rebounds++;score.lines[DUKE].boards++;}
        assist=-1;
        await game.rebound(state,DUKE,board);
        update('2nd chance');
        state=board;
        continue;
      }
      change=next;
      if(next.cause==='block'||next.cause==='board'){
        if(away && next.cause==='board'){score.rebounds++;score.lines[next.owner].boards++;}
        await game.rebound(state,next.owner);
      }
      break;
    }
    if(score.left>0){advance(score);continue;}
    if(final(score)){
      update('Final');
      await game.horn('Full time',score.points[0]>score.points[1]);
      break;
    }
    const label=score.half===1?'Half time':'Overtime';
    update(label);
    await game.horn(label);
    get('call').innerHTML='<span>'+(score.starter===1?'Your ball':name+' ball')+
      ' to start '+(score.half===1?'the second half.':'overtime.')+'</span>';
    await showBrief(get('brief'),score,name);
    newPeriod(score);
    change=undefined;
  }
  showMatchResult(get('res'),score,name);
}
function recap(score:Score,reason:string,who:number,label:string){
  call(who,reason);
  const rec=get('last');
  rec.hidden=false;
  rec.innerHTML='<strong>'+period(score.half)+' '+clock(score.left)+' · '+label+'</strong> '+reason;
}
function keyboard(e:KeyboardEvent){
  if(e.repeat || document.querySelector('#rules[open]'))return;
  const btns=Array.from(document.querySelectorAll<HTMLButtonElement>('.pick'));
  if(!btns.length)return;
  const index=btns.findIndex(btn=>btn===document.activeElement);
  if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
    e.preventDefault();
    const step=e.key==='ArrowRight'?1:-1;
    btns[index<0?0:(index+step+btns.length)%btns.length].focus({preventScroll:true});
  }
}
async function practice(game:Game,team:number){
  const scores:number[]=[];
  const attempts:Focus[]=[];
  let score=0;
  for(let ball=1;ball<=balls;ball++){
    let state=check(ball,matchup(team,attempts));
    hud(score,ball);
    if(ball===1)call(state.h,'New possession',true);
    await game.start(state,ball===1);
    for(;;){
      const a=await choose(state);
      call(state.h,a.label,true);
      if('next' in a) {
        const next=react(state,a,Math.random());
        await game.move(state,a,next);
        state=next;
      } else {
        const {points}=await game.finish(state,a,r=>report(r,ball));
        attempts.push(attemptsAt(a));
        scores.push(points);
        score+=points;
        hud(score,ball);
        break;
      }
    }
  }
  showResult(get('res'),score,best,scores);
  if(score>best){
    best=score;
    try{ localStorage.setItem(key,String(best)); } catch { /* Best stays in memory. */ }
  }
}
async function run(){
  await Promise.all([loadAtlas(),initIcons(),document.fonts.load('20px "Jersey 10"'),
    document.fonts.load('italic 900 20px "Barlow Condensed"')]);
  app.innerHTML='<main class="trio">'+boardHTML(best)+'</main>';
  const root=app.firstElementChild as HTMLElement;
  const game=new Game(root);
  paintSunset(root,looks.slice(0,3));
  bindControls(root);
  window.addEventListener('keydown',keyboard);
  const start=get('start'),go=get('go'),match=get('match');
  let team=0;
  setTeam(team);
  get('change').onclick=()=>{
    team=(team+1)%rivals.length;
    setTeam(team);
    sfx.tick();
  };
  for(;;){
    start.classList.add('show');
    match.inert=true;
    const full=await new Promise<boolean>(resolve=>{
      const launch=(matchMode:boolean)=>{unlockAudio();sfx.tap();resolve(matchMode);};
      go.onclick=()=>launch(true);
      get('practice').onclick=()=>launch(false);
    });
    if(document.activeElement instanceof HTMLElement)document.activeElement.blur();
    start.classList.remove('show');
    match.inert=false;
    match.classList.toggle('full',full);
    match.classList.remove('defending');
    get('count').classList.remove('clutch');
    get('last').hidden=true;
    get('score').classList.remove('scored');
    if(full)await playMatch(game,team);
    else await practice(game,team);
    start.classList.add('results');
    team=(team+1)%rivals.length;
    setTeam(team);
  }
}
app.textContent='Loading…';
run().catch(error=>{console.error(error);app.textContent='Unable to load Flow. Refresh to try again.';});

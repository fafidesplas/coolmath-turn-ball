import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/barlow-condensed/800-italic.css';
import '@fontsource/barlow-condensed/900-italic.css';
import '@fontsource/jersey-10/400.css';
import '../pixel/style.css';
import './style.css';
import './arcade.css';
import './game.css';
import { loadAtlas } from '../pixel/sprites';
import { icon as pic, initIcons } from '../pixel/pxicons';
import { sfx,unlockAudio } from '../audio';
import { boardHTML, coverHTML, showResult, bindControls, flame } from './scoreboard';
import { paintSunset } from './skyline';
import { Match, looks } from './match';
import { Controls } from './controls';
import { five, roles, tipoff, linkKey, type State } from './rules';

import { career, record, settle, teamRoom } from './team';

const app=document.querySelector<HTMLElement>('#app')!;
const get=(id:string)=>document.getElementById(id)!;
const total=6;
let score=0;
function hud(s:State){
  const pts=get('s0');
  if(score>Number(pts.textContent)) {
    pts.classList.remove('scored');void pts.offsetWidth;pts.classList.add('scored');
  }
  pts.textContent=String(score);
  get('possn').textContent=`${s.ball}/${total}`;
  document.querySelectorAll('.ball-strip svg').forEach((el,k)=>{
    el.classList.toggle('used',k+1<s.ball);el.classList.toggle('current',k+1===s.ball);
  });
  const n=s.clock;
  get('clock').textContent=String(n);
  get('moves').setAttribute('aria-label',`${n} turns left`);
  get('moves').classList.toggle('low',n<3);
  document.querySelectorAll('.clock-strip i').forEach((el,k)=>el.classList.toggle('spent',k>=n));
  const combo=get('combo');
  combo.innerHTML=s.chain?`${flame}<span>Combo</span><b>×${s.chain}</b>`:'<span class="league">5v5</span>';
  combo.classList.toggle('hot',s.chain>=3);
}
async function run(){
  await Promise.all([loadAtlas(),initIcons(['t_pnr','t_dunk','t_lob','t_backdoor','t_hesi']),document.fonts.load('20px "Jersey 10"')]);
  app.innerHTML=`<div class="screen match-screen trio five">
    ${boardHTML(false,'','')}
    <div id="floor"><div id="touch" hidden></div><div id="card" role="menu" aria-label="Plays" hidden></div><div id="hint" role="status" hidden></div></div>
    <div id="banner" role="status" class="banner"></div>
    ${coverHTML(false,record.best)}
  </div>`;
  const root=app.firstElementChild as HTMLElement;
  paintSunset(root,looks.slice(0,5));
  const game=new Match(root),controls=new Controls(root,game);
  bindControls(root);
  const refresh=teamRoom(root);
  const start=get('start'),go=get('go'),hudEl=get('hud');
  for(;;){
    hudEl.inert=true;game.running=false;
    start.classList.add('show');
    await new Promise<void>(resolve=>{go.onclick=()=>{unlockAudio();sfx.tap();resolve();};});
    go.blur();start.classList.remove('show');hudEl.inert=false;
    score=0;
    const line:number[]=[], earned=five.map(()=>0);
    let boards=0;
    for(let ball=1;ball<=total;ball++){
      let state=tipoff(ball,career),note='';
      hud(state);await game.start(state,ball===1);
      for(;;){
        hud(state);
        const q=await controls.ask(state,note);
        hud({...state,clock:state.clock-1});
        const result=await game.play(state,q);
        note=result.result;
        if(result.caught!==undefined) {
          const index=linkKey(state.h,result.caught);
          career.links[index]=Math.min(2,career.links[index]+1);
          if(career.links[index]===2 && !q.linked)note=`${roles[state.h].name} + ${roles[result.caught].name} in sync · safer passes`;
        }
        earned[state.h]++;
        if(q.who!==state.h)earned[q.who]++;
        if(result.board!==undefined){boards++;earned[result.board]+=2;}
        if(result.next){state=result.next;continue;}
        score+=result.pts;
        if(result.pts)earned[q.who]+=2;
        line.push(result.pts);
        hud({...state,clock:0,chain:state.chain+Number(q.kind==='lob'&&!!result.pts)});
        break;
      }
    }
    const previous=record.best;
    const news=settle(earned,score);
    refresh();
    if(news.length)sfx.levelUp();
    start.classList.add('results');
    showResult(get('res'),score,previous,line);
    get('res').insertAdjacentHTML('beforeend',`<p class="growth">${boards} offensive reb. · ${news.join(' · ')||'Training XP saved'}</p>`);

    go.innerHTML=`${pic('play',32)} Play again`;
  }
}
app.innerHTML='<div class="screen boot"><p>LOADING...</p></div>';
run().catch(error=>{console.error(error);app.textContent='Unable to load Sunset Five. Refresh to try again.';});

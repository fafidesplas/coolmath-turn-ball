import {soundOn,setSound,unlockAudio,sfx} from '../audio';
import {icon} from '../pixel/pxicons';
import {face} from './closeup';
import {roster,record,players,level,rivals,lessons,saved,unspent,demo,levelAt} from './team';
import {manage} from './management';
import {bracket,sidePicker,cupTitle,statusLine} from './club';
import {nextGame,opponent} from './league';
import './club.css';
import {clock,period,type Score} from './match';
export const get=(id:string)=>document.getElementById(id)!;
const ico=(name:string)=>icon(name,32);
export function shell(){
  return `<canvas id="stands" aria-hidden="true"></canvas>
  <main class="arena">
    <section id="match" hidden>
      <header id="hud">
        <div class="team us"><i aria-hidden="true"></i><span>YOU</span><b id="us">0</b></div>
        <div id="clock"><span id="time"></span><b><span id="period"></span><span id="phase"></span></b></div>
        <div class="team them"><b id="them">0</b><span id="rival"></span><svg aria-hidden="true" viewBox="-16 -13 32 27"><path fill="currentColor" d="M-16 7 C-7 6 -7 -12 7 -10 Q13 -9 14 -3 Q9 -7 5 -2 Q4 2 11 2 L15 1 Q8 10 -2 6 L-8 5 Z M-13 9 Q-5 5 0 8 Q6 11 11 7 Q6 14 -2 11 Q-6 9 -13 9"/></svg></div>
        <div class="controls"><button class="audio"></button><button class="help" aria-label="How to play">?</button></div>
      </header>
      <div id="court"><div id="surface" aria-hidden="true"></div><canvas id="wood" aria-label="White attacks right and defends left. Gold marks the ball handler."></canvas>
        <div id="choices" role="group" aria-label="Plays"></div><div id="banner" role="status"></div>
      </div>
      <div id="call" role="status"></div>
    </section>
    <section id="menu">
      <header id="tools">
        <div class="front"><button id="squad">${ico('team')} Squad</button>
        <button id="market">${ico('coin')} Market <span></span></button></div>
        <div class="controls"><button id="bracket">${ico('trophy')} Playoffs</button><button class="audio"></button><button class="help" aria-label="How to play">?</button></div>
      </header>
      <div class="poster">
        <h1 aria-label="Turn Ball 5v5 Flow"><span>Turn Ball</span><em>5v5</em><b>Flow</b></h1>
        <div id="starters"></div>
        <div id="road"></div>
        <div class="matchup"><button id="change"></button><span id="scout"></span></div>
        <button id="go" class="go">${ico('play')} Tip off</button>
        <div class="foot"><button id="practice">Practice</button><button id="friendly">Exhibition</button><button id="replay">Tutorial</button><button class="help">How to play</button></div>
      </div>
    </section>
    <section id="report" hidden></section>
  </main>
  <dialog id="season" aria-labelledby="league-title"></dialog>
  <dialog id="management" aria-labelledby="mp-name"></dialog>
  <dialog id="guide" aria-labelledby="heading"></dialog>`;
}
const dialog=()=>get('guide') as HTMLDialogElement;
const head=(title:string)=>`<form method="dialog"><button class="close" aria-label="Close">×</button></form><h2 id="heading" tabindex="-1" autofocus>${title}</h2>`;

function starters(){
  get('starters').innerHTML=roster.map((p,i)=>`<button class="starter" data-player="${i}" style="--i:${i}" aria-label="${p.name}, ${p.role}. ${p.skill}. Player details">
    ${face(record.team[i])}<b class="number">#${p.no}</b><span class="rank">LV ${level(record.team[i])}${unspent(record.team[i])?'<i>+'+unspent(record.team[i])+'</i>':''}</span>
    <span class="bio"><small>${p.role}</small><strong>${p.name}</strong>
    <b>${p.skill}</b><span>${p.setup}</span></span></button>`).join('');
  get('market').querySelector('span')!.textContent=String(record.credits);
  if(!saved)get('road').textContent=statusLine();
}
export function controls(){
  const audio=document.querySelectorAll<HTMLButtonElement>('.audio');
  function refresh(){audio.forEach(b=>{
    b.setAttribute('aria-label',soundOn()?'Mute sound':'Enable sound');
    b.innerHTML=ico(soundOn()?'soundOn':'soundOff');
  });}
  refresh();
  audio.forEach(b=>b.onclick=()=>{setSound(!soundOn());if(soundOn()){unlockAudio();sfx.tap();}refresh();b.blur();});
  document.querySelectorAll<HTMLButtonElement>('.help').forEach(b=>b.onclick=()=>{
    const d=dialog();
    d.innerHTML=head('How to play')+`<p>You wear white. Attack right, defend left. The gold ring follows the ball. Pick a flag or tap its player. The clock stops at every choice.</p>
    <h3>Set up a finish</h3><p>The bottom of a flag tells you what it creates. A portrait shows who will catch the pass. A star marks a signature play. Use it whenever the setup is there. The shot can still miss.</p>
    ${roster.map(p=>`<p><b>${p.name} · ${p.skill}</b><br>${p.setup}. ${p.edge}</p>`).join('')}
    <h3>Read the screen</h3><p>When both defenders follow your guard, throw the lob to Duke. If the big drops back with Duke, take the pull-up. Repeated finishes draw extra attention.</p>
    <h3>Read the ball</h3><p>Mark up keeps everyone covered. Send help to force a pass inside. Then rotate for a block or box out for the rebound. Jump pass when the guard looks to the wing. They can answer a steal with a back cut. Switch to pick it up.</p>
    <h3>Playoffs</h3><p>Choose East or West after the tutorial. Win four games in a row to claim the title. Open Squad to spend one upgrade point per level. Starters earn XP in matches. Train anyone on the team for 100 credits. Sign free agents in Market. Practice and tutorial replays do not give rewards.</p>
    <h3>Game clock</h3><p>Two 60-second halves. A tie adds 20 seconds. Passes take two seconds, drives three and screens four. A shot in the last three seconds ends the period. Practice gives you six attacks.</p>
    <p>Hover, hold a flag or use ← → to preview. Green arrows show footwork, yellow dashes show passes and a white arc shows a shot. A spark marks the teammate to watch. Enter commits. Esc closes this guide.</p>
    <form method="dialog"><button class="go">Got it</button></form>`;
    d.showModal();d.scrollTop=0;
  });
  get('market').onclick=()=>manage(starters,'market');
  get('squad').onclick=()=>manage(starters);
  get('starters').onclick=e=>{
    const b=(e.target as Element).closest<HTMLButtonElement>('[data-player]');if(b)manage(starters,'squad',record.team[Number(b.dataset.player)]);
  };
  addEventListener('keydown',e=>{
    if(document.querySelector('dialog[open]')||e.repeat)return;
    const opts=[...document.querySelectorAll<HTMLButtonElement>('.pick')];
    if(opts.length&&(e.key==='ArrowLeft'||e.key==='ArrowRight')){
      e.preventDefault();
      const at=opts.findIndex(b=>b===document.activeElement);
      opts[at<0?0:(at+(e.key==='ArrowLeft'?-1:1)+opts.length)%opts.length].focus({preventScroll:true});
    }else if(e.key==='Enter'&&!(document.activeElement instanceof HTMLButtonElement)&&!get('menu').hidden)get('go').click();
  });
}
export type Mode='league'|'tutorial'|'practice'|'exhibition';
let showDemo=demo;
export async function welcome(initial:number,showCup=false,ending?:{points:number[];first:boolean}){
  let team=initial;
  const show=()=>{
    starters();
    const cup=record.cup,game=cup&&nextGame(cup);
    const rival=game?opponent(game):!record.intro?0:team;
    const change=get('change') as HTMLButtonElement;
    change.disabled=!!game||!record.intro;
    change.innerHTML='<small>VS</small> '+rivals[rival].name+(change.disabled?'':' <span aria-hidden="true">↻</span>');
    change.setAttribute('aria-label',(change.disabled?'Opponent, ':'Change practice opponent, ')+rivals[rival].name);
    get('scout').textContent=game?rivals[rival].note:!record.intro?'Steal the pass. Beat the buzzer.':'Practice · '+rivals[rival].note;
    get('road').innerHTML=(demo?'Demo · ':'')+statusLine();
    get('go').innerHTML=ico('play')+(game?'Play '+cupTitle(cup!):!record.intro?'Play tutorial':cup?'New run':'Choose conference');
    get('replay').hidden=!record.intro;
    get('bracket').hidden=!cup;
    document.documentElement.style.setProperty('--opponent',rivals[rival].color);
  };
  show();
  get('menu').hidden=false;
  get('bracket').onclick=()=>record.intro?bracket(show):get('go').click();
  get('change').onclick=()=>{
    team=(team+1)%rivals.length;show();sfx.tap();
  };
  if(ending&&!record.cup)sidePicker(show,ending.points,ending.first);
  else if(showCup)bracket(show);
  else if(showDemo){showDemo=false;manage(starters);}
  const mode=await new Promise<Mode>(resolve=>{
    get('go').onclick=()=>{
      if(!record.intro)resolve('tutorial');
      else if(record.cup&&nextGame(record.cup))resolve('league');
      else sidePicker(show);
    };
    get('practice').onclick=()=>resolve('practice');
    get('replay').onclick=()=>resolve('tutorial');
    get('friendly').onclick=()=>{
      const d=dialog();
      d.innerHTML=head('Exhibition')+'<p>Earn XP and credits without changing the bracket.</p><div class="opponents">'+rivals.map((r,i)=>`<button data-index="${i}" style="--jersey:${r.color}">${r.name}<small>${r.note}</small></button>`).join('')+'</div>';
      d.querySelectorAll<HTMLButtonElement>('[data-index]').forEach(b=>b.onclick=()=>{
        d.close();team=Number(b.dataset.index);resolve('exhibition');
      });
      d.showModal();d.scrollTop=0;
    };
  });
  if(mode==='tutorial')team=0;
  if(mode==='league')team=opponent(nextGame(record.cup!)!);
  if(mode==='practice'&&record.cup&&nextGame(record.cup))team=opponent(nextGame(record.cup)!);
  unlockAudio();sfx.tap();
  get('menu').hidden=true;get('match').hidden=false;
  get('rival').textContent=rivals[team].name;
  get('match').style.setProperty('--visitor',team===0?'#d93823':rivals[team].kit[0]);
  document.documentElement.style.setProperty('--opponent',rivals[team].color);
  return {team,mode};
}
export function time(s:Score){
  get('time').textContent=clock(s.left);
  get('period').textContent=period(s.half)+' / ';
  get('surface').style.setProperty('--seconds','"'+String(s.left).padStart(2,'0')+'"');
  get('time').classList.toggle('urgent',s.left<=6);
}
export function hud(s:Score,phase:string,practice=false){
  get('us').textContent=''+s.points[0];
  get('them').textContent=practice?'–':String(s.points[1]);
  get('phase').textContent=phase;
  get('match').classList.toggle('away',s.side===1);
  time(s);
  if(practice){
    get('time').textContent='Ball '+s.trip+' / 6';
    get('period').textContent='';
    get('surface').style.setProperty('--seconds','"–"');
  }
}
export async function report(s:Score,team:number,done:boolean,practice:boolean,xp:number[],pay=0,league=false){
  const el=get('report'),[us,them]=s.points;
  const title=practice?'Practice':done?(league&&us<them?'Knocked out':league&&record.cup&&!nextGame(record.cup)?'Champions':us>them?'Victory':'Defeat'):s.half===1?'Half time':'Overtime';
  const next=done?league?'See playoffs':'Continue':s.half===1?'2nd half':'Overtime';
  const ups=record.team.flatMap((id,i)=>done&&!practice&&level(id)>levelAt(record.xp[id]-xp[i])?
    [players[id].name+' · '+(level(id)===2?lessons[i][0]:'Lv '+level(id))]:[]);
  const reviewLabel=()=>{
    const available=players.reduce((total,_,id)=>total+unspent(id),0);
    return available?'Squad · '+available+' upgrade'+(available===1?'':'s')+' ready':'Review squad';
  };
  const note=practice?'Six possessions · Training':done?('+'+pay+' credits · '+(saved?ups.join(' / ')||(demo?'Demo · Session only':'Player XP saved'):'Session only')):
    (s.starter===1?'Your ball':rivals[team].name+' ball')+' · '+(s.half===1?'60':'20')+' seconds';
  el.innerHTML=`<h2>${title}</h2><div class="result">You <b>${us}${practice?' pts':' – '+them}</b> ${practice?'':rivals[team].name}</div>
    <table><thead><tr><th>Starting five</th><th>PTS</th><th>AST</th><th>REB</th><th>Stops</th><th>${done&&!practice?'XP':'★'}</th></tr></thead><tbody>
    ${roster.map((p,i)=>{const l=s.lines[i];return `<tr><th>${face(record.team[i])}${p.name}</th><td>${l.points}</td><td>${l.assists}</td><td>${l.boards}</td><td>${l.stops}</td><td>${done&&!practice?'+'+xp[i]:l.specials}</td></tr>`;}).join('')}</tbody></table>
    <p>${note}</p>${done&&!practice?'<button id="review">'+reviewLabel()+'</button>':''}<button class="go">${ico('play')}${next}</button>`;
  get('match').hidden=true;el.hidden=false;
  const button=el.querySelector<HTMLButtonElement>('.go')!;
  const review=el.querySelector<HTMLButtonElement>('#review');
  if(review)review.onclick=()=>manage(()=>{
    starters();
    review.textContent=reviewLabel();
  },'squad',record.team.find(id=>unspent(id)>0));
  button.focus({preventScroll:true});
  await new Promise<void>(resolve=>{button.onclick=()=>{sfx.tap();resolve();};});
  el.hidden=true;el.replaceChildren();get('match').hidden=done;
}

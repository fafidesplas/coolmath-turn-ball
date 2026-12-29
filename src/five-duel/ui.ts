import {soundOn,setSound,unlockAudio,sfx} from '../audio';
import {icon} from '../pixel/pxicons';
import {face} from './closeup';
import {roster,surge,names,skills} from './team';
// Phone layout, the same query as mobile.css.
export const compact=matchMedia('(max-width:600px) and (orientation:portrait),(max-height:500px) and (orientation:landscape)');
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
      <div id="court"><div id="stage"><div id="surface" aria-hidden="true"></div><canvas id="wood" aria-label="White attacks right and defends left. Gold marks the ball handler."></canvas>
        <div id="choices" role="group" aria-label="Plays"></div></div><div id="banner" role="status"></div>
      </div>
      <div id="call" role="status"></div>
      <button id="review" aria-label="View play history" aria-live="polite" aria-atomic="true"></button>
      <div id="hand" role="group" aria-label="Plays"></div>
    </section>
    <section id="menu">
      <header id="tools">
        <button id="squad">${ico('team')} Ratings</button>
        <div class="controls"><button class="audio"></button><button class="help" aria-label="How to play">?</button></div>
      </header>
      <div class="poster">
        <h1 aria-label="Turn Ball 5v5 Duel"><span>Turn Ball</span><em>5v5</em><b>Duel</b></h1>
        <div id="starters"></div>
        <div class="matchup"><b>YOU</b> vs <strong>SURGE</strong><span>2 × 30s</span></div>
        <button id="go" class="go">${ico('play')} Tip off</button>
        <div class="foot">Both sides pick in secret.<span><button id="highlights">Highlights</button></span><button class="help">How to play</button></div>
      </div>
    </section>
    <section id="report" hidden></section>
  </main>
  <dialog id="guide" aria-labelledby="heading"></dialog>`;
}
const dialog=()=>get('guide') as HTMLDialogElement;
const head=(title:string)=>`<form method="dialog"><button class="close" aria-label="Close">×</button></form><h2 id="heading" tabindex="-1" autofocus>${title}</h2>`;

export function controls(){
  const audio=document.querySelectorAll<HTMLButtonElement>('.audio');
  function refresh(){audio.forEach(b=>{
    b.setAttribute('aria-label',soundOn()?'Mute sound':'Enable sound');
    b.innerHTML=ico(soundOn()?'soundOn':'soundOff');
  });}
  refresh();
  audio.forEach(b=>b.onclick=()=>{setSound(!soundOn());if(soundOn()){unlockAudio();sfx.tap();}refresh();b.blur();});
  get('starters').innerHTML=roster.map((p,i)=>`<button class="starter" style="--i:${i}">
    ${face(i)}<b class="number">#${p.no}</b>
    <span class="bio"><small>${p.role}</small><strong>${p.name}</strong>
    <b>${p.skill}</b><span>${['Drive vs contain','Catch & shoot','Lob vs rim guard','Pass to cutter','Rotate to block'][i]}</span></span></button>`).join('');
  get('squad').onclick=()=>open('ratings');
  document.querySelectorAll<HTMLButtonElement>('.starter').forEach((b,i)=>b.onclick=()=>open('ratings',i));
  document.querySelectorAll<HTMLButtonElement>('.help').forEach(b=>b.onclick=()=>open('rules'));
  get('review').onclick=review;
  // A long press previews a play. It must not open the browser's menu.
  for(const id of ['hand','choices'])get(id).oncontextmenu=e=>e.preventDefault();
  get('rival').textContent='Surge';
  get('match').style.setProperty('--visitor','#cb3227');
  dialog().onclick=e=>{if(e.target===dialog())dialog().close();};
  get('go').onclick=()=>{unlockAudio();sfx.tap();};
}
const rules=`<h3>White attacks right</h3>
  <p>Pick a play on the court. When Surge has the ball, choose what to stop. Hover or hold to see the matchup. Slide off to cancel. The clock stops while you think.</p>
  <h3>Defending in white</h3>
  <p>Orange shows possible moves. Dashes trace the ball, solid arrows show a run. Hover or hold a portrait to see the matchup and the blue shield where your defender will challenge. The other routes stay open.</p>
  <h3>Two hidden choices</h3>
  <p>Surge locks in before your buttons appear. Both teams use the same plays and ratings. Surge can learn your habits from earlier turns.</p>
  <h3>Read the play</h3>
  <p>Contain beats a drive more often. Deny the wing to intercept a pass to the shooter. Guess wrong and you leave space. Even a perfect read can lose to a great player.</p>
  <p>A clean drive or pass gives the next play a boost. A tight catch makes it harder. Box out gives up pressure on the shot for a better chance at the rebound.</p>
  <p class="note">The blue strip shows who read the play and how it ended. Tap it to see how the defense changed the odds. Two 30-second halves, then 12-second overtime periods if tied.</p>`;
function ratings(index?:number){
  const table=(team:typeof roster)=>`<table><thead><tr><th>Rating</th>${team.map((v,i)=>`<th class="${index===i?'focus':''}">${v.name}</th>`).join('')}</tr></thead>
  <tbody>${skills.map(key=>`<tr><th>${names[key]}</th>${team.map((p,i)=>`<td class="${index===i?'focus':''}">${p.ratings[key]>=85?'<b>'+p.ratings[key]+'</b>':p.ratings[key]}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  return (index===undefined?'':`<p><b>${roster[index].skill}</b> · ${roster[index].trigger}</p>`)+
    '<h3>White · You</h3>'+table(roster)+'<h3>Red · Surge</h3>'+table(surge);
}
export const log:string[]=[];
export function review(){open('history');}
type Page='rules'|'ratings'|'history';
function open(page:Page,index?:number){
  const d=dialog();
  d.innerHTML=head('5v5 Duel')+'<nav>'+(['rules','ratings','history'] as const).map(p=>`<button aria-pressed="${page===p}">${p==='rules'?'How to play':p==='history'?'Play history':'Ratings'}</button>`).join('')+'</nav>'+
    (page==='rules'?rules:page==='ratings'?ratings(index):log.slice().reverse().join('')||'<p>Both choices will appear here after you play.</p>');
  d.querySelectorAll('nav button').forEach((b,i)=>b.addEventListener('click',()=>open((['rules','ratings','history'] as const)[i])));
  if(!d.open)d.showModal();
  d.scrollTop=0;
}

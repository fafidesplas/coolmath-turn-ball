import type { Score } from './match';
import { roster } from './plays';
import { icon as pic } from '../pixel/pxicons';
import { soundOn, setSound, unlockAudio, sfx } from '../audio';

const ball = `<svg class="pos-ball" viewBox="0 0 14 14" shape-rendering="crispEdges" aria-hidden="true">
  <path fill="currentColor" d="M4 0h6v1h2v1h1v2h1v6h-1v2h-1v1h-2v1H4v-1H2v-1H1v-2H0V4h1V2h1V1h2z"/>
  <path fill="#191535" d="M0 6h14v1H0zM6 0h1v14H6zM2 2h1v2h1v5H3v2H2V9h1V4H2zm10 0h-1v2h-1v5h1v2h1V9h-1V4h1z"/>
  <path fill="#fff3ba" d="M4 1h2v1H4zm-1 1h1v1H3z"/>
</svg>`;

const soundButton = '<button class="sound-button" aria-label="Mute sound"></button>';
export function boardHTML(record:number) {
  return `<canvas id="skyline" aria-hidden="true"></canvas>
  <div id="match" inert>
    <div id="hud">
      <div id="points"><span id="us">You</span><b id="score">0</b> <span id="pts">PTS</span></div>
      <div id="possession"><span id="count"></span><b id="phase"></b><div id="balls" aria-hidden="true">${ball.repeat(6)}</div></div>
      <div id="rival"></div>
      <div class="controls">${soundButton}<button class="help" aria-label="How to play">?</button></div>
    </div>
    <div id="court">
      <canvas id="wood" aria-label="White attacks right and defends left. Follow the gold ring for possession."></canvas>
      <div id="choices" role="group" aria-label="Plays"></div>
      <div id="banner" role="status"></div>
      <section id="brief" aria-labelledby="team-title" hidden></section>
    </div>
    <div id="call" role="status"></div>
  </div>
  <div id="start" class="show">
    <canvas id="lineup" aria-hidden="true"></canvas>
    <h1 aria-label="Turn Ball 3v3 Flow"><canvas id="brand" aria-hidden="true"></canvas></h1>
    <div id="record" ${!record?'hidden':''}>${pic('trophy',32)} Practice <b>${record}</b></div>
    <button id="change"></button>
    ${soundButton}
    <section id="res" aria-live="polite"></section>
    <button id="go">${pic('play',32)}Play match</button>
    <div id="extras"><button id="practice">Practice</button><button id="guide" class="help">How to play</button></div>
  </div>
  <dialog id="rules" aria-labelledby="rules-title">
    <h2 id="rules-title" tabindex="-1" autofocus>How to play</h2>
    <p>You're in white. Attack right, defend left. Play two one-minute halves, with 20 seconds of overtime for each tie. The clock stops while you choose. Tap a play, a player or the hoop. Practice gives you six attacks.</p>
    <p id="scout"></p>
    <ul>
      <li>${pic('dribble',32)}<div><strong>★ Signature moves</strong> appear in gold whenever you set them up. Choose one to use it. No charges or cooldown. A shot with 3 seconds or less ends the period.</div></li>
      ${roster.map(p=>`<li class="guide-player"><b>#${p.no}</b><div><strong>${p.name} · ${p.skill}</strong><br>${p.route}. ${p.edge}.<br>Defense · ${p.defense}.</div></li>`).join('')}
      <li>${pic('pause',32)}<div><strong>Open</strong> means space. <strong>Contested</strong> means a defender can challenge. <strong>Smothered</strong> means heavy pressure.</div></li>
      <li>${pic('pass',32)}<div><strong>On a recovery</strong> push for an early drive or deep three, pass ahead to Finn or slow down for a screen. An offensive board gives one more shot.</div></li>
      <li>${pic('block',32)}<div><strong>On defense</strong> block a shot, contain a drive or steal a pass. Watch the ball and his stance. After the first two attacks he can fake.</div></li>
    </ul>
    <p id="last" hidden></p>
    <p class="shortcuts">← → Select &nbsp; Enter Play &nbsp; Esc Close help</p>
    <form method="dialog"><button>Got it</button></form>
  </dialog>`;
}

export function bindControls(root: HTMLElement) {
  const help = root.querySelector<HTMLDialogElement>('#rules')!;
  root.querySelectorAll<HTMLButtonElement>('.help').forEach(button => button.onclick = () => {
    help.showModal();
    help.scrollTop = 0;
    sfx.tick();
  });
  help.addEventListener('close', () => {
    if (document.activeElement instanceof HTMLElement && document.activeElement.matches('.help')) document.activeElement.blur();
  });
  const buttons = root.querySelectorAll<HTMLButtonElement>('.sound-button');
  const refresh = () => buttons.forEach(button => {
    button.setAttribute('aria-label', soundOn() ? 'Mute sound' : 'Enable sound');
    button.innerHTML = pic(soundOn() ? 'soundOn' : 'soundOff', 32);
  });
  buttons.forEach(button => button.onclick = () => {
    setSound(!soundOn());
    if (soundOn()) { unlockAudio(); sfx.tick(); }
    refresh();
    button.blur();
  });
  refresh();
  window.addEventListener('keydown', e => {
    if (help.open || e.repeat || !root.querySelector('#start.show')) return;
    if ((e.key === 'Enter' || e.key === ' ') && !(e.target instanceof HTMLButtonElement)) {
      e.preventDefault();
      root.querySelector<HTMLButtonElement>('#go')?.click();
    }
  });
}

export function showResult(el: HTMLElement, score: number, prev: number, points: number[]) {
  const best = score > prev;
  el.innerHTML = `<div class="final-score"><span>Practice</span><strong>${score} <small>PTS</small></strong></div>
    <div class="best-result">${pic('trophy',32)}${best ? 'New best!' : 'Best ' + prev}</div>
    <div class="stat-line">${points.map((p,i) =>
      `<div aria-label="Ball ${i+1}, ${p} points" class="${p === 3 ? 'triple' : p === 0 ? 'empty' : ''}">${ball}<b>${p ? '+' + p : '0'}</b></div>`).join('')}</div>`;
}

export function showBrief(el:HTMLElement,score:Score,rival:string) {
  const opening=score.left>0,ot=score.half>1;
  const stat=(n:number,name:string)=>n+' '+name+(n===1?'':'s');
  const title=opening?'Starting three':ot?'All tied':'Half time';
  const action=opening?'Tip off':ot?'Overtime':'2nd half';
  el.innerHTML=`<header><h2 id="team-title">${title}</h2><span>${opening?'You <i>vs</i> '+rival:
    'You '+score.points[0]+' <i>–</i> '+score.points[1]+' '+rival}</span></header>
    ${roster.map((p,i)=>{
      const stats=score.lines[i];
      return `<article style="--row:${i}">
        <div class="face" aria-hidden="true"><b>#${p.no}</b></div>
        <div class="bio">
          <div class="player-name">${p.name} <i>${p.role}</i></div>
          <div class="skill"><strong>★ ${p.skill}</strong><span>${p.route}</span></div>
          <div class="trait">${opening?'<b>DEF</b> '+p.defense:
            '<b>'+stats.points+'</b> PTS &nbsp; '+stats.assists+' AST &nbsp; '+stats.boards+' REB &nbsp; '+stat(stats.stops,'STOP').toUpperCase()}</div>
        </div></article>`;
    }).join('')}
    <footer><span>${opening?'Gold plays appear<br>when you set them up.':ot?'20 seconds<br>to break the tie.':
      stat(score.steals,'steal')+' · '+stat(score.blocks,'block')+'<br>'+stat(score.rebounds,'rebound')}</span>
    <button>${pic('play',32)}${action}</button></footer>`;
  el.hidden=false;
  const go=el.querySelector('button')!;
  go.focus({preventScroll:true});
  return new Promise<void>(resolve=>{
    go.onclick=()=>{
      sfx.tap();
      el.hidden=true;
      el.replaceChildren();
      resolve();
    };
  });
}
export function showMatchResult(el:HTMLElement,score:Score,rival:string){
  const [ours,theirs]=score.points,won=ours>theirs,ot=score.half-2;
  const made=score.lines.reduce((a,b)=>a+b.specials,0);
  el.innerHTML=`<div class="final-score"><span>${won?'Victory':'Defeat'}</span><strong>${ours} – ${theirs}</strong></div>
    <div class="best-result">${won?pic('trophy',24):''}You vs ${rival}${ot?' · OT '+ot:''}</div>
    <div class="stat-line match-stats">${roster.map((p,i)=>{
      const line=score.lines[i];
      return `<div><b>${p.name} · ${line.points} PTS</b><small>${line.assists} AST &nbsp; ${line.boards} REB</small></div>`;
    }).join('')}</div>
    <div class="totals">${score.blocks} BLK &nbsp; ${score.steals} STL &nbsp; ★ ${made} signature basket${made===1?'':'s'}</div>`;
}

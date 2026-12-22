import { icon as pic } from '../pixel/pxicons';
import { soundOn, setSound, unlockAudio, sfx } from '../audio';

const ball = `<svg class="pos-ball" viewBox="0 0 14 14" shape-rendering="crispEdges" aria-hidden="true">
  <path fill="currentColor" d="M4 0h6v1h2v1h1v2h1v6h-1v2h-1v1h-2v1H4v-1H2v-1H1v-2H0V4h1V2h1V1h2z"/>
  <path fill="#191535" d="M0 6h14v1H0zM6 0h1v14H6zM2 2h1v2h1v5H3v2H2V9h1V4H2zm10 0h-1v2h-1v5h1v2h1V9h-1V4h1z"/>
  <path fill="#fff3ba" d="M4 1h2v1H4zm-1 1h1v1H3z"/>
</svg>`;
export const flame = `<svg viewBox="0 0 14 16" class="ico" shape-rendering="crispEdges" aria-hidden="true">
  <path fill="#f35a32" d="M5 0h2v1h2v2h1v3h1V4h1v2h1v3h1v3h-1v2h-2v1H9v1H5v-1H3v-1H1v-2H0V8h1V6h1V4h1v3h1V5h1V3h1V2H5z"/>
  <path fill="#ffb238" d="M7 3h1v2h1v4h1V8h1v2h1v3h-2v2H4v-1H3v-2H2V9h1v1h2V8h1V6h1z"/>
  <path fill="#fff492" d="M7 9h1v2h1v1h1v2H9v1H5v-1H4v-2h2v-1h1z"/>
</svg>`;
const soundButton = '<button class="sound-button" aria-label="Mute sound"></button>';
export function boardHTML(versus: boolean, team: string, opponent: string) {
  return `<canvas id="skyline" aria-hidden="true"></canvas>
    <div class="stage" id="stage"></div>
    <div class="tb-hud" id="hud">
      <div id="scoreboard" class="tsb">
        <div class="points" aria-live="polite">${versus ? `<span id="t0">${team}</span>` : ''}<b id="s0">0</b>
          ${versus ? `<span id="t1">${opponent}</span><b id="s1">0</b>` : '<span>PTS</span>'}
        </div>
        <div class="possessions"><div class="sb-title">Ball <b id="possn">1/6</b></div>
          <div class="ball-strip" aria-hidden="true">${ball.repeat(6)}</div>
        </div>
        <div id="moves" role="img"><div class="sb-title">Turns <b id="clock">8</b></div>
          <div class="clock-strip" aria-hidden="true">${'<i></i>'.repeat(8)}</div>
        </div>
        <div id="combo" class="sb-combo" aria-live="polite"></div>
      </div>
      <div class="controls">${soundButton}<button class="th-back help" aria-label="How to play">?</button></div>
    </div>`;
}

export function coverHTML(versus: boolean, record: number) {
  const hint = (icon: string, label: string, help: string) =>
    `<li>${icon === 'fire' ? flame : pic(icon,32)}<div><strong>${label}</strong> ${help}</div></li>`;
  return `<div id="start" class="show">
    <canvas id="lineup" aria-hidden="true"></canvas>
    <h1 aria-label="Turn Ball 5v5"><canvas id="brand" aria-hidden="true"></canvas></h1>
    <div id="record" ${!record || versus ? 'hidden' : ''}>${pic('trophy',32)} Best <b id="best">${record}</b></div>
    ${soundButton}
    <section id="res" aria-live="polite"></section>
    <button id="go">${pic('play',32)}Play</button>
    <button id="guide" class="help">How to play</button>
  </div>
  <dialog id="rules" aria-labelledby="rules-title">
    <h2 id="rules-title" tabindex="-1" autofocus>How to play</h2>
    <p>${versus ? 'Outscore your rivals in six possessions each.' : 'Score as many points as you can in six possessions.'} You have eight turns to shoot.</p>
    <ul>
      ${hint('pass','Tap a white jersey','to trace each run. Match the jersey numbers. Mint marks your team and red shows a defender helping.')}
      ${hint('dribble','Tap a diamond','to drive. Lose the duel and you keep the ball but spend one turn.')}
      ${hint('ball','Tap the ball handler','to fake or hold for a screen. A gold ring means a lob is on.')}
      ${hint('hoop','Tap the backboard','to shoot. An offensive rebound gives three new turns.')}
      ${hint('fire','Chain passes','to multiply dunks. An alley-oop adds one more pass.')}
      ${hint('star','Build chemistry','with two passes between a pair. They make safer passes and can run a give & go from the perimeter.')}
    </ul>
    <p>Hover to trace the ball. Tap to preview, then tap again to play. Use ↺ to watch the full move for free. Tap empty court to cancel.</p>
    <p class="shortcuts">← → Target &nbsp; ↑ ↓ Play &nbsp; R Replay &nbsp; Enter Confirm &nbsp; Esc Cancel</p>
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
    if (root.querySelector('dialog[open]') || e.repeat || !root.querySelector('#start.show')) return;
    if ((e.key === 'Enter' || e.key === ' ') && !(e.target instanceof HTMLButtonElement)) {
      e.preventDefault();
      root.querySelector<HTMLButtonElement>('#go')?.click();
    }
  });
}

export function showResult(el: HTMLElement, score: number, prev: number, points: number[]) {
  const best = score > prev;
  el.innerHTML = `<div class="final-score"><span>Final score</span><strong>${score} <small>PTS</small></strong></div>
    <div class="best-result">${pic('trophy',32)}${best ? 'New best!' : 'Best ' + prev}</div>
    <div class="stat-line">${points.map((p,i) =>
      `<div aria-label="Ball ${i+1}, ${p} points" class="${p > 3 ? 'dunk' : p === 0 ? 'empty' : ''}">${ball}<b>${p ? '+' + p : '0'}</b></div>`).join('')}</div>`;
}

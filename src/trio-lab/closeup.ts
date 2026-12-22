import './closeup.css';

// One strip per jersey. The crop follows the player, never the result of the shot.
export function setupCloseup(root: HTMLElement) {
  document.title = 'Turn Ball 3v3 · Front Court';
  root.classList.add('front-court');
  const panel = document.createElement('div');
  panel.className = 'closeup';
  panel.setAttribute('aria-hidden','true');
  panel.innerHTML = '<div class="page"><div class="border"><div class="crop"><img alt=""></div></div></div><b></b>';
  const sheet = panel.querySelector('img')!;
  sheet.src = new URL('./portraits.webp', import.meta.url).href;
  const title = panel.querySelector('b')!;
  root.appendChild(panel);
  const close = () => panel.classList.remove('play');
  panel.addEventListener('animationend', e => { if (e.target === panel) close(); });
  function show(i: number, number: number, word: string, right: boolean, corner: boolean, duration: number) {
    if (!sheet.naturalWidth) return;
    title.textContent = `#${number}  ${word}`;
    panel.style.setProperty('--time', `${duration}ms`);
    sheet.style.top = `${-8-114*i + (i===0 ? -1 : 3)}%`;
    panel.className = `closeup play${right ? ' right' : ''}${corner ? ' corner' : ''}`;
  }
  return {show, close};
}

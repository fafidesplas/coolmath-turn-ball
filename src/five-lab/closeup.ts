import './closeup.css';

// One strip per jersey. The crop follows the player, never the result of the shot.
export function setupCloseup(root: HTMLElement, rival=false) {
  document.title = 'Turn Ball 5v5 · Sunset Five';
  root.classList.add('front-court');
  const panel = document.createElement('div');
  panel.className = 'closeup';
  if (rival) panel.dataset.rival='true';
  panel.setAttribute('aria-hidden','true');
  panel.innerHTML = '<div class="page"><div class="border"><div class="crop"><img alt=""></div></div></div><b></b>';
  const first = panel.querySelector('img')!;
  const second = new Image();
  second.alt = '';
  first.src = new URL('./portraits.webp', import.meta.url).href;
  second.src = new URL('./wings.webp', import.meta.url).href;
  const third = new Image();
  third.alt = '';
  third.src = new URL('./recruits.webp',import.meta.url).href;
  first.after(second,third);
  const title = panel.querySelector('b')!;
  root.appendChild(panel);
  const close = () => panel.classList.remove('play');
  panel.addEventListener('animationend', e => { if (e.target === panel) close(); });
  function show(i: number, number: number, word: string, right: boolean, corner: boolean, duration: number) {
    const reserve=[9,17,44].indexOf(number);
    const sheet = reserve>=0 ? third : i===0 || i===1 || i===4 ? first : second;
    if (!sheet.naturalWidth) return;
    first.hidden = sheet!==first;
    second.hidden = sheet!==second;
    third.hidden = sheet!==third;
    title.textContent = number ? `#${number}  ${word}` : word;
    panel.style.setProperty('--time', `${duration}ms`);
    i=reserve>=0 ? reserve : [0,1,0,1,2,2][Math.min(5,i)];
    sheet.style.top = `${-8-114*i + (i===0 ? -1 : 3)}%`;
    panel.className = `closeup play${right ? ' right' : ''}${corner ? ' corner' : ''}`;
  }
  return {show, close};
}

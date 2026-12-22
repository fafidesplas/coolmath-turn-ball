// Sunset Court. The city, fence and court are painted once at the target pixel scale.
// The players on the title screen use the same layered sprites as the match.
import { drawPlayer, FEET, tagFrame, type Look } from '../pixel/sprites';

type Brush = CanvasRenderingContext2D;
const ink = '#191535';
const int = Math.round;
const pixel = (g: Brush, c: string, x: number, y: number, w = 1, h = 1) => {
  g.fillStyle = c;
  g.fillRect(int(x), int(y), int(w), int(h));
};
function line(g: Brush, col: string, x: number, y: number, x1: number, y1: number, width = 1) {
  const count = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x), Math.abs(y1 - y))));
  for (let k = 0; k <= count; k++) pixel(g, col, x + (x1 - x) * k / count, y + (y1 - y) * k / count, width, width);
}
function oval(g: Brush, c: string, x: number, y: number, rx: number, ry: number) {
  for (let k = -ry; k <= ry; k++) {
    const w = int(rx * Math.sqrt(1 - k * k / ((ry + .3) ** 2)));
    pixel(g, c, x - w, y + k, 2 * w + 1);
  }
}
function canvas(w: number, h: number) {
  const el = document.createElement('canvas');
  el.width = w; el.height = h;
  const g = el.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  return g;
}

function basket(g: Brush, x: number, y: number) {
  // A weathered glass backboard lit from the left.
  const box = (c: string, dx: number, dy: number, w: number, h: number) => pixel(g, c, x + dx, y + dy, w, h);
  const post = '#322346';
  box(ink, 4, 3, 5, 58);
  box(post, 5, 3, 2, 58);
  box('#c55753', 4, 19, 1, 41);
  line(g, ink, x + 5, y + 32, x - 6, y + 16, 2);
  box(ink, -16, -2, 34, 23);
  box('#b25663', -15, -1, 31, 21);
  box(ink, -14, 0, 29, 19);
  box('#f5976f', -14, 0, 28, 18);
  box('#6a4562', -13, 1, 26, 16);
  box('#845069', -12, 2, 24, 14);
  for (const k of [0, 1, 4]) line(g, '#aa6270', x - 4 + k, y + 2, x - 12 + k, y + 11);
  box('#fece91', -8, 6, 14, 10);
  box('#8d566e', -7, 7, 12, 8);
  box(ink, -12, 14, 17, 4);
  box('#ff8c43', -11, 14, 15, 2);
  box('#ffe2a1', -11, 14, 15, 1);
  for (const dir of [-1, 1]) for (let i = 0; i < 4; i++) {
    const xx = x - 10 + i * 4;
    line(g, '#f5cac0', xx, y + 18, xx + (i < 2 ? 2 : -2) + dir, y + 22);
    line(g, '#f5cac0', xx + (i < 2 ? 2 : -2) + dir, y + 22, xx + (i < 2 ? 2 : -2), y + 26);
  }
  box('#ffdcc0', -8, 26, 9, 1);
  box(ink, 1, 57, 11, 4);
  box('#ad5c60', 1, 57, 8, 1);
}

export function panorama(w: number, h: number, rise: number, skylineOnly = false) {
  const g = canvas(w, h);
  const mid = int(w / 2);
  const floor = rise - 25;
  const horizon = floor - 21;
  let seed = 41;
  const rand = (max: number) => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return Math.floor((seed / 4294967296) * max); };
  const rect = (c: string, x: number, y: number, a = 1, b = 1) => pixel(g, c, x, y, a, b);
  const sky = g.createLinearGradient(0, 0, 0, horizon);
  ['#302458','#633980','#b65088','#ec6572','#ff995e','#ffda7c'].forEach((col, i) => sky.addColorStop(i / 5, col));
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);
  // Bands of pixel clouds with orange edges underneath.
  for (let k = 0; k < w / 6; k++) {
    const x = rand(w + 48) - 24, y = rand(horizon - 12) + 1;
    const len = 4 + rand(48);
    const rim = y / horizon < .48 ? '#ff8b933d' : '#ffce856d';
    rect(rim, x, y + 1, len);
    for (let j = 0; j < len / 10; j++) {
      const dh = rand(5) + 1;
      rect('#7e2e7330', x + rand(len) - 5, y - dh + 1, rand(21) + 4, dh);
    }
    rect(rim, x + 3, y + 3, int(len / 5));
  }
  for (let k = 0; k < w / 9; k++) rect('#ffecd595', rand(w), rand(horizon / 3));
  const sy = horizon - 14, rad = Math.min(42, int(w * .19));
  const halo = g.createRadialGradient(mid, sy, rad * .7, mid, sy, rad * 2.4);
  halo.addColorStop(0, '#ffdc69db'); halo.addColorStop(1, '#ff874300');
  g.fillStyle = halo; g.fillRect(0, 0, w, floor);
  for (let j = -rad; j <= rad; j++) {
    if (j > 0 && (j % 6 === 1 || (j > 13 && j % 6 === 2))) continue;
    const dx = int(Math.sqrt((rad + .3) ** 2 - j * j));
    rect(j < -11 ? '#fff7b4' : j < 1 ? '#ffe892' : '#ffcd72', mid - dx, sy + j, 2 * dx + 1);
  }
  // Three planes of rooftops. The central valley keeps the team in silhouette.
  const layers = [['#db686a','#f48367','#ffc074'], ['#934769','#b44f69','#fe9363'], ['#432956','#61345e','#f7855d']];
  layers.forEach(([dark, side, glow], k) => {
    for (let x = -6; x < w;) {
      const bw = 6 + rand(9) + k * 5;
      const far = Math.min(1, Math.abs(x + bw * .5 - mid) / 99);
      const top = horizon + 9 * k - 4 - int((.12 + far ** 1.65) * (rand(32 + 11 * k) + 16));
      const lit = x < mid ? x + bw - 4 : x;
      rect(dark, x, top, bw, floor - top);
      rect(side, lit, top, 4, floor - top);
      rect(glow, x, top, bw, 1);
      const tx = x + int(bw / 2);
      if (rand(3)) {
        const th = rand(6) + 2;
        rect(dark, tx - 3, top - th, 6, th);
        rect(side, tx - 2, top - th, 4, 1);
        if (rand(3)) {
          rect(dark, tx, top - th - 8, 1, 8);
          rect('#ffe098', tx, top - th - 8);
        }
      } else if (bw > 13) {
        for (const dx of [-3,3]) rect(dark, tx + dx, top - 7, 1, 7);
        rect(dark, tx - 4, top - 10, 9, 7);
        rect(side, tx - 3, top - 9, 2, 5);
        for (let i = 0; i < 4; i++) rect(dark, tx - i - 1, top - 13 + i, 3 + 2 * i);
      }
      for (let a = x + 2; a < x + bw - 2; a += 4) {
        for (let y = top + 3; y < floor - 2; y += 4) {
          const n = rand(10);
          if (n < 7) rect(n === 0 && k > 0 ? '#ffd580' : n < 3 ? glow : '#26193b44', a, y, 2, k === 2 ? 2 : 1);
        }
      }
      x += bw + rand(3);
    }
  });
  if (skylineOnly) return g.canvas;
  // Street lights and a chain link fence.
  const pole = mid - Math.min(88, int(w * .39));
  for (const p of [pole, mid + 147, mid - 179]) {
    const y = floor - (p === pole ? 63 : 49);
    rect(ink, p, y, 3, floor - y);
    rect('#ee8460', p + 2, y + 5, 1, floor - y - 5);
    rect(ink, p - 9, y - 5, 21, 10);
    for (let j = 0; j < 5; j++) for (let row = 0; row < 2; row++) {
      rect('#f67c53', p + j * 4 - 8, y + row * 4 - 4, 3, 3);
      rect('#fffaca', p + j * 4 - 8, y + row * 4 - 4, 3, 2);
    }
    const light = g.createRadialGradient(p, y, 2, p, y, 20);
    light.addColorStop(0, '#ffca6290'); light.addColorStop(1, '#ffbc6100');
    g.fillStyle = light; g.fillRect(p - 20, y - 20, 40, 40);
  }
  for (let y = floor - 28; y < floor; y++) {
    for (let x = -4; x < w; x += 8) {
      rect('#2114388a', x + y % 8, y);
      rect('#2114388a', x + 7 - y % 8, y);
    }
  }
  rect(ink, 0, floor - 29, w, 2);
  rect('#c66163', 0, floor - 30, w, 1);
  for (let a = mid % 38; a < w; a += 38) {
    rect(ink, a, floor - 31, 2, 31);
    rect('#ef8564', a, floor - 32, 2);
  }
  // A painted court with a pool of warm light across the center.
  const court = g.createLinearGradient(0, floor, 0, h);
  for (const [k,c] of ['#bf5c60','#914460','#572f58','#312046','#201837'].entries()) court.addColorStop(k / 4,c);
  g.fillStyle = court; g.fillRect(0, floor, w, h);
  rect(ink, 0, floor - 4, w, 5);
  for (let k = 0; k < w * 3; k++) {
    const y = rand(h - floor), x = rand(w);
    rect(rand(2) ? '#f5ab7217' : '#27163824', x, floor + y, rand(8) + 1);
    if (Math.abs(x - mid) < 27 + y / 2 && y < 37) rect('#ffb9614a', x + rand(6), floor + y, rand(11) + 2);
  }
  rect('#feab78', 0, floor + 5, w, 1);
  for (const sign of [-1, 1]) {
    line(g,'#e98770',mid + sign * 47,floor + 5,mid + sign * 142,h,2);
    line(g,'#5b315a',mid + sign * 49,floor + 5,mid + sign * 149,h);
  }
  for (let i = 0; i < 720; i++) {
    const a = i * Math.PI / 360;
    rect('#ffad75', mid + 64 * Math.cos(a), floor + 15 + Math.sin(a) * 22, 2, 1);
  }
  const bx = mid + Math.min(87, int(w * .37));
  basket(g, bx, floor - 57);
  const bench = pole - 10;
  for (let j = 0; j < 2; j++) {
    rect(ink, bench + 25 * j + 2, floor - 6, 3, 12);
    rect('#b36769', bench + 25 * j + 2, floor - 5, 1, 8);
  }
  for (const y of [floor - 10, floor - 6, floor - 1]) {
    rect(ink, bench, y, 32, 4);
    rect('#9e5062', bench, y, 32, 2);
    rect('#ea8160', bench, y, 32, 1);
  }
  // An old tape deck on the bench.
  rect(ink, bench + 7, floor - 11, 8, 4);
  rect('#a44f59', bench + 8, floor - 10, 6, 3);
  rect(ink, bench + 3, floor - 8, 16, 8);
  rect('#584361', bench + 4, floor - 7, 14, 6);
  for (const x of [bench + 6,bench + 15]) oval(g, ink, x, floor - 4, 2, 2);
  rect('#ff9f61', bench + 9, floor - 6, 4);
  return g.canvas;
}

// Hand-lettered court signage, with bevels, a stepped slant and deep red extrusion.
const glyph: Record<string, string[]> = {
  T: ['1111111','1111111','0011100','0011100','0011100','0011100','0011100','0011100','0011100'],
  U: ['1100011','1100011','1100011','1100011','1100011','1100011','1100011','1111111','0111110'],
  R: ['1111110','1111111','1100011','1100011','1111110','1111100','1101110','1100111','1100011'],
  N: ['1100011','1110011','1111011','1111011','1111111','1101111','1100111','1100111','1100011'],
  B: ['1111110','1111111','1100011','1100011','1111110','1100011','1100011','1111111','1111110'],
  A: ['0111110','1111111','1100011','1100011','1111111','1111111','1100011','1100011','1100011'],
  L: ['110000','110000','110000','110000','110000','110000','110000','111111','111111'],
  '5':['1111111','1111111','1100000','1111110','1111111','0000011','0000011','1111111','1111110'],
  v: ['0000000','0000000','1100011','1100011','1100011','1100011','0110110','0111110','0011100'],
};
function logo() {
  const g = canvas(210, 68);
  const title = (text: string, top: number, step: number, palette: string[]) => {
    const dots: number[][] = [];
    let left = 0;
    for (const c of text) {
      if (c === ' ') { left += 6; continue; }
      const shape = glyph[c];
      for (let y = 0; y < 9 * step; y++) {
        const row = shape[Math.floor(y / step)];
        for (let x = 0; x < row.length * step; x++) {
          if (row[Math.floor(x / step)] === '1') dots.push([left + x + Math.floor((9 * step - y) / 5),y]);
        }
      }
      left += shape[0].length * step + step;
    }
    const mid = Math.floor(left / 2);
    for (const layer of [0,1,2,3]) for (const [px,py] of dots) {
      const x = px - mid + 105, y = py + top;
      if (layer === 0) pixel(g, ink, x - 3, y - 2, 6, 7 + step);
      if (layer === 1) pixel(g, '#8a2940', x - 1, y + step + 1, 2, 1);
      if (layer === 2) pixel(g, palette[3], x, y + 2);
      if (layer === 3) pixel(g, palette[py < 2 ? 0 : py < 5 * step ? 1 : 2], x, y);
    }
  };
  for (const flip of [false,true]) {
    g.save();
    if (flip) { g.translate(210,0); g.scale(-1,1); }
    for (let k = 0; k < 3; k++) {
      const x = 17 + k * 11;
      pixel(g, ink, x - 2, 38 + k * 6, 71 - x, 8);
      pixel(g, k === 0 ? '#fff1aa' : k === 1 ? '#ffb241' : '#f76232', x, 39 + k * 6, 66 - x, 4);
    }
    for (let y = 0; y < 9; y++) {
      const dx = y < 3 ? 2 : y < 5 ? 7 : y < 7 ? 4 : 5;
      pixel(g, ink, 70 - dx, 36 + y * 2, 2 * dx + 1, 3);
    }
    for (const [y,d] of [0,1,1,5,4,3,2,3,3].entries()) pixel(g, '#ffdc5d', 70 - d, y + 40, d * 2 + 1);
    g.restore();
  }
  title('TURN BALL', 5, 3, ['#ffffff','#fff7db','#ffdd87','#f79944']);
  title('5v5', 37, 2, ['#fff8cd','#ffca53','#ff9134','#ee5332']);
  return g.canvas;
}

function team(looks: Look[]) {
  // Native-resolution sprite layers, inked once per pose. A rim highlight faces the sun.
  const sprites = new Map<string, HTMLCanvasElement>();
  return (g: Brush, index: number, anim: string, t: number, x: number, y: number, scale: number) => {
    const frame = tagFrame(anim, t, true, index === 0 ? 105 : 160);
    const key = index + '-' + looks[index].hair + '-' + looks[index].skin + '-' + frame;
    let art = sprites.get(key);
    if (!art) {
      const fig = canvas(64,64), outline = canvas(64,64);
      drawPlayer(fig, looks[index], frame, 0, 0, index === 2 || index === 4, index === 0);
      for (const [a,b] of [[-1,0],[1,0],[0,-1],[0,1]]) outline.drawImage(fig.canvas,a,b);
      outline.globalCompositeOperation = 'source-in';
      pixel(outline,ink,0,0,64,64);
      outline.globalCompositeOperation = 'source-over';
      outline.drawImage(fig.canvas,0,0);
      art = outline.canvas;
      sprites.set(key,art);
    }
    g.drawImage(art, x - int(FEET.x * scale), y - int(FEET.y * scale),int(64 * scale),int(64 * scale));
  };
}

export function paintSunset(root: HTMLElement, looks: Look[]) {
  const backdrop = root.querySelector<HTMLCanvasElement>('#skyline')!;
  const hero = root.querySelector<HTMLCanvasElement>('#lineup')!;
  const drawTeam = team(looks);
  const emblem = logo();
  const cover = root.querySelector<HTMLElement>('#start')!;
  const accent = root.querySelector<HTMLElement>('#brand')!;
  const prefersStill = matchMedia('(prefers-reduced-motion: reduce)');
  let width = 0, height = 0, rise = 0, last = -Infinity;
  const redraw = () => {
    const {clientWidth: w, clientHeight: h} = root;
    if (!w || !h) return;
    height = Math.max(256, Math.min(425, int(192 * h / w)));
    width = Math.max(1, int(height * w / h));
    rise = int(height * .673);
    backdrop.width = hero.width = width;
    backdrop.height = hero.height = height;
    const bg = backdrop.getContext('2d')!;
    bg.drawImage(panorama(width, height, rise), 0, 0);
    const mark = accent as HTMLCanvasElement;
    mark.width = emblem.width; mark.height = emblem.height;
    mark.getContext('2d')!.drawImage(emblem,0,0);
    last = -Infinity;
  };
  const scene = (now: number) => {
    requestAnimationFrame(scene);
    if (!cover.classList.contains('show') || now - last < 80 || !width) return;
    last = now;
    const t = prefersStill.matches ? .15 : now / 1000;
    const g = hero.getContext('2d')!;
    g.imageSmoothingEnabled = false;
    g.clearRect(0,0,width,height);
    const mid = int(width * .5), k = Math.min(2.5, width / 108, height / 130);
    // Birds over the distant buildings.
    for (let i = 0; i < 4; i++) {
      const x = (Math.floor(t * 3) + i * 6 + width * .23) % (width + 20) - 10;
      const y = rise - 107 - Math.abs(2 - i) * 3 + int(Math.sin(t + i) * 2);
      const d = Math.sign(Math.sin(t * 4 + i));
      pixel(g, '#693357', x, y, 2);
      pixel(g, '#693357', x - 1, y + d);
      pixel(g, '#693357', x + 2, y + d);
    }
    const end = cover.classList.contains('results');
    for (const i of [3,4,1,2,0]) {
      const x = mid + int([0,-19,19,-37,37][i] * k);
      const y = rise - (i > 2 ? 14 : i ? 6 : -2);
      const scale = k * [1.12,.92,.99,.96,1.04][i];
      const shift = (x - mid) * .22;
      oval(g, '#30193692', x + shift, y + 3, int(k * 12), 4);
      oval(g, '#201730dd', x, y + 1, int(k * 9), 2);
      const tag = i === 0 ? 'Dribble_1' : i === 1 ? 'Idle' : 'Idle_2';
      drawTeam(g, i, end && i === 0 ? 'Idle_Ball_1' : tag, t + i * .23, x, y, scale);
    }
  };
  new ResizeObserver(redraw).observe(root);
  redraw();
  requestAnimationFrame(scene);
}

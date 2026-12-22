// Alternate camera for the attack lab. Keep every input, marker and animation in court metres.
import { COURT_W, COURT_H, HOOP } from '../pixel/court';
import { panorama } from './skyline';

const query = new URLSearchParams(location.search);
export const FRONT = query.has('front') && !query.has('defense');
const baseline = 74, center = 132;
export const depthPx = 15.95;
export const widthPx = (y: number) => 14.2 + y * .254;
export const frontPoint = (x: number, y: number, h: number, vertical: number) => ({
  x: center + (x - HOOP.x) * widthPx(y), y: baseline + y * depthPx - h * vertical,
});

const ink = '#211730', ivory = '#fff2cc';
type Pen = CanvasRenderingContext2D;
const brush = (g: Pen) => (color: string, x: number, y: number, w = 1, h = 1) => {
  g.fillStyle = color;
  g.fillRect(x, y, w, h);
};

// The supporting arm belongs to the backdrop. Redraw the glass in front of the ink burst.
export function frontBoard(g: Pen, x: number, y: number) {
  const box = brush(g);
  box(ink, x-24, y-27, 49, 28);
  box('#9c6272', x-23, y-26, 47, 25);
  box(ivory, x-22, y-26, 45, 24);
  box(ink, x-20, y-24, 41, 20);
  box('#77557a', x-19, y-23, 39, 18);
  box('#bd8490', x-19, y-20, 39, 15);
  for (let k=0; k<18; k++) {
    box('#ffddaf55', x-19+k, y-6-k, 4);
    box('#ffddaf55', x-13+k, y-6-k);
  }
  box(ink, x-10, y-16, 21, 14);
  box(ivory, x-9, y-15, 19, 12);
  box('#784a64', x-7, y-13, 15, 8);
  box('#c23d45', x-23, y-2, 47, 2);
  box('#ff8550', x-23, y-2, 47);
  box(ink, x-5, y-4, 11, 5);
  box('#fa663f', x-3, y-3, 7, 3);
}

export function frontArena(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!, box = brush(g);
  g.imageSmoothingEnabled = false;
  g.drawImage(panorama(420, 144, 129, true), 0, 0, w, 90);
  // Rooftop fence and a pair of floodlights.
  for (let y=43; y<61; y++) for (let x=0; x<w; x+=8) {
    box('#2f1e4a77', x+y%8, y);
    box('#2f1e4a77', x+7-y%8, y);
  }
  box('#ff995f', 0, 41, w);
  box('#35203d', 0, 42, w, 2);
  for (let x=11; x<w; x+=40) {
    box(ink, x, 40, 2, 23);
    box('#dc755e', x, 40, 2);
  }
  for (const x of [26, w-27]) {
    box(ink, x-1, 21, 3, 40);
    box('#94617a', x-1, 21, 1, 39);
    box(ink, x-9, 13, 19, 10);
    for (let j=-7; j<8; j+=4) for (const y of [15,19]) {
      box('#fc9454', x+j, y, 3, 3);
      box('#fff9cd', x+j, y, 3, 2);
    }
    const glow = g.createRadialGradient(x,18,1,x,18,19);
    glow.addColorStop(0,'#ffec8a8c'); glow.addColorStop(1,'#ffad6500');
    g.fillStyle = glow;
    g.fillRect(x-19,0,38,38);
  }
  box(ink, 0, 60, w, h-60);
  box('#ae4b55', 0, 60, w);
  box('#462749', 0, 62, w, 8);
  for (const x of [61, w-62]) {
    const sunset = [[7,4,7,1,7],[5,5,5,5,7],[5,7,7,7,5],[7,4,7,1,7],[7,4,6,4,7],[7,2,2,2,2]];
    sunset.forEach((glyph, n) => glyph.forEach((bits, row) => {
      for (let b=0; b<3; b++) if (bits & (4>>b)) box('#ffd381', x-11+4*n+b, 63+row);
    }));
    for (let i=0; i<5; i++) for (const k of [-27,-22, 18,23]) box('#ea714e', x+k-i, 63+i, 3);
  }
  box(ink, center-6, 48, 13, 25);
  box('#644168', center-4, 49, 9, 22);
  box('#d85a49', center-4, 60, 9, 11);
  box('#ff9460', center-4, 60, 2, 11);

  // Paint once, sampling court coordinates at each native pixel. The arc follows isThree.
  const boards = ['#da8255','#e68c57','#e89157','#e38d59','#dc8555','#e78e54'];
  const wood = ['#ef9e5e','#f2a362','#efa05e','#efa563','#ed9a5c','#f3a761'];
  const key = ['#623553','#6c3958','#653553','#6c3855','#673553','#693654'];
  for (let py=baseline-1; py<h; py++) {
    const y = (py-baseline)/depthPx;
    const px = widthPx(y);
    const row = Math.floor(y*3);
    for (let i=0; i<w; i++) {
      const dx = i-center, x = Math.abs(dx)/px;
      const r = Math.hypot(x, y-HOOP.y);
      const ft = Math.hypot(x, y-5.8);
      const plank = Math.floor((i+row*23)/43);
      const pattern = (row*17 + plank*7 + Math.abs(row*plank)*3 + 10)%6;
      const outside = x>COURT_W/2 || y>COURT_H || y<0;
      const paint = x<2.45 && y<5.8;
      const line = !outside && (x>7.38 || y<.11 || y>10.9
        || Math.abs(r-6.3)<.055
        || (y<5.8 && Math.abs(x-2.45)<.055) || (x<2.51 && Math.abs(y-5.8)<.065)
        || (y>HOOP.y && Math.abs(r-1.25)<.055) || (y<=HOOP.y && Math.abs(x-1.25)<.055 && y>.94)
        || (Math.abs(ft-1.8)<.048 && (y>5.8 || Math.cos(Math.atan2(5.8-y,x)*18)>0))
        || (x>2.45 && x<2.75 && y>1 && y<5 && Math.abs(y-Math.round(y))<.055)
        || Math.abs(Math.hypot(x,y-11)-1.82)<.05);
      const palette = paint ? key : r<6.3 ? wood : boards;
      box(line ? ivory : outside ? '#382042' : palette[pattern],i,py);
      if (line || outside) continue;
      if ((py-baseline)%5===0 || (i+row*23)%43===0) box('#5116331c',i,py);
      else if ((py*43+i*7)%97<7) box('#ffe2aa20',i,py);
      if (Math.abs(dx)<9+y*2.7 && (py%7<3 || py%5===1)) box('#ffde8122',i,py);
    }
  }
  return c;
}

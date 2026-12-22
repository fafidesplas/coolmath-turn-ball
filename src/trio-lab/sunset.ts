// The same court geometry and sprite anchors as the other modes. Lighting is painted on the
// native pixel grid once, before the court is scaled, so there is no blur when the camera moves.
import { panorama } from './skyline';
import { atlasImage, drawPiece, drawPlayer, type Look } from '../pixel/sprites';

function surface(w: number, h: number) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  return g;
}

/** Dusk light on the wood, with three bands of shade cast by the buildings to the left. */
function sunsetFloor(w: number, h: number) {
  const g = surface(w, h);
  const sheet = atlasImage();
  const rect = (col: string, x: number, y: number, width = 1, height = 1) => {
    g.fillStyle = col;
    g.fillRect(x, y, width, height);
  };
  const dark = '#1f1834', peach = '#ffb779', gold = '#ffda80';
  rect(dark, 0, 0, w, h);
  for (let y = 0; y < h; y += 16) drawPiece(g, sheet, 'grass', 238, y);
  rect('#24154193', 238, 0, 26, h);
  drawPiece(g, sheet, 'court', -30, 0);
  // Only the two grain colors are remapped to amber. Keep the pack's white markings bright,
  // and its painted key and borders in deeper shades of the same dusk colors as the skyline.
  const frame = g.getImageData(0, 0, 238, 229);
  const d = frame.data;
  for (let y = 0; y < frame.height; y++) {
    for (let x = 0; x < frame.width; x++) {
      const i = (y * frame.width + x) * 4;
      const base = d[i], light = base === 235;
      const lane = base === 105 || base === 62;
      const side = y < 25 || y >= 206 || x >= 214;
      const diagonal = Math.round(x - 0.95 * y);
      const sun = diagonal > 113 || (diagonal > 32 && diagonal < 39) || (diagonal > -90 && diagonal < -64);
      const shade = diagonal < -119 || diagonal > 166 || (diagonal > 70 && diagonal < 77);
      const t = Math.floor((x + 1.6 * y) / 57);
      if (base === 255) {
        d[i] = 255; d[i + 1] = 246; d[i + 2] = 216;
      } else if (side) {
        const k = (light ? 4 : 0) + (sun ? 5 : 0);
        d[i] = 78 + k; d[i + 1] = 46 + k; d[i + 2] = 77 + k;
      } else if (lane) {
        const k = (base === 62 ? -10 : 0) + (sun ? 6 : 0);
        d[i] = 95 + k - t; d[i + 1] = 58 + k; d[i + 2] = 87 + k;
      } else {
        const board = Math.floor(y / 8);
        const joint = ((x + board * 37) % 66 === 0 || (y % 8) === 7);
        const k = (light ? 2 : -7) - (joint ? 5 : 0) + (sun ? 11 : shade ? -9 : 0);
        d[i] = 249 + k - t * 3;
        d[i + 1] = 181 + k - t * 4;
        d[i + 2] = 105 + k - t;
      }
    }
  }
  g.putImageData(frame, 0, 0);
  // Recessed striping on the apron. The oblique guard stripes live *outside* the playable lines.
  for (const y of [22, 208]) {
    rect('#251936', 0, y, 216);
    rect('#b05d5b', 0, y - 1, 216);
  }
  rect('#251936', 216, 22, 1, 187);
  rect('#b05d5b', 217, 22, 1, 187);
  for (const x of [3, 10, 17, 24]) {
    for (let k = 0; k < 7; k++) rect('#e47850', x + 7 - k, k + 212, 4);
  }
  for (const y of [6, 14, 166, 174, 182, 190, 198, 206, 214]) {
    for (let k = 0; k < 10; k++) rect('#a06062', k + 222, y + Math.floor(k / 2), 1, 3);
  }
  rect('#21172f', 0, 227, 238, 7);
  rect('#ea8750', 0, 227, 238);
  rect('#723f58', 0, 230, 238);
  rect('#1a172ea8', 236, 0, 2, h);
  // A small sunset and the neighborhood name, stenciled on the far sideline.
  for (let j = -6; j <= 5; j++) {
    if (j === 1 || j === 4) continue;
    const dx = Math.round(Math.sqrt(42 - j * j));
    rect(j < -2 ? gold : j < 1 ? '#ff9358' : '#f66558', 157 - dx, 12 + j, 2 * dx + 1);
  }
  const S = ['01111', '11000', '11000', '01110', '00011', '00011', '11110'];
  const glyphs = [
    S, ['11011','11011','11011','11011','11011','11011','01110'],
    ['10001','11001','11001','10101','10011','10011','10001'], S,
    ['11111','11000','11000','11110','11000','11000','11111'],
    ['111111','001100','001100','001100','001100','001100','001100'],
  ];
  glyphs.forEach((mask, i) => mask.forEach((row, y) => [...row].forEach((v, x) => {
    const sx = 167 + i * 7 + x + Math.floor((6 - y) / 3), sy = 8 + y;
    if (v === '1') {
      rect('#392138', sx + 1, sy + 1);
      rect('#ffbf8b', sx, sy);
    }
  })));
  // A low fence with gold edge lights and warm floodlit concrete behind the basket.
  for (const y of [1, 177]) {
    drawPiece(g, sheet, 'fence', 240, y);
    rect('#31173855', 239, y, 25, 52);
    for (const x of [241, 262]) {
      rect(gold, x, y, 2);
      rect('#f58c5b', x, y + 1, 1, 10);
    }
    rect(peach, 243, y + 1, 18);
  }
  // Sun from the upper left: compressed shadows touch the furniture at its base.
  for (let j = 0; j < 11; j++) {
    rect('#22112b64', 215 + 2 * j, 124 + j, 20);
  }
  for (const [x, y, width] of [[30, 16, 29], [98, 19, 34], [41, 224, 31], [101, 224, 32]]) {
    rect('#1f15366e', x, y, width, 2);
    rect('#1f153647', x + 2, y + 2, width, 1);
  }
  drawPiece(g, sheet, 'skate', 30, 6);
  drawPiece(g, sheet, 'bench2', 96, 4);
  drawPiece(g, sheet, 'bottle', 130, 4);
  drawPiece(g, sheet, 'b0', 85, 10);
  // Portable stereo. The boxes read as tiny details even at native size, with no labels.
  rect(dark, 61, 8, 18, 12);
  rect(dark, 65, 5, 10, 3);
  rect('#52334f', 66, 6, 8, 2);
  rect('#8c7291', 62, 9, 16);
  rect('#51445f', 62, 10, 16, 9);
  for (const x of [63, 72]) {
    rect('#201731', x, 12, 5, 5);
    rect('#201731', x + 1, 11, 3, 7);
    rect('#201731', x - 1, 13, 7, 3);
    rect('#a7939b', x + 1, 13, 3, 3);
    rect('#453147', x + 2, 14);
  }
  rect('#f77448', 69, 11, 2);
  rect('#ffcf7e', 69, 13, 2);
  return g.canvas;
}

/** Extra space above the far sideline for jump shots from the corner.
 * This strip belongs to the scene, so both feet and the camera use one origin. */
export const HEADROOM = 24;
export function arena(w: number, h: number) {
  const g = surface(w, h);
  const city = panorama(w, 152, 144, true);
  g.drawImage(city, 0, 94, w, HEADROOM, 0, 0, w, HEADROOM);
  g.fillStyle = '#21173099';
  g.fillRect(0, 0, w, HEADROOM);
  const rail = HEADROOM - 12;
  g.fillStyle = '#201733';
  for (let x = 10; x < w; x += 38) g.fillRect(x, rail - 2, 2, 14);
  g.fillRect(0, rail, w, 2);
  g.fillRect(0, HEADROOM - 3, w, 3);
  g.fillStyle = '#bf6d61';
  g.fillRect(0, rail - 1, w, 1);
  g.fillStyle = '#f69961';
  g.fillRect(0, HEADROOM - 1, w, 1);
  g.drawImage(sunsetFloor(w, h - HEADROOM), 0, HEADROOM);
  return g.canvas;
}

/** For each player cache only the currently visible pose. A little rim light and the cast
 * shadow use the exact same silhouette as the feet, hands and hair of the active sprite. */
export interface Stamp {
  art: CanvasRenderingContext2D;
  shade: CanvasRenderingContext2D;
  light: CanvasRenderingContext2D;
  frame: number;
  flip: boolean;
  ball: boolean;
}
export function playerStamp(last: Stamp | undefined, look: Look, frame: number, flip: boolean, ball: boolean): Stamp {
  if (last && last.frame === frame && last.flip === flip && last.ball === ball) return last;
  const stamp = last ?? { art: surface(64, 64), shade: surface(64, 64), light: surface(64, 64), frame, flip, ball };
  stamp.frame = frame;
  stamp.flip = flip;
  stamp.ball = ball;
  const { art, shade, light } = stamp;
  art.clearRect(0, 0, 64, 64);
  drawPlayer(art, look, frame, 0, 0, flip, ball);
  for (const t of [shade, light]) {
    t.globalCompositeOperation = 'source-over';
    t.clearRect(0, 0, 64, 64);
    t.drawImage(art.canvas, 0, 0);
    t.globalCompositeOperation = 'source-in';
    t.fillStyle = t === shade ? '#21112e' : '#ffe9ad';
    t.fillRect(0, 0, 64, 64);
  }
  return stamp;
}

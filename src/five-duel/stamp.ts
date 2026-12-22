import { drawPlayer, type Look } from '../pixel/sprites';

function surface(w: number, h: number) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  return g;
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

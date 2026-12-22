import {KAI,FINN,JAX,RUDY} from './team.ts';
export {KAI,FINN,DUKE,JAX,RUDY,defenders} from './team.ts';
export type Point={x:number;y:number};
export const pt=(x:number,y:number):Point=>({x,y});
export const rim=pt(7.5,1.575);
export const unit=(t:number)=>Math.max(0,Math.min(1,t));
export const dist=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y);
export const mix=(a:Point,b:Point,t:number)=>pt(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t);
export const spot=(ball:number,x:number,y:number)=>pt(ball%2?x:15-x,y);
export const GLASS=-1;
export type Phase='check'|'rush'|'wing'|'drive'|'screen'|'point'|'cut'|'backdoor'|'rebound'|'break'|'corner';
export type Scheme='help'|'pack'|'chase';
export type State={phase:Phase; h:number; p:Point[]; ball:number; scheme:Scheme; edge:number};
export type Move={kind:'drive'|'pass'|'screen'|'return'|'look';next:Phase;label:string;target:number;hint:string;detail:string};
export type Shot={kind:'three'|'layup'|'pullup'|'dunk'|'lob'|'floater';points:2|3;label:string;target:number;
  signature?:'euro'|'quick'|'power'|'putback'|'side'|'pull'|'float';hint:string;detail:string};
export type Action=Shot|Move;
type Pair=[number,number];
// Depth from the far sideline, distance to the attacking baseline, in metres.
// Both teams run the same routes. The projection mirrors only the length axis.
export function setup(phase:Phase,ball:number,scheme:Scheme,edge=0):State {
  const chase=scheme==='chase',pack=scheme==='pack',help=scheme==='help';
  const frame=(h:number,...coords:[Pair,Pair,Pair,Pair,Pair,Pair,Pair,Pair,Pair,Pair]):State=>({
    phase,ball,scheme,h,edge,p:coords.map(([x,y])=>spot(ball,x,y))
  });
  switch(phase){
    case 'check':return frame(KAI,
      [7.6,10.3],[1.83,6.03],[10.45,3.8],[13.2,8.35],[4.4,11.9],
      [7.55,8.58],chase?[2.36,4.87]:pack?[4.14,3.55]:[3.64,5.25],pack?[8.5,2.52]:[9.9,5.48],
      [12.93,6.56],[4.76,8.84]);
    case 'rush':return frame(KAI,
      [7.6,8.75],[1.68,5.36],[11.52,4.66],[13.3,12.33],[3.3,12.77],
      [6.8,6.48],[3,9.76],[9.1,3.29],[11,10.34],[6.36,11.49]);
    case 'drive':return frame(KAI,
      [6.22,4.8],[1.38,3],[10.52,2.78],[12.68,8.18],[4.96,10.96],
      [7.18,6.67],pack?[4.8,6.92]:[2.12,4.78],help?[6.95,3.18]:pack?[7.95,2.54]:[10.31,4.32],
      [12.63,6.45],[8.93,9.3]);
    case 'point':return frame(JAX,
      [6.46,10.79],[1.74,4.05],[9.79,4.31],[12.62,8.64],[4.06,7.44],
      [6.93,9.17],[2.25,5.58],[8.71,2.53],[11.92,6.9],[5.3,5.74]);
    case 'screen':return frame(JAX,
      [7.36,10.73],[1.8,3.81],[6.27,2.88],[10.26,pack?5.95:5.38],[3.21,8.45],
      [7.83,8.41],[2.07,5.43],pack?[6.42,1.58]:[10.68,3.83],pack?[12.43,7.44]:[12.54,6.63],[5.12,6.62]);
    case 'cut':return frame(RUDY,
      [8.14,10.3],[1.43,5.85],[11.02,2.63],[13.12,8.46],[5.19,3.03],
      [7.56,8.56],[2.78,4.46],[9.13,4.72],[12.14,6.54],[5.89,6.4]);
    case 'wing':case 'corner':return frame(FINN,
      [5.82,7.62],phase==='corner'?[1.24,2.94]:[1.64,6.17],[11.36,3.33],[13.44,8.64],[7.31,11.77],
      [6.44,9.51],chase?(phase==='corner'?[2.2,4.39]:[2.8,4.93]):[4.9,4.33],
      [9.25,4.95],[12.2,6.68],[4.05,10.76]);
    case 'backdoor':return frame(KAI,
      [6.1,3.84],[1.62,4.8],[10.8,2.54],[13,7.91],[7.21,10.76],
      [6.15,6.23],[2.13,6.42],[8.52,4.06],[12.1,5.52],[7.05,8.97]);
    case 'break':return {phase,ball,scheme,h:KAI,edge,p:[]};
    case 'rebound':return frame(RUDY,
      [8.05,8.94],[1.25,4.05],[11.23,2.91],[13.27,8.49],[6.21,2.9],
      [7.94,6.91],[3.41,5.66],[10.69,4.77],[12.57,6.54],[6.6,5.7]);
  }
}

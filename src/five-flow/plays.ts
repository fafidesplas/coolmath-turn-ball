import {KAI,FINN,DUKE,JAX,RUDY,roster,learned} from './team.ts';
export {KAI,FINN,DUKE,JAX,RUDY,roster,defenders} from './team.ts';
export type Point={x:number;y:number};
export const pt=(x:number,y:number):Point=>({x,y});
export const rim=pt(7.5,1.575);
export const unit=(t:number)=>Math.max(0,Math.min(1,t));
export const dist=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y);
export const mix=(a:Point,b:Point,t:number)=>pt(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t);
export const spot=(ball:number,x:number,y:number)=>pt(ball%2?x:15-x,y);
export const GLASS=-1;
export type Phase='check'|'rush'|'wing'|'drive'|'screen'|'point'|'cut'|'backdoor'|'rebound'|'roll'|'corner';
export type Scheme='help'|'pack'|'chase';
export type State={phase:Phase; h:number; p:Point[]; ball:number; scheme:Scheme; read:string};
export type Move={kind:'drive'|'pass'|'screen'|'return'|'dish'|'look';next:Phase;label:string;target:number;hint:string;detail:string};
export type Shot={kind:'three'|'layup'|'pullup'|'dunk'|'lob'|'floater';points:2|3;label:string;target:number;
  signature?:'euro'|'quick'|'power'|'putback'|'side'|'pull'|'float';hint:string;detail:string};
export type Action=Shot|Move;
type Pair=[number,number];
// Depth from the far sideline, distance to the attacking baseline, in metres.
// Both teams run the same routes. The projection mirrors only the length axis.
export function setup(phase:Phase,ball:number,scheme:Scheme):State {
  const chase=scheme==='chase',pack=scheme==='pack',help=scheme==='help';
  const wing=roster[FINN].name,point=roster[JAX].name,big=roster[RUDY].name;
  const frame=(h:number,read:string,...coords:[Pair,Pair,Pair,Pair,Pair,Pair,Pair,Pair,Pair,Pair]):State=>({
    phase,ball,scheme,h,read,p:coords.map(([x,y])=>spot(ball,x,y))
  });
  switch(phase){
    case 'check':return frame(KAI,help?'Drive to draw the center. Duke will roll free.':pack?
      'They protect the paint. Find '+wing+' outside.':'They’re chasing '+wing+'. Pass, then cut with Kai.',
      [7.6,10.3],[1.83,6.03],[10.45,3.8],[13.2,8.35],[4.4,11.9],
      [7.55,8.58],chase?[2.36,4.87]:pack?[4.14,3.55]:[3.64,5.25],pack?[8.5,2.52]:[9.9,5.48],
      [12.93,6.56],[4.76,8.84]);
    case 'rush':return frame(KAI,'3 on 2. Two defenders back. Attack before the others recover.',
      [7.6,8.75],[1.68,5.36],[11.52,4.66],[13.3,12.33],[3.3,12.77],
      [6.8,6.48],[3,9.76],[9.1,3.29],[11,10.34],[6.36,11.49]);
    case 'drive':return frame(KAI,pack?wing+' is alone on the wing. Their center stayed home.':
      help?'Their center stepped up. Lob it to Duke!':'Kai beat his man. The center is staying with Duke.',
      [6.22,4.8],[1.38,3],[10.52,2.78],[12.68,8.18],[4.96,10.96],
      [7.18,6.67],pack?[4.8,6.92]:[2.12,4.78],help?[6.95,3.18]:pack?[7.95,2.54]:[10.31,4.32],
      [12.63,6.45],[8.93,9.3]);
    case 'point':return frame(JAX,pack?'Their big stays deep. Call a screen for a pull-up.':'Use a no-look pass to free '+big+', or screen for Duke.',
      [6.46,10.79],[1.74,4.05],[9.79,4.31],[12.62,8.64],[4.06,7.44],
      [6.93,9.17],[2.25,5.58],[8.71,2.53],[11.92,6.9],[5.3,5.74]);
    case 'screen':return frame(JAX,pack?'Their big drops with Duke. '+point+' has room for a pull-up.':'Two follow '+point+'. Duke is free above the rim.',
      [7.36,10.73],[1.8,3.81],[6.27,2.88],[10.26,pack?5.95:5.38],[3.21,8.45],
      [7.83,8.41],[2.07,5.43],pack?[6.42,1.58]:[10.68,3.83],pack?[12.43,7.44]:[12.54,6.63],[5.12,6.62]);
    case 'cut':return frame(RUDY,'The no-look pass beat the help. Finish or feed Duke.',
      [8.14,10.3],[1.43,5.85],[11.02,2.63],[13.12,8.46],[5.19,3.03],
      [7.56,8.56],[2.78,4.46],[9.13,4.72],[12.14,6.54],[5.89,6.4]);
    case 'wing':case 'corner':return frame(FINN,chase?'A hard closeout. Kai cuts behind the defense.':
      wing+' has space. Shoot before the defense recovers.',
      [5.82,7.62],phase==='corner'?[1.24,2.94]:[1.64,6.17],[11.36,3.33],[13.44,8.64],[7.31,11.77],
      [6.44,9.51],chase?(phase==='corner'?[2.2,4.39]:[2.8,4.93]):[4.9,4.33],
      [9.25,4.95],[12.2,6.68],[4.05,10.76]);
    case 'backdoor':return frame(KAI,'Kai catches on the cut. Sidestep the help or send a lob.',
      [6.1,3.84],[1.62,4.8],[10.8,2.54],[13,7.91],[7.21,10.76],
      [6.15,6.23],[2.13,6.42],[8.52,4.06],[12.1,5.52],[7.05,8.97]);
    case 'roll':return frame(DUKE,'Their center catches under the rim.',
      [6.23,5.64],[1.73,3.5],[10.08,2.53],[12.98,7.64],[3.05,10.63],
      [6.76,7.35],[2.84,5.09],[7.14,3.39],[12.23,5.68],[9.32,6.85]);
    case 'rebound':return frame(RUDY,big+' wins the rebound. Go up or kick it out.',
      [8.05,8.94],[1.25,4.05],[11.23,2.91],[13.27,8.49],[6.21,2.9],
      [7.94,6.91],[3.41,5.66],[10.69,4.77],[12.57,6.54],[6.6,5.7]);
  }
}
export const closing=(s:State)=>s.scheme==='chase'&&(s.phase==='wing'||s.phase==='corner');
export const actor=(s:State,a:Action)=>a.target===GLASS?s.h:a.target;
export const signature=(a:Action)=>'next' in a?a.kind==='look':!!a.signature;
export function seconds(a:Action){
  if('next' in a)return a.kind==='screen'?4:a.kind==='drive'?3:2;
  return a.signature==='quick'?1:a.kind==='lob'||a.signature==='euro'?3:2;
}
export function shot(kind:Shot['kind'],label:string,hint:string,detail:string,sig?:Shot['signature']):Shot {
  return {kind,label,hint,detail,points:kind==='three'?3:2,target:kind==='lob'?DUKE:GLASS,signature:sig};
}
export function move(kind:Move['kind'],target:number,next:Phase,label:string,hint:string,detail:string):Move{
  return {kind,target,next,label,hint,detail};
}
export function react(s:State,a:Move){
  // The actual read follows the advertised matchup. No random reroll on commit.
  const scheme=s.phase==='rush'?'help':a.next==='corner'&&s.phase==='drive'?'pack':s.scheme;
  return setup(a.next,s.ball,scheme);
}
export const drop=(s:State)=>s.phase==='screen'&&s.scheme==='pack';
export const seal=(s:State)=>learned(DUKE)&&!drop(s)&&(s.phase==='screen'||s.phase==='drive');
export function actions(s:State,left:number):Action[]{
  const shooter=roster[FINN].name,playmaker=roster[JAX].name,big=roster[RUDY].name;
  const pack=s.scheme==='pack',chase=s.scheme==='chase';
  const deep=shot('three','Deep 3','Long range','A difficult three from well behind the arc.');
  const euro=shot('layup','Euro step',pack?'Crowded':chase||s.phase==='backdoor'?'Open':'Contested','Kai changes direction to beat the big.','euro');
  const lob=shot('lob','Power dunk',drop(s)?'Guarded':seal(s)?'Sealed':'Open',
    drop(s)?'The center stayed with Duke. A lob risks a turnover.':
    seal(s)?'Strong seal. Duke pins his man for a guaranteed finish.':'The lane is free. Feed Duke above the rim for two.','power');
  const quick=shot('three','Quick 3',chase?'Contested':'Open',shooter+' releases in one second off the catch.','quick');
  const kick=move('pass',FINN,'corner','Kick out','Quick 3','Find '+shooter+' in the corner for a catch and shoot.');
  const drive=move('drive',KAI,'drive','Drive',s.phase==='rush'||s.scheme==='help'?'Free Duke':pack?'Free '+shooter:'Beat guard',
    s.phase==='rush'||s.scheme==='help'?'Pull their center up. Duke cuts for a power dunk.':pack?'Pull in the wing defender for a corner three.':'Beat the guard for a clear Euro step.');
  const wing=move('pass',FINN,'wing','Pass',chase&&s.phase!=='rush'?'Set up cut':'Quick 3',chase&&s.phase!=='rush'?'Their guard follows '+shooter+'. Kai can cut behind him.':'Catch and shoot with '+shooter+'.');
  const feed=move('pass',JAX,'point','Pass','Playmaker',playmaker+' can call a screen or fake a pass to free '+big+'.');
  const give=move('return',KAI,'backdoor','Give & go','Free Kai','Find Kai on the back cut for a Euro step.');
  const look=move('look',JAX,'cut','No-look','Free '+big,playmaker+' looks away and passes to '+big+' at the rim.');
  const screen=move('screen',DUKE,'screen','Screen',pack?'Free '+playmaker:'Free Duke',pack?'Duke rolls with his defender, leaving room for a pull-up.':'Duke screens, then rolls behind the help for a dunk.');
  const finish=shot('dunk','Dunk','Open',big+' has a clear path to the rim.');
  const options=():Action[]=>{
    switch(s.phase){
      case 'check':return left<=6?[drive,wing,deep]:[drive,wing,feed];
      case 'rush':return [drive,wing,deep];
      case 'point':return [look,screen,left<=5?shot('three','Shoot 3','Contested','Rise above the guard before time runs out.'):kick];
      case 'drive':return [pack&&learned(KAI)?shot('floater','Floater','Over help','Lift the ball over the waiting center.','float'):euro,kick,...(s.scheme==='help'?[lob]:[])];
      case 'wing':case 'corner':return [chase&&learned(FINN)&&left>=2?
        shot('three','Side step 3','Create room',shooter+' sidesteps the closeout for a cleaner three.','side'):quick,give];
      case 'screen':return [lob,kick,learned(JAX)?
        shot('pullup','Pull-up',pack?'Open':'In rhythm',playmaker+' stops short behind the screen.','pull'):
        shot('pullup','Pull-up',pack?'Open':'Contested',pack?'Shoot before the guard gets around the pick.':'A short jumper over two defenders.')];
      case 'backdoor':return [euro,lob];
      case 'cut':return [finish,kick,lob];
      case 'rebound':return [shot('layup','Putback','Close',big+' has the inside position.','putback'),kick];
      case 'roll':return [shot('layup','Layup','Close','Go up strong.'),kick];
    }
  };
  return options().filter(a=>!('next' in a)||seconds(a)<left);
}

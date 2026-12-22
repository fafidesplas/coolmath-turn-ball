export type Conference='East'|'West';
export const rounds=['First round','Conference semis','Conference finals','Grand final'];
export const club=-1;
const rank=[1,1,2,4,5,3,6,7,4,5,3,6,2,7,8];
export type Fixture={a:number;b:number;score?:[number,number]};
export type Cup={side:Conference;stages:Fixture[][]};
const pair=(clubs:number[]):Fixture[]=>clubs.flatMap((a,i)=>i%2?[]:[{a,b:clubs[i+1]}]);
export const winner=(g:Fixture)=>g.score?g.score[0]>g.score[1]?g.a:g.b:undefined;
export const ourGame=(stage:Fixture[])=>stage.find(g=>g.a===club||g.b===club);
export function nextGame(cup:Cup){
  const game=ourGame(cup.stages.at(-1)!);
  return game?.score?undefined:game;
}
export const opponent=(g:Fixture)=>g.a===club?g.b:g.a;
export const champion=(cup:Cup)=>cup.stages.length===4?winner(cup.stages[3][0]):undefined;
export const wonConference=(cup:Cup)=>!!cup.stages[2]&&cup.stages[2].some(g=>winner(g)===club);
export function createCup(side:Conference):Cup {
  // 8 vs 1, 4 vs 5, 3 vs 6 and 2 vs 7 in each half of the draw.
  const east=[side==='East'?club:14,0,3,4,5,6,2,7];
  const west=[side==='West'?club:14,1,8,9,10,11,12,13];
  return {side,stages:[pair([...east,...west])]};
}
function simulate(game:Fixture,rng:()=>number):[number,number]{

  const score=(id:number)=>8+Math.round(rng()*12+(8-rank[id])*.6);
  const a=score(game.a),b=score(game.b);
  return a===b?(rng()<.5?[a+2,b]:[a,b+2]):[a,b];
}
export function playRound(cup:Cup,us:number,them:number,rng=Math.random){
  if(!nextGame(cup)||us===them)return;
  // Resolve the other games at the same time. If eliminated, simulate the
  // remaining rounds as well so the bracket always tells the whole story.
  for(;;){
    const games=cup.stages.at(-1)!;
    for(const g of games)g.score=g.a===club?[us,them]:g.b===club?[them,us]:simulate(g,rng);
    if(games.length===1)return;
    const next=pair(games.map(g=>winner(g)!));
    cup.stages.push(next);
    if(ourGame(next))return;
  }
}
export function validCup(c:Cup){
  if((c.side!=='East'&&c.side!=='West')||!Array.isArray(c.stages)||!c.stages.length||c.stages.length>4)return false;
  let draw=createCup(c.side).stages[0];
  for(const [k,games] of c.stages.entries()){
    if(!Array.isArray(games)||games.length!==draw.length)return false;
    const pending=k===c.stages.length-1&&!games[0].score;
    if(pending&&!ourGame(games))return false;
    for(const [i,g] of games.entries()){
      if(g.a!==draw[i].a||g.b!==draw[i].b)return false;
      if(pending){if(g.score!==undefined)return false;}
      else if(!Array.isArray(g.score)||g.score.length!==2||g.score[0]===g.score[1]||
        g.score.some(n=>!Number.isSafeInteger(n)||n<0))return false;
    }
    if(!pending&&k===c.stages.length-1&&k!==3)return false;
    draw=pair(games.map(g=>winner(g)!));
  }
  return true;
}

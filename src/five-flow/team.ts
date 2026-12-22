import {createCup,nextGame,champion,playRound,validCup,wonConference,type Cup,type Conference} from './league.ts';
export const KAI=0, FINN=1, DUKE=2, JAX=3, RUDY=4, N=5;
export const five=[KAI,FINN,DUKE,JAX,RUDY];
export const defenders=five.map(i=>i+N);
export const players=[
  {name:'Kai',no:3,role:'Slasher',skill:'Euro step',setup:'Drive past the guard',weak:'Contact',edge:'Drive past the guard. If the center stays with Duke, step around the help.',skin:'#c98a5a',hair:'#251729',style:1,three:.43,inside:.86,stop:.43},
  {name:'Finn',no:11,role:'Shooter',skill:'Quick 3',setup:'Shoot off a pass',weak:'Inside shots',edge:'Pass to Finn for a one-second release. If they chase him, send Kai on a back cut.',skin:'#f3b77b',hair:'#9f4221',style:4,three:.74,inside:.62,stop:.45},
  {name:'Duke',no:55,role:'Center',skill:'Power dunk',setup:'Draw his man or screen',weak:'Range',edge:'Pull the center out with Kai or call a screen with the playmaker. Then feed the roll.',skin:'#6d3e2e',hair:'#171529',style:-1,three:.15,inside:.98,stop:.61},
  {name:'Jax',no:23,role:'Playmaker',skill:'No-look',setup:'Pass to the playmaker',weak:'Finishing',edge:'Pass to Jax, then hit the cutter. His passes add 3 points to the receiver’s shot chance.',skin:'#975036',hair:'#24182a',style:3,three:.46,inside:.60,stop:.42},
  {name:'Rudy',no:34,role:'Enforcer',skill:'Chase-down',setup:'Help, then rotate',weak:'Shooting',edge:'Recovers to block the roll when Duke helps. Crashes the glass for putbacks.',skin:'#edb273',hair:'#ec3523',style:2,three:.24,inside:.88,stop:.82},
  {name:'Miles',no:9,role:'Shooter',skill:'Quick 3',setup:'Shoot off a pass',weak:'Deep shots',edge:'Catch and shoot in one second. Stronger on defense than Finn, less accurate from deep.',skin:'#955030',hair:'#16182d',style:-1,three:.64,inside:.79,stop:.66},
  {name:'Leon',no:17,role:'Playmaker',skill:'No-look',setup:'Pass to the playmaker',weak:'Defense',edge:'Find a cutter with a no-look pass. Better pull-ups than Jax, less help for receivers.',skin:'#b67747',hair:'#ffc45c',style:2,three:.49,inside:.82,stop:.30},
  {name:'Bruno',no:44,role:'Enforcer',skill:'Chase-down',setup:'Help, then rotate',weak:'Recovery',edge:'Send help, then rotate for a block. Stronger inside than Rudy, less reach on defense.',skin:'#efae87',hair:'#22182d',style:4,three:.23,inside:.97,stop:.65},
];
const notes=['Their center helps on drives. Feed Duke.','They chase the shooter. Look for a cut.','They pack the paint. Swing it outside.'];
const attacks=['Drive first, then find the wing.','They hunt threes and run off screens.','Their bigs attack the basket.'];
function rival(name:string,scheme:number,book:number,kit:string[]){
  return {name,scheme,book,color:kit[2],kit,note:notes[scheme],attack:attacks[book]};
}
export const rivals=[
  rival('Surge',0,0,['#cb3227','#88211c','#f68e33','#fff3d4']),
  rival('Hawks',1,1,['#36224d','#1b1636','#ff7931','#ffbc39']),
  rival('Towers',2,2,['#005369','#092342','#00d4be','#a7fff5']),
  rival('Comets',1,0,['#5525a9','#271550','#ec89ff','#ffdb43']),
  rival('Reef',2,1,['#006758','#023442','#3af2a3','#feffad']),
  rival('Blaze',0,2,['#ab3516','#481217','#ff9e21','#ffe394']),
  rival('Orbit',1,2,['#122071','#0a1149','#749dff','#ffcb78']),
  rival('Crest',0,1,['#803763','#440835','#ff85b4','#fff4ba']),
  rival('Drift',2,0,['#154279','#0b1c42','#78e5ff','#ffac42']),
  rival('Vipers',0,1,['#325519','#172f13','#a1ea32','#feffab']),
  rival('Ember',1,2,['#972314','#4a131f','#ff7552','#ffd333']),
  rival('Pulse',2,1,['#6f207b','#280b43','#fc7fed','#80d7ff']),
  rival('Dunes',0,2,['#7b4112','#342112','#ffbd32','#fff1ad']),
  rival('Rooks',1,0,['#222641','#0a1234','#b0c5ff','#eb3838']),
  rival('Nova',2,2,['#4931b9','#191143','#9990ff','#82fff7']),
];
export const slots=[FINN,JAX,RUDY];
export const fees=[100,125,150];
export const lessons=[
  ['Floater','When they pack the paint, float it over the big after a drive.'],
  ['Side step 3','Against a hard closeout, step sideways for a cleaner three.'],
  ['Strong seal','Hold off the big. An open lob after a screen or drive is automatic.'],
  ['Pull-up','After a screen, stop short for a cleaner midrange shot.'],
  ['Crash glass','Gain 12 percentage points on offensive rebounds after the first miss.'],
];
export const slotOf=(id:number)=>id<N?id:slots[id-N];
export const xpPerLevel=6, maxLevel=6, trainingFee=100;
export const levelAt=(xp:number)=>Math.min(maxLevel,1+Math.floor(xp/xpPerLevel));
const emptyBuilds=()=>players.map((): [number,number]=>[0,0]);
const fresh=()=>({games:0,wins:0,team:five.slice(),signed:[] as number[],xp:players.map(()=>0),
  builds:emptyBuilds(),links:players.map(()=>players.map(()=>0)),credits:0,intro:false,cup:null as Cup|null,runs:0,titles:0,crowns:0});
type Career=ReturnType<typeof fresh>;
const legacy='turnball-anime-arena-v1',saveKey='turnball-anime-arena-v2';
const ok=(x:number)=>Number.isSafeInteger(x)&&x>=0;
export function decode(v:Career,old=false):Career|undefined{
  if(!v||!ok(v.games)||!ok(v.wins)||v.wins>v.games||!Array.isArray(v.signed)||
    !v.signed.every(id=>[5,6,7].includes(id))||new Set(v.signed).size!==v.signed.length||
    !Array.isArray(v.team)||v.team.length!==N||!v.team.every((n,i)=>n===i||slots[n-N]===i&&v.signed.includes(n))||
    !Array.isArray(v.xp)||v.xp.length!==players.length||!v.xp.every(ok)||
    !Array.isArray(v.links)||v.links.length!==players.length||!v.links.every(row=>Array.isArray(row)&&row.length===players.length&&row.every(ok)))return;
  if(old)return {...fresh(),games:v.games,wins:v.wins,team:v.team,signed:v.signed,xp:v.xp,links:v.links,
    credits:Math.max(0,Math.min(3,v.games)-v.signed.length)*150};
  // Earlier careers earned the same levels. Their new points start unspent.
  const builds=v.builds===undefined?emptyBuilds():v.builds;
  if(!Array.isArray(builds)||builds.length!==players.length||!builds.every((row,id)=>
    Array.isArray(row)&&row.length===2&&row.every(ok)&&row[0]+row[1]<levelAt(v.xp[id])))return;
  if([v.credits,v.titles,v.crowns,v.runs].every(ok)&&typeof v.intro==='boolean'&&
    (v.cup===null||validCup(v.cup)))return {...v,builds};
}
function restore(){
  for(const key of [saveKey,legacy]){
    try{
      const data=decode(JSON.parse(localStorage.getItem(key)??'null'),key===legacy);
      if(data)return data;
    }catch{/* Private browsing or invalid data. */}
  }
  return fresh();
}
// The presentation has a volatile career. Never read or overwrite the user's save.
export const demo=typeof location!=='undefined'&&new URLSearchParams(location.search).has('demo');
function showcase():Career{
  const c=fresh();
  c.intro=true;c.credits=350;c.games=2;c.wins=1;c.xp=[5,8,7,10,4,0,0,0];
  c.cup=createCup('East');c.runs=1;
  c.links[KAI][DUKE]=c.links[DUKE][KAI]=2;
  c.links[JAX][RUDY]=c.links[RUDY][JAX]=1;
  return c;
}
export const record=demo?showcase():restore();
export const roster=record.team.map(id=>players[id]);
export const level=(id:number)=>levelAt(record.xp[id]);
export const learned=(i:number)=>level(record.team[i])>=2;
export const owned=(id:number)=>Number.isInteger(id)&&id>=0&&(id<N||record.signed.includes(id));
export const unspent=(id:number)=>level(id)-1-record.builds[id][0]-record.builds[id][1];
// Preview the exact same build as the match engine without spending a point.
export type Area=0|1;
export const scoring=(id:number,preview?:Area)=>(level(id)-1)*.012+(record.builds[id][0]+Number(preview===0))*.02;
export const defense=(id:number,preview?:Area)=>Math.min(1,players[id].stop+(level(id)-1)*.012+(record.builds[id][1]+Number(preview===1))*.03);
export const passing=(id:number,preview?:Area)=>slotOf(id)===JAX?
  (id===JAX?.03:0)+(record.builds[id][1]+Number(preview===1))*.015:0;
export const bond=(a:number,b:number)=>Math.min(3,record.links[a][b])*.015;
export const link=(i:number,j:number)=>record.links[record.team[i]][record.team[j]];
export const syncBonus=(i:number,j:number)=>i===j||i<0?0:bond(record.team[i],record.team[j])+passing(record.team[i]);
export let saved=true;
function persist(){
  if(demo)return;
  try{localStorage.setItem(saveKey,JSON.stringify(record));saved=true;}catch{saved=false;}
}
export function completeIntro(){
  if(record.intro)return;
  record.intro=true;
  record.credits+=20;
  record.team.forEach(id=>record.xp[id]++);
  persist();
}
export function enter(side:Conference){
  if(record.cup&&nextGame(record.cup))return;
  record.cup=createCup(side);
  record.runs++;
  persist();
}
export function sign(id:number){
  const fee=fees[id-N];
  if(!Number.isInteger(id)||!fee||record.signed.includes(id)||record.credits<fee)return;
  record.credits-=fee;
  record.signed.push(id);
  persist();
}
export function select(i:number,id:number){
  if(!slots.includes(i)||(id!==i&&(slots[id-N]!==i||!record.signed.includes(id))))return;
  record.team[i]=id;
  roster[i]=players[id];
  persist();
}
export function invest(id:number,area:Area){
  if(!owned(id)||(area!==0&&area!==1)||unspent(id)<=0)return false;
  record.builds[id][area]++;
  persist();
  return true;
}
export function train(id:number){
  if(!owned(id)||record.credits<trainingFee||level(id)>=maxLevel)return false;
  record.credits-=trainingFee;
  record.xp[id]=Math.min(record.xp[id]+2,(maxLevel-1)*xpPerLevel);
  persist();
  return true;
}
export function settle(points:number[],earned:number[],pairs:[number,number][],league:boolean){
  const won=points[0]>points[1],cup=league?record.cup:null;
  if(league&&(!cup||!nextGame(cup)))throw Error('Missing fixture');
  const pay=won?120:80;
  record.games++;if(won)record.wins++;
  record.credits+=pay;
  record.team.forEach((id,i)=>record.xp[id]+=earned[i]);
  for(const [a,b] of pairs){
    record.links[record.team[a]][record.team[b]]++;
    record.links[record.team[b]][record.team[a]]++;
  }
  if(cup){
    const wasChampion=wonConference(cup);
    playRound(cup,points[0],points[1]);
    if(!wasChampion&&wonConference(cup))record.crowns++;
    if(champion(cup)===-1)record.titles++;
  }
  persist();
  return pay;
}

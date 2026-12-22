export const KAI=0,FINN=1,DUKE=2,JAX=3,RUDY=4,N=5;
export const five=[KAI,FINN,DUKE,JAX,RUDY], defenders=five.map(i=>i+N);
export const skills=['drive','pass','shot','finish','oreb','guard','steal','contest','block','dreb'] as const;
export type Skill=typeof skills[number];
export const names:Record<Skill,string>={drive:'Drive',pass:'Pass',shot:'Shooting',finish:'Finish',oreb:'Off. rebound',
  guard:'On-ball',steal:'Intercept',contest:'Contest',block:'Block',dreb:'Def. rebound'};
const roles=['Slasher','Shooter','Center','Playmaker','Enforcer'];
const specials=['Ankle breaker','Quick 3','Posterizer','No-look','Chase-down'];
const triggers=['Extra burst when the defense cuts off a drive.','Shoot off a catch in just one second.',
  'Attack a protected rim on a lob.','Disguise the pass to the cutter.','Recover to block an inside finish.'];
function player(name:string,no:number,i:number,values:[number,number,number,number,number,number,number,number,number,number]){
  return {name,no,role:roles[i],skill:specials[i],trigger:triggers[i],
    ratings:Object.fromEntries(skills.map((key,j)=>[key,values[j]])) as Record<Skill,number>};
}
export type Player=ReturnType<typeof player>;
export type Squad=readonly Player[];
export const roster=[
  player('Kai',3,0,[94,76,61,83,48,76,65,68,43,51]),
  player('Finn',11,1,[70,69,93,65,49,62,81,73,42,54]),
  player('Duke',55,2,[54,57,38,96,88,60,54,67,86,94]),
  player('Jax',23,3,[80,96,78,70,50,73,90,74,53,55]),
  player('Rudy',34,4,[63,65,53,85,92,76,61,81,95,85]),
];
export const looksHome=[
  {skin:'#c98a5a',hair:'#251729',style:1},{skin:'#f3b77b',hair:'#9f4221',style:4},
  {skin:'#6d3e2e',hair:'#171529',style:-1},{skin:'#975036',hair:'#24182a',style:3},
  {skin:'#edb273',hair:'#ec3523',style:2},
];
export const surge=[
  player('Ace',1,0,[85,80,68,77,47,90,59,76,51,53]),
  player('Rio',8,1,[73,72,88,71,47,66,79,81,48,55]),
  player('Bo',33,2,[55,61,41,90,94,58,50,63,93,88]),
  player('Teo',10,3,[87,87,83,75,53,67,78,72,50,60]),
  player('Fox',40,4,[66,63,55,89,85,67,59,75,88,90]),
];
export const rivals=[{name:'Surge',kit:['#cb3227','#88211c','#f68e33','#fff3d4']}];

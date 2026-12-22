import { roles, five, SG, SF, PF, starters, roster, lineup, type Growth } from './rules';
import { sfx } from '../audio';
import { looks } from './match';
import { icon as pic } from '../pixel/pxicons';

const key='turnball-sunset-five-v2';
type Data={ best:number; xp:number[]; connections:number[]; games:number; signed:number[]; team:number[] };
const empty=():Data=>({best:0,xp:roster.map(()=>0),connections:Array(roster.length**2).fill(0),games:0,signed:[],team:[...five]});
function restore(){
  try{
    const v=JSON.parse(localStorage.getItem(key)??'null') as Data|null;
    if(v && v.team.length===5&&v.connections.length===64&&v.xp.length===8&&
       [...v.connections,...v.xp,v.best,v.games].every(x=>Number.isSafeInteger(x)&&x>=0)&&
       v.signed.every(id=>[5,6,7].includes(id))&&v.team.every((id,i)=>id===i||(v.signed.includes(id)&&id===i+4)))return v;
  }catch{ /* Session-only progress if storage is unavailable. */ }
  return empty();
}
export const record=restore();
function save(){try{localStorage.setItem(key,JSON.stringify(record));}catch{/* Keep playing in memory. */}}
const grade=(id:number)=>Math.min(5,Math.floor(record.xp[id]/6));
export const career:Growth={level:five.map(()=>0),links:record.connections};
const base=looks.slice(0,5).map(a=>({...a}));
const reserves=[
  {...base[SG],hairStyle:-1,skin:'#7e472c',kit:{...base[SG].kit,band:'#ff9017'}},
  {...base[SF],hairStyle:2,skin:'#c18050',hair:'#ffc45c'},
  {...base[PF],hairStyle:4,skin:'#e3ae83',hair:'#1e1522'},
];
function sync(){
  five.forEach(i=>{
    const id=record.team[i];
    lineup[i]=id;
    roles[i]=roster[id];
    career.level[i]=grade(id);
    Object.assign(looks[i],id===i?base[i]:reserves[id-5],{num:roles[i].no});
  });
}
sync();
export function settle(earn:number[],score:number) {
  const news:string[]=[];
  record.team.forEach((id,i)=>{
    record.xp[id]+=earn[i];
    if(grade(id)>career.level[i])news.push(`${roles[i].name} Lv ${grade(id)+1}`);
  });
  record.best=Math.max(score,record.best);record.games++;
  sync();save();return news;
}
export function teamRoom(root:HTMLElement) {
  const button=document.createElement('button');
  button.id='squad';
  root.querySelector('#start')!.append(button);
  const dialog=document.createElement('dialog');
  dialog.id='team-room';
  dialog.setAttribute('aria-labelledby','team-title');
  root.append(dialog);
  const tickets=()=>Math.min(3,record.games)-record.signed.length;
  const refresh=()=>{
    button.innerHTML=`${pic('team',16)} Squad ${tickets()>0?` <b>+${tickets()}</b>`:''}`;
    button.hidden=record.games===0;
  };
  const display=()=>{
    const choice=(id:number,slot:number)=>{
      const r=roster[id],active=record.team[slot]===id, signed=id<5||record.signed.includes(id);
      const text=active?'Starting':signed?'Start':tickets()>0?'Sign & start':'Locked';
      const disabled=active||(!signed&&tickets()<1);
      return `<button data-id="${id}" data-slot="${slot}" class="${active?'active':''}" ${disabled?'disabled':''}>
        <span class="profile face-${id}"></span>
        <span class="identity"><b>${r.name} · Lv ${grade(id)+1}</b><small>${r.skill}</small></span><i>${text}</i></button>`;
    };
    dialog.innerHTML=`<form method="dialog"><button class="dismiss" aria-label="Close squad">×</button></form>
      <h2 id="team-title">Sunset Five</h2>
      <p>${tickets()>0?`${tickets()} signing${tickets()>1?'s':''} available. Pick a player to join your starting five.`:record.signed.length===3?'Full squad. Rotate your starters between games.':'Play another game to sign a player.'}</p>
      <div class="fixed">${[0,4].map(i=>`<span>${roles[i].pos} · ${roles[i].name} Lv ${career.level[i]+1}</span>`).join('')}</div>
      ${[SG,SF,PF].map(i=>`<section><h3>${starters[i].role}</h3><div>${choice(i,i)}${choice(i+4,i)}</div></section>`).join('')}
      <p>Players earn a level every 6 XP, up to Lv 6. Playing, scoring and rebounding earn XP. Benched players keep their progress.</p>
      <form method="dialog"><button class="done">Done</button></form>`;
  };
  button.onclick=()=>{display();dialog.showModal();sfx.tap();};
  dialog.addEventListener('click',e=>{
    const b=(e.target as HTMLElement).closest<HTMLButtonElement>('[data-id]');
    if(!b||b.disabled)return;
    const id=Number(b.dataset.id), slot=Number(b.dataset.slot);
    if(id>=5&&!record.signed.includes(id)){
      if(tickets()<1)return;
      record.signed.push(id);
      sfx.levelUp();
    }else sfx.tap();
    record.team[slot]=id;
    sync();save();display();refresh();
  });
  refresh();
  return refresh;
}

import {icon} from '../pixel/pxicons';
import {sfx} from '../audio';
import {club,champion,rounds,winner,nextGame,opponent,createCup,type Conference,type Cup} from './league';
import {record,enter,rivals,saved} from './team';

const cupIcon=()=>icon('trophy',48);
const name=(id:number)=>id===club?'You':rivals[id].name;
const color=(id:number)=>id===club?'#ffde39':rivals[id].color;
const close='<form method="dialog"><button class="close" aria-label="Close">×</button></form>';
const panel=()=>document.querySelector<HTMLDialogElement>('#season')!;
const title=(text:string)=>close+`<h2 id="league-title" tabindex="-1" autofocus>${text}</h2>`;
function open(){
  const d=panel();
  if(!d.open)d.showModal();
  d.scrollTop=0;
}
const stats=()=>`<div class="history">${record.wins} W · ${record.games-record.wins} L <span>${record.crowns} conference wins</span><strong>${cupIcon()} ${record.titles} titles</strong></div>`;
export function sidePicker(refresh:()=>void,score?:number[],first=false){
  const d=panel();
  const choice=(side:Conference)=>{
    const draw=createCup(side),other=rivals[opponent(nextGame(draw)!)];
    return `<button class="conference" data-side="${side}">
      <span>${side}</span>
      <strong>vs ${other.name}</strong>
      <small>${other.note}</small>
      <b>Join ${side} ${icon('next',32)}</b>
    </button>`;
  };
  d.innerHTML=title(score?'Buzzer beater!':'Road to the title')+`
    ${score?`<div class="victory">You <b>${score[0]} – ${score[1]}</b> Surge</div>
    <p>${first?'Opening win · +20 credits · +1 XP for all five':'Tutorial complete · Replay'}</p>`:stats()}
    <h3>Choose your conference</h3>
    <p>Win three knockout games to take your conference. Then beat the other champion in the Grand Final.</p>
    <div class="split">${choice('East')}${choice('West')}</div>
    <p class="note">One loss ends a run. Keep your players, XP, chemistry and credits for the next one.</p>`;
  d.querySelectorAll<HTMLButtonElement>('[data-side]').forEach(b=>b.onclick=()=>{
    enter(b.dataset.side as Conference);
    sfx.levelUp();
    refresh();
    bracket(refresh);
  });
  open();
}
export function cupTitle(c:Cup){
  return nextGame(c)?rounds[c.stages.length-1]:champion(c)===club?'Champions':'Run complete';
}
export function bracket(refresh:()=>void,index?:number){
  const cup=record.cup;
  if(!cup){sidePicker(refresh);return;}
  const d=panel(),round=index??cup.stages.length-1,games=cup.stages[round],game=nextGame(cup);
  const win=champion(cup);
  const side=(a:number,n?:number,top=false)=>`<div class="entrant ${a===club?'you':''} ${top?'advance':''}" style="--jersey:${color(a)}"><span>${name(a)}</span><strong>${n??'–'}</strong></div>`;
  const draw=(west:boolean)=>games.slice(west?games.length/2:0,games.length===1?1:west?games.length:games.length/2).map(g=>
    `<div class="fixture ${g.a===club||g.b===club?'ours':''}">${side(g.a,g.score?.[0],winner(g)===g.a)}${side(g.b,g.score?.[1],winner(g)===g.b)}</div>`).join('');
  d.innerHTML=title('Playoffs')+stats()+`
    <div class="headline">${cupIcon()} <span>Run ${record.runs} · ${cup.side}<strong>${win!==undefined?name(win)+(win===club?' win the title!':' win the title'):cupTitle(cup)+' · vs '+name(opponent(game!))}</strong></span></div>
    <nav aria-label="Rounds">${['Round 1','Semis','Conf. finals','Final'].map((label,i)=>`<button data-round="${i}" aria-pressed="${round===i}" ${i>=cup.stages.length?'disabled':''}>${label}</button>`).join('')}</nav>
    ${games.length===1?`<div class="final-pair"><h3>East vs West</h3>${draw(false)}</div>`:
    `<div class="split draw"><div><h3>East</h3>${draw(false)}</div><div><h3>West</h3>${draw(true)}</div></div>`}
    ${game?`<p><b>${name(opponent(game))}</b> · ${rivals[opponent(game)].attack} ${rivals[opponent(game)].note}</p>`:'<p>Your squad and training carry over to the next run.</p>'}
    <button class="go" id="return">${game?'Back to team':'New run'}</button>`;
  d.querySelectorAll<HTMLButtonElement>('[data-round]').forEach(b=>b.onclick=()=>bracket(refresh,Number(b.dataset.round)));
  d.querySelector<HTMLButtonElement>('#return')!.onclick=()=>game?d.close():sidePicker(refresh);
  open();
}
export function statusLine(){
  const c=record.cup;
  if(!saved)return 'Storage unavailable · Progress lasts this session';
  if(!c)return record.intro?'Playoffs · Choose East or West':'Prologue · Down one with 10 seconds left';
  return `${c.side} · ${cupTitle(c)} <span class="steps">${rounds.map((_,i)=>{
    const f=c.stages[i]?.find(g=>g.a===club||g.b===club);
    return `<i class="${f?f.score?winner(f)===club?'done':'out':'active':''}"></i>`;
  }).join('')}</span>`;
}

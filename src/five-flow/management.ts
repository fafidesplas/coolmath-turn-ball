import {icon} from '../pixel/pxicons';
import {sfx} from '../audio';
import {face,accents} from './closeup';
import {record,players,N,JAX,slotOf,fees,slots,level,lessons,bond,owned,unspent,invest,sign,select,
  train,levelAt,trainingFee,xpPerLevel,maxLevel,demo,saved} from './team';
import {samples} from './scouting';
import './management.css';

type Page='squad'|'market';
type Action='sign'|'train'|'start'|'attack'|'specialty';
const coin=()=>icon('coin',32);
const agentIds=slots.map((_,k)=>N+k);
const bench=()=>players.map((_,i)=>i).filter(i=>owned(i)&&!record.team.includes(i));
const points=(id:number)=>unspent(id)>0?`<em title="Available upgrades">+${unspent(id)}</em>`:'';
const label=(i:number)=>i===JAX?'Passing':'Defense';
const clicked=(value:string,text:string,extra='')=>`<button type="button" data-do="${value}" ${extra}>${text}</button>`;
const xp=(id:number)=>level(id)===maxLevel?'MAX':(record.xp[id]%xpPerLevel)+' / '+xpPerLevel+' XP';

function list(page:Page,id:number){
  function row(n:number){
    const p=players[n],price=fees[n-N];
    const end=page==='squad'?`${points(n)}Lv ${level(n)}`:owned(n)?'Signed':`${coin()} ${price}`;
    return clicked('player-'+n,`${face(n)}<span><strong>${p.name}</strong><small>${p.role}</small></span><b>${end}</b>`,
      `class="mp-row" aria-pressed="${n===id}"`);
  }
  if(page==='market')return `<h3>Free agents</h3>${agentIds.map(row).join('')}
    <div class="mp-guide"><strong>Recruiting</strong>Sign a player to your bench, then choose who starts. Swaps are free.</div>
    <div class="mp-guide"><strong>Match rewards</strong>Win +120 credits<br>Loss +80 credits</div>`;
  const subs=bench();
  return `<h3>Starting five</h3>${record.team.map(row).join('')}
    <h3>Bench <span>${subs.length}</span></h3>${subs.length?subs.map(row).join(''):clicked('market','+ Find a reserve','class="mp-find"')}`;
}

function numbers(id:number,other?:number){
  const before=other===undefined?undefined:samples(other);
  const title=other===undefined?'On court':'vs '+players[other].name;
  return `<section class="mp-rates"><h3>${title}${before?'<small>Difference in points</small>':''}</h3>
    ${samples(id).map(([name,value],i)=>{
      const pct=Math.round(value*100),diff=before?pct-Math.round(before[i][1]*100):0;
      const delta=`<em class="${diff<0?'negative':''}">${diff>0?'+':''}${diff||'–'}</em>`;
      return `<div class="mp-measure">${name}<b>${pct}%</b>${before?delta:''}</div>
        <div class="mp-track"><i style="width:${pct}%"></i>${before?`<u style="left:${before[i][1]*100}%"></u>`:''}</div>`;
    }).join('')}
    <small>Typical plays without chemistry.</small></section>`;
}

function combos(id:number){
  const mates=record.team.filter(n=>slotOf(n)!==slotOf(id)).sort((a,b)=>bond(id,b)-bond(id,a));
  return `<div class="mp-combos"><strong>Chemistry</strong>
    ${mates.map(n=>clicked('player-'+n,`${players[n].name} <b>+${+(bond(id,n)*100).toFixed(1)}%</b>`,
      `title="View ${players[n].name} · ${record.links[id][n]} assisted baskets"`)).join('')}</div>
    <small>Each assisted basket adds 1.5 points to the pair’s shot chance, up to 4.5.</small>`;
}

function dossier(id:number,other?:number){
  const p=players[id],slot=slotOf(id),[move,how]=lessons[slot],ready=level(id)>=2;
  const moves=`<section class="mp-skills"><h3>Playbook</h3><strong>${icon('star')} ${p.skill}</strong><p>${p.edge}</p>
    <strong class="${ready?'':'locked'}">${icon(ready?'check':'lock')} ${move} ${ready?'':'<small>Lv 2</small>'}</strong><p>${how}</p></section>`;
  const comparison=other===undefined?combos(id):`<div class="mp-versus">${face(other)}<span><strong>${players[other].name} · Lv ${level(other)}</strong>
    ${owned(id)?'Moves to the bench if you start '+p.name+'.':'Current starter. Signing keeps the lineup intact.'}</span></div>`;
  return `<div class="mp-body"><div class="mp-stats">${numbers(id,other)}${moves}</div><div class="mp-links">${comparison}</div></div>`;
}

function development(id:number){
  const slot=slotOf(id),[a,b]=record.builds[id],bank=unspent(id);
  const pick=(key:string,name:string,n:number,hint:string)=>clicked(key,`<strong>${name} <b>+${n}</b></strong><span>${hint}</span>`,bank?'':'disabled');
  const boost=slot===JAX?'Add 1.5 points to the receiver’s shot chance.':'Add 3 to the defensive rating for stops and contests.';
  const full=level(id)===maxLevel;
  return `<div class="mp-body mp-development"><h3>Player development <b>${bank} point${bank===1?'':'s'} left</b></h3>
    <p>Every 6 XP earns a level and a point. Pick a strength to preview the change.</p>
    <div class="mp-upgrades">${pick('attack','Scoring',a,'Add 2 points to shot chances, up to the shot cap.')}
      ${pick('specialty',label(slot),b,boost)}</div>
    <h3>${full?'Max level reached':'Next level · Lv '+(level(id)+1)}</h3>
    <p>${full?'You can still spend any remaining points.':(xpPerLevel-record.xp[id]%xpPerLevel)+' XP left. '+(level(id)===1?'Unlock '+lessons[slot][0]+' and earn a point.':'Improve scoring and defense and earn another point.')}</p>
    <p>Starters earn 1–5 XP per match. Paid training also works for reserves.</p></div>`;
}

function confirmation(id:number,action:Action){
  const p=players[id],slot=slotOf(id),other=players[record.team[slot]];
  const cost=action==='train'?trainingFee:action==='sign'?fees[id-N]:0;
  const after=Math.min((maxLevel-1)*xpPerLevel,record.xp[id]+2),next=levelAt(after);
  const title=action==='sign'?'Sign '+p.name:action==='start'?'Start '+p.name:action==='train'?'Train '+p.name:
    'Upgrade '+(action==='attack'?'scoring':label(slot).toLowerCase());
  const effect=action==='sign'?p.name+' joins your bench. '+other.name+' keeps the starting spot.':
    action==='start'?other.name+' moves to the bench. Both players keep their XP and chemistry.':
    action==='train'?`+${after-record.xp[id]} XP · ${next>level(id)?'Level '+next+' and 1 upgrade point'+(next===2?' · Unlock '+lessons[slot][0]:''):((after%xpPerLevel)+' / '+xpPerLevel+' XP toward level '+(next+1))}`:
    'Spend 1 point on '+p.name+'. This choice is permanent.';
  let changes='';
  if(action==='attack'||action==='specialty'){
    const before=samples(id);
    changes=samples(id,action==='attack'?0:1).map(([name,value],i)=>{
      const old=before[i][1];
      return old===value?'':`<strong>${name} &nbsp; ${Math.round(old*100)}% → ${Math.round(value*100)}%</strong>`;
    }).join('');
  }
  return `<div class="mp-body mp-confirm"><h3>${title}?</h3><p>${effect}</p>${changes}
    ${cost?`<strong>${coin()} ${record.credits} − ${cost} = ${record.credits-cost} credits left</strong>`:''}</div>`;
}

export function manage(refresh:()=>void,page:Page='squad',id=page==='market'?agentIds.find(n=>!owned(n))??N:record.team[0]){
  const panel=document.querySelector<HTMLDialogElement>('#management')!;
  let develop=false,pending:Action|undefined,notice='';
  function draw(focus?:string){
    const p=players[id],slot=slotOf(id),starter=record.team[slot],active=starter===id,full=level(id)===maxLevel;
    const alt=active?slot===id?N+slots.indexOf(slot):slot:starter;
    const status=active?'Starter':owned(id)?'Bench':'Free agent';
    const primary=(key:string,text:string,disabled=false)=>clicked(key,text,'class="mp-primary" '+(disabled?'disabled':''));
    const pay=(key:string,text:string,cost:number)=>primary(key,record.credits<cost?'Need '+(cost-record.credits)+' more credits':text+' '+coin()+' '+cost,record.credits<cost);
    const buttons=()=>{
      if(pending)return clicked('cancel','Cancel')+primary('confirm','Confirm '+(pending==='sign'?'signing':pending==='start'?'swap':pending==='train'?'training':'upgrade'));
      if(develop)return clicked('info','Player info')+(full?'':pay('train','Train +'+Math.min(2,(maxLevel-1)*xpPerLevel-record.xp[id])+' XP',trainingFee));
      if(!owned(id))return clicked('starter','View '+players[starter].name)+pay('sign','Sign '+p.name,fees[id-N]);
      const trainLabel=icon('train')+' Develop '+points(id);
      if(!active)return clicked('develop',trainLabel)+primary('start','Replace '+players[starter].name);
      const swap=slots.includes(slot)?clicked('compare',(owned(alt)?'Compare ':'Scout ')+players[alt].name):'';
      return swap+primary('develop',trainLabel);
    };
    const progress=full?100:record.xp[id]%xpPerLevel*100/xpPerLevel;
    const card=pending?confirmation(id,pending):develop?development(id):dossier(id,active?undefined:starter);
    const side=panel.querySelector('.mp-list')?.scrollTop??0;
    panel.innerHTML=`<header class="mp-top"><nav aria-label="Team management">
      ${clicked('squad',icon('team')+' Squad',`aria-pressed="${page==='squad'}"`)}
      ${clicked('market',icon('coin')+' Market',`aria-pressed="${page==='market'}"`)}</nav>
      ${demo?'<span class="mp-demo">Demo</span>':''}<strong>${coin()} ${record.credits} <span>credits</span></strong>
      ${clicked('close','×','aria-label="Close management"')}</header>
      <div class="mp-layout"><aside class="mp-list">${list(page,id)}</aside>
      <article class="mp-card" style="--accent:${accents[id]}">
        <div class="mp-art">${face(id)}<div><span>${status} · ${p.role}</span>
          <h2 id="mp-name">${p.name} <i>#${p.no}</i></h2></div>
          <div class="mp-level">Lv ${level(id)} <small>${xp(id)}</small><div class="mp-track"><i style="width:${progress}%"></i></div></div>
        </div>
        ${card}
        <footer class="mp-foot"><span role="status">${!saved?'Storage unavailable · Session only':notice||(!pending&&!develop&&owned(id)&&unspent(id)?unspent(id)+' upgrade'+(unspent(id)===1?'':'s')+' ready':'')}</span>${buttons()}</footer>
      </article></div>`;
    const aside=panel.querySelector<HTMLElement>('.mp-list')!;
    aside.scrollTop=side;
    const target=focus&&panel.querySelector<HTMLButtonElement>('[data-do="'+focus+'"]:not(:disabled)');
    const selected=aside.querySelector<HTMLButtonElement>('[aria-pressed=true]')!;
    const next=target||selected;
    next.focus({preventScroll:true});
    const a=aside.getBoundingClientRect(),r=selected.getBoundingClientRect();
    if(r.top<a.top||r.bottom>a.bottom||r.left<a.left||r.right>a.right)selected.scrollIntoView({block:'nearest',inline:'nearest'});
  }
  function apply(action:Action){
    const slot=slotOf(id),p=players[id];
    if(action==='sign'){
      sign(id);page='squad';notice=p.name+' signed';
    }else if(action==='start'){
      select(slot,id);page='squad';notice=p.name+' starts';
    }else if(action==='train'){
      const was=level(id);
      if(!train(id))return;
      notice=level(id)>was?(was===1?lessons[slot][0]+' unlocked!':'Level '+level(id)+'!'):'Training complete';
    }else{
      if(!invest(id,action==='attack'?0:1))return;
      notice=(action==='attack'?'Scoring':label(slot))+' improved';
      develop=false;
    }
    refresh();sfx.levelUp();
  }
  panel.onclick=e=>{
    const button=(e.target as Element).closest<HTMLButtonElement>('[data-do]');
    const key=button?.dataset.do;
    if(!key||button?.disabled)return;
    if(key==='close'){panel.close();return;}
    notice='';
    if(key==='confirm'&&pending){
      apply(pending);pending=undefined;draw();return;
    }
    sfx.tap();
    pending=undefined;
    if(key==='cancel'){draw();return;}
    if(key==='sign'||key==='start'||key==='train'||key==='attack'||key==='specialty'){
      pending=key;draw('cancel');return;
    }
    develop=key==='develop';
    if(key==='market'){page='market';id=agentIds.find(n=>!owned(n))??N;}
    if(key==='squad'){page='squad';id=record.team[slotOf(id)];}
    if(key==='starter'){page='squad';id=record.team[slotOf(id)];}
    if(key==='compare'){
      const slot=slotOf(id);
      id=slot===id?N+slots.indexOf(slot):slot;page=owned(id)?'squad':'market';
    }
    if(key.startsWith('player-')){id=Number(key.slice(7));page=owned(id)?'squad':'market';}
    draw(develop?'info':undefined);
  };
  panel.oncancel=e=>{
    if(pending||develop){
      e.preventDefault();
      if(pending)pending=undefined;else develop=false;
      notice='';draw();
    }
  };
  panel.showModal();
  draw();
}

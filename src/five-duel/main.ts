import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/barlow-condensed/900-italic.css';
import '@fontsource/barlow-condensed/900.css';
import '@fontsource/jersey-10/400.css';
import './style.css';
import {initIcons} from '../pixel/pxicons';
import {loadAtlas} from '../pixel/sprites';
import {sfx,unlockAudio} from '../audio';
import {Game} from './game';
import {highlights} from './highlights';
import {attackGuide,type Guide} from './guides';
import {face,accents,loadArtwork,loadPanels} from './closeup';
import {feedback,onCourtRead} from './feedback';
import {defenseMap,threatName} from './defense';
import {positionFlags} from './flags';
import {hoop,project,screen,spread} from './geometry';
import {arena} from './transition';
import './duel.css';
import './mobile.css';
import {shell,controls,get,review,log,compact} from './ui';
import {roster,surge,DUKE,FINN,KAI,N,names} from './team';
import {pt,GLASS,setup,type State,type Point} from './plays';
import {board,commit,resolve,seconds,liveBall,type Change,type Break,type History,type Play,type Defense} from './match';
function call(id:number,text:string){
  get('call').innerHTML=`<div class="identity">${face(id)}<strong>${roster[id].name} <em>#${roster[id].no}</em></strong></div><span>${text}</span>`;
}
type Pick<T>={value:T;at:Point;who:number;label:string;hint:string;detail:string;special?:boolean;glass?:boolean;guide?:Guide};
function pick<T>(game:Game,items:Pick<T>[],who:number,cue:string,players:Point[],ring?:Point,map?:ReturnType<typeof defenseMap>):Promise<T>{
  function overview(){
    if(map){
      game.defenseView({routes:map.routes});
      get('call').innerHTML='<div class="read-key"><b>Surge options</b><span>Possible routes</span></div><span>'+cue+'</span>';
    }else{
      call(who,cue);
      game.preview();
    }
  }
  overview();
  const el=get('choices'),hand=get('hand'),{view}=game;
  return new Promise(resolve=>{
    const btns:HTMLButtonElement[]=[],cards:HTMLButtonElement[]=[];
    const previews=items.map(o=>game.plan(o.guide));
    const lanes=map?.lanes??previews.flatMap(p=>!p?[]:p.spark?[...p.points,p.spark]:p.points);
    const layout=()=>{
      // On a phone the cards carry the names, so the pins stay out of the way.
      btns.forEach(b=>{b.tabIndex=compact.matches?-1:0;b.ariaHidden=String(compact.matches);});
      positionFlags(btns,items,players,ring,lanes,map?.covers.map(c=>c.to),{left:view.goal,right:view.goal+view.span});
    };
    const resize=new ResizeObserver(layout);
    for(const [index,o] of items.entries()){
      const b=document.createElement('button'),card=document.createElement('button');
      b.className='pick'+(o.special?' ready':'')+(o.glass?' glass':'');
      const receiver=o.guide?.kind==='pass'?o.guide.to:undefined;
      const isPass=receiver!==undefined;
      if(map){
        b.classList.add('guard');
      }else if(isPass){
        b.classList.add('passing');
        b.style.setProperty('--receiver',accents[receiver]);
      }else if(o.label==='Drive')b.classList.add('drive');
      const text='<span><b>'+o.label+'</b><small>'+o.hint+'</small></span>';
      b.innerHTML=(map?face(o.who):isPass?face(receiver):'')+text+'<i class="pin">'+(isPass?roster[receiver].name:o.label)+'</i>';
      card.className=b.className.replace('pick','card');
      card.style.cssText=b.style.cssText;
      card.innerHTML=face(o.who)+text;
      const explain=()=>{
        call(o.who,o.detail);
        if(map)game.defenseView({routes:map.routes,selected:map.covers[index]});
        else game.preview(previews[index]);
      };
      const hold=(on:boolean)=>[b,card].forEach(v=>v.classList.toggle('held',on));
      const restore=()=>{hold(false);if(b.isConnected)overview();};
      const choose=()=>{
        // iOS suspends the audio when the game goes to the background.
        unlockAudio();sfx.tap();resize.disconnect();view.onResize=undefined;el.replaceChildren();
        // The cards stay in place during the play, with the choice lit.
        hold(false);card.classList.add('chosen');cards.forEach(v=>{v.disabled=true;});
        if(map)game.defenseView();else game.preview();
        resolve(o.value);
      };
      for(const v of [b,card]){
        v.setAttribute('aria-label',[o.label,roster[o.who].name,o.hint].join(' · '));
        v.setAttribute('aria-description',o.detail);
        v.onpointermove=e=>{if(e.pointerType==='mouse'&&!v.classList.contains('inspect')){
          v.classList.add('inspect');explain();
        }};
        // A touch starts the preview. Lifting on the same flag still
        // commits in one tap, dragging away cancels it.
        v.onpointerdown=e=>{if(e.pointerType!=='mouse'){
          if(v.hasPointerCapture(e.pointerId))v.releasePointerCapture(e.pointerId);
          hold(true);explain();
        }};
        v.onpointercancel=restore;
        v.onpointerleave=()=>{v.classList.remove('inspect');restore();};
        v.onfocus=()=>{if(v.matches(':focus-visible'))explain();};
        v.onblur=restore;
        v.onclick=choose;
      }
      btns.push(b);el.append(b);cards.push(card);
    }
    hand.replaceChildren(...cards);
    // Keep the ball, the options and their routes in the frame.
    const handler=game.handler();
    view.fit([...items.map(o=>o.at),...(handler?[handler]:[])],ring?[...lanes,ring]:lanes);
    view.onResize=layout;
    layout();resize.observe(el);
  });
}
function anchors(s:State,away:boolean){
  return {ring:screen(hoop(away),away),players:spread(s.p).map(p=>screen(project(p,away),away))};
}

const pct=(x:number)=>Math.round(x*100)+'%';
const playName=(p:Play)=>p.action.label==='Pass'?'Pass to '+p.action.hint.split(' ·')[0]:p.action.label;
const clock=(left:number)=>'0:'+String(left).padStart(2,'0');
const period=(half:number)=>half<3?'H'+half:'OT'+(half-2);

async function match(game:Game,firstAway:boolean){
  const scores=[0,0],history:History[]=[[],[]];
  let away=firstAway,left=30,half=1;
  log.length=0;
  get('hand').replaceChildren();
  get('review').innerHTML=compact.matches?'<b>Tip</b> Hold a card to preview the play.':'<b>Blind pick</b> Surge locks in before you choose.';
  function time(){
    get('time').textContent=clock(left);
    get('period').textContent=period(half)+' / ';
    get('surface').style.setProperty('--seconds','"'+String(left).padStart(2,'0')+'"');
    get('time').classList.toggle('urgent',left<=6);
  }
  function hud(phase=away?'Defense':'Offense'){
    time();
    get('phase').textContent=phase;
    get('match').classList.toggle('away',away);
    get('us').textContent=String(scores[0]);get('them').textContent=String(scores[1]);
  }
  async function timed<T>(cost:number,play:()=>Promise<T>,final=false){
    const from=left,used=Math.min(cost,from-(final?0:1));
    let elapsed=0;
    game.onFrame=dt=>{
      elapsed+=dt;
      // Keep the last second until the shot is in the air or resolved.
      const now=Math.max(1,from-Math.min(used,Math.floor(elapsed*2.35)));
      if(now!==left){left=now;time();}
    };
    try{return await play();}
    finally{game.onFrame=undefined;left=from-used;time();}
  }

  async function duel(s:State,mid?:Point[]){
    hud();
    game.decision();
    const att=away?surge:roster,def=away?roster:surge;
    const b=board(s,att,def,left),past=history[Number(away)];
    // Commit once, before mounting any human controls, including previews.
    const cpu=commit(b,past,Math.random(),left<=6&&scores[Number(!away)]-scores[Number(away)]>=3);
    const {players,ring}=mid?{players:mid,ring:undefined}:anchors(s,away);
    const previous=past.filter(x=>x.phase===s.phase).at(-1);
    const pair=(p:Play,g:Defense)=>`${att[p.man].name} · ${names[p.stat]} ${att[p.man].ratings[p.stat]} vs ${def[g.man].name} · ${names[g.stat]} ${def[g.man].ratings[g.stat]}`;
    const counter=(p:Play)=>b.guards.find(v=>v.lane===p.lane)!;
    let p:Play,g:Defense;
    if(!away){
      const last=b.guards.find(o=>o.lane===previous?.defense);
      const cue=left<=2?'Beat the buzzer! Choose the last shot.':left===3?'Three seconds left. Shoot or set up one last play.':s.edge===-2&&s.phase==='drive'?'No room for a lob. Float it or kick out.':
        last?'Last time here, Surge chose '+last.label+'.':mid?'Push the pace or let everyone catch up.':
        s.edge>0?'You have space. Attack before they recover.':s.edge<0?'Under pressure. Shoot or move the ball.':'Choose your play. Surge has locked in its defense.';
      const items=b.plays.map((v):Pick<Play>=>{
        const a=v.action,glass=a.target===GLASS;
        const guide:Guide|undefined=!mid?attackGuide(s,a):v.lane==='wing'?{kind:'pass',to:FINN}:
          v.lane==='drive'?{kind:'floor',points:[players[KAI],pt(players[KAI].x+80,players[KAI].y)]}:undefined;
        const duration=left<=3&&!('next' in a)?'Last shot':Math.min(left,seconds(a))+'s';
        const detail=pair(v,counter(v))+' · '+(mid?a.hint:duration)+
          (v.lane==='drive'?' · Ankle breaker vs Contain':v.lane==='lob'?' · Posterizer vs Stop lob':'');
        return {value:v,who:v.target,label:a.label,hint:a.hint,at:glass?ring!:players[v.target],
          glass,special:a.kind==='lob'||a.kind==='look'||a.kind==='dunk',guide,detail};
      });
      p=await pick(game,items,s.h,cue,players,ring);
      g=cpu.defense;
    }else{
      const last=b.plays.find(o=>o.lane===previous?.attack);
      const cue=att[s.h].name+' has the ball. '+(last?'Last time here, '+playName(last)+'.':'Choose what to take away.');
      const map=defenseMap(b,players);
      const items=b.guards.map((v):Pick<Defense>=>{
        const threat=b.plays.find(t=>t.lane===v.lane);
        const chase=v.lane==='rim'&&def[v.man].ratings.block>=85;
        const detail=threat?(chase?'Chase-down':playName(threat))+' · '+names[v.stat]+' '+def[v.man].ratings[v.stat]+
          ' vs '+att[threat.man].name+' · '+names[threat.stat]+' '+att[threat.man].ratings[threat.stat]:
          'Give up shot pressure for a better chance at the rebound.';
        return {value:v,who:v.man,label:v.label,hint:threatName(b,v),detail,at:players[N+v.man],special:chase};
      });
      g=await pick(game,items,b.guards[0].man,cue,players,ring,map);
      p=cpu.attack;
    }
    const r=resolve(b,p,g,Math.random(),Math.random());
    past.push({phase:s.phase,attack:p.lane,defense:g.lane});
    const stamp=period(half)+' · '+clock(left);
    const label=playName(p);
    const info=feedback(b,p,g,r,away);
    game.callout.start(onCourtRead(b,p,g,r,away));
    const choices=`<span class="calls"><b>You</b> ${away?g.label:label} <strong>Surge</strong> ${away?label:g.label}</span>`;
    const tag=`<span class="verdict ${r.matched?'matched':g.lane==='box'?'board':'open'}">${info.read}</span>`;
    const strip=get('review');
    strip.innerHTML=tag+choices;
    call(away?g.man:p.man,att[p.man].name+' · '+label+' vs '+def[g.man].name+' · '+g.label);
    // Reveal a shot when the ball arrives, without waiting for the rebound.
    let shown=false;
    function reveal(){
      if(shown)return;
      shown=true;
      const chance=r.shot?'<span class="odds"> · '+info.chance+' to score</span>':'';
      strip.innerHTML=tag+`<span class="finish ${info.won!==away?'positive':'negative'}">${info.summary}${chance}</span>`+choices;
    }
    function done(extra=''){
      reveal();
      const boardNote=extra?'Offensive rebound '+pct(r.boardChance)+' · '+extra:'';
      log.push(`<article><h3>${stamp} · ${away?'Surge':'You'} attack</h3>
        <p><b>${info.read}</b> · ${info.summary}</p>
        <p>${att[p.man].name} · ${label} vs ${def[g.man].name} · ${g.label}</p>
        <p>${info.compare()}</p>
        <p class="note">${pair(p,counter(p))}. ${s.edge>0?'Space from the last play.':s.edge<0?'Under pressure.':''}
        ${r.ability?'★ '+r.ability:''}</p>${extra?'<p class="note">'+boardNote+'</p>':''}</article>`);
    }
    return {p,g,r,done,reveal};
  }
  game.prepare(0);
  hud('Tip-off');call(DUKE,'White attacks right. Watch for the tip!');
  await game.jumpBall(away,()=>{hud();call(KAI,away?'Surge win the tip.':'Duke tips it to Kai!');});
  for(;;){
    let change:Change|undefined;
    while(left>0){
      let s:State;
      if(change){
        const trip:Change=change,live=liveBall(trip.cause),hurry=left<=5;
        let next:State|undefined,finishRead:(()=>void)|undefined;
        const choose=async(players:Point[])=>{
          const turn=await duel(setup('break',1,'help'),players);
          next=turn.r.next!;finishRead=turn.done;
          const way:Break=next.phase==='wing'?'outlet':next.phase==='rush'?'push':'set';
          return {way,result:turn.r};
        };
        hud(live?'Break':'Inbound');
        call(KAI,away?'Surge bring it up. Get back on defense.':'Our ball. Attack to the right.');
        s=await timed(live?3:4,()=>game.cross(away,trip,hurry?'push':'set',live,
          (way,wing)=>setup(next?.phase??(way==='push'?'rush':'check'),wing,next?.scheme??'help',next?.edge),
          live&&!hurry?choose:undefined));
        finishRead?.();
      }else{
        hud();call(KAI,away?'Surge start with the ball.':'We start with the ball.');
        s=setup('check',half,'help');
        await timed(3,()=>game.takeCourt(s,away,half>1));
      }
      while(left>0){
        const {p,g,r,done,reveal}=await duel(s);
        const cost=seconds(p.action);
        if(r.steal!==undefined){
          await timed(cost,()=>game.intercept(s,p.action.kind!=='drive',r.steal!,reveal));
          change={cause:'steal',owner:r.steal};done();break;
        }
        if(r.next){
          await timed(cost,()=>game.move(s,r.move!,r.next!,g,r));
          s=r.next;done();continue;
        }
        const lastShot=left<=Math.max(3,cost);
        const expire=()=>{game.onFrame=undefined;left=0;time();};
        const shot=await timed(lastShot?left:cost,()=>game.finish(s,r.shot!,result=>{
          if(lastShot&&left)expire();
          scores[Number(away)]+=result.points;hud();reveal();
        },{response:r.response!,lastShot,ability:r.ability,onBuzzer:expire}),true);
        if(shot.points||!left){change={cause:'basket',owner:DUKE};done();break;}
        const again=r.offensiveBoard?setup('rebound',s.ball,'pack'):undefined;
        await timed(1,()=>game.rebound(s,DUKE,again));
        done(again?'Offense keeps it':'Defense takes it');
        if(again){s=again;continue;}
        change={cause:shot.blocked?'block':'board',owner:DUKE};break;
      }
      away=!away;
    }
    if(half>=2&&scores[0]!==scores[1]){
      await game.horn('Full time',scores[0]>scores[1]);return scores;
    }
    await game.horn(half===1?'Half time':'Overtime');
    half++;left=half===2?30:12;away=half%2===0?!firstAway:firstAway;
  }
}

async function run(){
  await Promise.all([loadArtwork(),loadAtlas(),initIcons(),document.fonts.load('italic 900 18px "Barlow Condensed"'),document.fonts.load('20px "Jersey 10"')]);
  get('app').innerHTML=shell();
  arena(get('stands') as HTMLCanvasElement);
  controls();
  const game=new Game(get('app')),report=get('report');
  const panels=loadPanels();
  let menu=true,firstAway=false;
  for(;;){
    if(menu){
      get('menu').hidden=false;
      const demo=await new Promise<boolean>(resolve=>{
        const events=new AbortController();
        const choose=(preview:boolean)=>{events.abort();resolve(preview);};
        get('go').addEventListener('click',()=>choose(false),{signal:events.signal});
        get('highlights').addEventListener('click',()=>choose(true),{signal:events.signal});
      });
      await panels;
      get('menu').hidden=true;
      if(demo){
        unlockAudio();
        get('match').hidden=false;
        await highlights(game,call);
        get('match').hidden=true;
        continue;
      }
    }
    get('match').hidden=false;
    const [us,them]=await match(game,firstAway);
    firstAway=!firstAway;
    get('match').hidden=true;
    report.innerHTML=`<h2>${us>them?'Victory':'Defeat'}</h2><p class="result">You ${us} – ${them} Surge</p>
      <button class="go" id="again">Rematch</button><div class="options"><button id="reviewAll">Play history</button><button id="back">Main menu</button></div>`;
    report.hidden=false;
    get('reviewAll').onclick=review;
    menu=await new Promise<boolean>(resolve=>{
      get('again').onclick=()=>resolve(false);
      get('back').onclick=()=>resolve(true);
    });
    report.hidden=true;
  }
}
run().catch(e=>{console.error(e);get('app').textContent='Could not load Duel. Refresh to retry.';});

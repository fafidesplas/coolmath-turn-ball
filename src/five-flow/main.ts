import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/barlow-condensed/900-italic.css';
import '@fontsource/barlow-condensed/900.css';
import '@fontsource/jersey-10/400.css';
import './style.css';
import {initIcons} from '../pixel/pxicons';
import {loadAtlas} from '../pixel/sprites';
import {sfx} from '../audio';
import {Game} from './game';
import {attackGuide,type Guide} from './guides';
import {face,accents,loadArtwork} from './closeup';
import {positionFlags} from './flags';
import {hoop,project,screen,spread} from './geometry';
import {arena} from './transition';
import {controls,shell,welcome,hud,time,report,get} from './ui';
import {KAI,FINN,JAX,DUKE,RUDY,roster,rivals,N,settle,completeIntro,record} from './team';
import {actions,actor,GLASS,pt,mix,react,seconds,setup,signature,type Action,type Point,type Shot,type State} from './plays';
import {extraBoard,advance,breakState,contest,counters,credit,defend,final,liveBall,recovery,scheme,threat,tipoff,
  type Break,type Change,type Response,type Threat} from './match';
function call(id:number,text:string){
  get('call').innerHTML=`<div class="identity">${face(record.team[id])}<strong>${roster[id].name} <em>#${roster[id].no}</em></strong></div><span>${text}</span>`;
}
type Pick<T>={value:T;at:Point;who:number;label:string;hint:string;detail:string;special?:boolean;glass?:boolean;guide?:Guide};
function pick<T>(game:Game,items:Pick<T>[],who:number,cue:string,players:Point[],ring?:Point,coach=false):Promise<T>{
  call(who,cue);
  const el=get('choices');
  return new Promise(resolve=>{
    const btns:HTMLButtonElement[]=[];
    const previews=items.map(o=>game.plan(o.guide));
    const lanes=previews.flatMap(p=>!p?[]:p.spark?[...p.points,p.spark]:p.points);
    const layout=()=>positionFlags(btns,items,players,ring,lanes);
    const resize=new ResizeObserver(layout);
    for(const [index,o] of items.entries()){
      const b=document.createElement('button');
      b.className='pick'+(coach?' coach':'')+(o.special?' ready':'')+(o.glass?' glass':'');
      // A receiver is a slot in the active five, even after a signing.
      const receiver=o.guide?.kind==='pass'?record.team[o.guide.to]:undefined;
      const isPass=receiver!==undefined;
      if(isPass){
        b.classList.add('passing');
        b.style.setProperty('--receiver',accents[receiver]);
      }else if(o.label==='Drive')b.classList.add('drive');
      b.innerHTML=(isPass?face(receiver):'')+'<span><b>'+o.label+'</b><small>'+o.hint+'</small></span>';
      b.setAttribute('aria-label',[o.label,roster[o.who].name,o.hint].join(' · '));
      b.setAttribute('aria-description',o.detail);
      const explain=()=>{call(o.who,o.detail);game.preview(previews[index]);};
      const restore=()=>{if(b.isConnected){call(who,cue);game.preview(coach&&items.length===1?previews[0]:undefined);}};
      b.onpointermove=e=>{if(e.pointerType==='mouse'&&!b.classList.contains('inspect')){
        b.classList.add('inspect');explain();
      }};
      // A touch starts the preview. Lifting on the same flag still
      // commits in one tap, dragging away cancels it.
      b.onpointerdown=e=>{if(e.pointerType!=='mouse'){
        if(b.hasPointerCapture(e.pointerId))b.releasePointerCapture(e.pointerId);
        explain();
      }};
      b.onpointercancel=restore;
      b.onpointerleave=()=>{b.classList.remove('inspect');restore();};
      b.onfocus=()=>{if(b.matches(':focus-visible'))explain();};
      b.onblur=restore;
      b.onclick=()=>{sfx.tap();resize.disconnect();el.replaceChildren();game.preview();resolve(o.value);};
      btns.push(b);el.append(b);
    }
    layout();resize.observe(el);
    if(coach&&items.length===1)game.preview(previews[0]);
  });
}
function anchors(s:State,away:boolean){
  return {ring:screen(hoop(away),away),players:spread(s.p).map(p=>screen(project(p,away),away))};
}
function offense(game:Game,s:State,left:number,coach?:{kind:Action['kind'];cue:string}){
  const {ring,players}=anchors(s,false);
  const items=actions(s,left).filter(a=>!coach||a.kind===coach.kind).map((a):Pick<Action>=>{
    const glass=a.target===GLASS,guide=attackGuide(s,a);
    const who=guide.kind==='pass'?guide.to:actor(s,a);
    const label=a.label;
    const at=glass?ring:players[who];
    return {value:a,who,label,hint:a.hint,at,detail:a.detail+(left<=10?' · '+(left<=3&&!('next' in a)?'Last shot':seconds(a)+'s'):''),
      glass,special:signature(a),guide};
  });
  return pick(game,items,s.h,coach?.cue??(left<=2?'Beat the buzzer!':s.read),players,ring,!!coach);
}
function defense(game:Game,s:State,t:Threat,coach=false){
  const {ring,players}=anchors(s,true);
  return pick(game,counters(s,t).filter(o=>!coach||o.choice==='jump').map(o=>{
    const start=players[o.target],ball=players[s.h];
    const end=o.choice==='jump'?mix(players[t.receiver],ball,.29):
      o.choice==='help'?mix(start,ball,.57):o.choice==='rotate'?mix(start,ball,.71):
      o.choice==='box'?mix(start,ring,.18):mix(start,ball,.35);
    const guide:Guide={kind:'floor',points:[start,end]};
    return {value:o.choice,who:o.target-N,label:o.label,hint:o.hint,at:players[o.target],detail:o.detail,guide,
      special:s.phase==='roll'&&o.choice==='rotate'};
  }),coach?FINN:s.h,coach?'You’re in white. Tap Jump pass to cut off the pass to the wing.':t.hint,players,ring,coach);
}
function runBreak(game:Game,players:Point[],cause:Change['cause'],left:number,coach=false){
  const cue=cause==='steal'?'Steal!':cause==='block'?'Block recovered!':'Defensive rebound.';
  const options:Pick<Break>[]=[
    {value:'push',who:KAI,label:'Push',hint:'3 on 2',at:players[KAI],detail:'Run with Kai, '+roster[FINN].name+' and Duke against two defenders.',guide:{kind:'floor',points:[players[KAI],pt(players[KAI].x+71,players[KAI].y)]}},
    {value:'outlet',who:FINN,label:'Long pass',hint:'Quick 3',at:players[FINN],detail:'Hit '+roster[FINN].name+' on the wing before the defense sets.',guide:{kind:'pass',to:FINN}},
    {value:'set',who:JAX,label:'Set up',hint:left<=6?'Deep shot':'5 on 5',at:players[JAX],detail:'Wait for the playmaker to arrive.'},
  ];
  return pick(game,coach?options.slice(0,2):options,KAI,
    coach?'Attack right. Push for a dunk or pass ahead for a three.':cue+' Run the break or wait for all five?',players,undefined,coach);
}
// The last 10 seconds use the same cues, controls and playbook as a real
// match. Lock the final roll only here, after the player creates an open shot.
async function prologue(game:Game){
  const score=tipoff(1),first=!record.intro;
  score.half=2;score.left=10;score.points=[17,18];
  const opening=setup('check',1,'help'),read=threat(opening,0,1,false,false);
  game.prepare(0);
  hud(score,'Defense');call(FINN,'Down one. The clock stops while you choose. Look for the pass.');
  await game.takeCourt(opening,true,true);
  await game.telegraph(opening,read);
  const counter=await defense(game,opening,read,true);
  const guard=defend(opening,read,counter).defender-N;
  call(guard,'Steal! The gold ring follows the ball.');
  await game.intercept(opening,true,guard);
  score.side=0;score.left=8;hud(score,'Fast break');
  let s=await game.cross(false,{cause:'steal',owner:guard},'push',true,
    (way,wing)=>breakState(wing,'help',way),q=>runBreak(game,q,'steal',5,true));
  score.left=5;hud(score,'Offense');
  if(s.phase==='rush'){
    const drive=await offense(game,s,5,{kind:'drive',cue:'Green shows your run. Drive to draw Duke’s defender.'});
    if(!('next' in drive))throw Error('Missing drive');
    const end=react(s,drive);
    call(KAI,'Their center leaves Duke to stop you.');
    await game.move(s,drive,end);s=end;score.left=2;
  }
  const lob=s.phase==='drive';
  // The shooter runs down the spare seconds before the catch-and-shoot.
  if(!lob)score.left=1;
  hud(score,'Last shot');
  const shot=await offense(game,s,score.left,{kind:lob?'lob':'three',cue:lob?
    'Duke is free! Follow the yellow pass and tap Power dunk.':
    'The defense is late. Tap Quick 3 to shoot before the buzzer.'});
  if('next' in shot)throw Error('Missing finisher');
  await game.finish(s,shot,r=>{
    score.left=0;score.points[0]+=r.points;
    hud(score,'You win');call(r.who,'Game winner! You turned a steal into an open shot.');
  },{lastShot:true,assist:KAI,roll:0});
  await game.horn('You win!',true);
  completeIntro();get('match').hidden=true;
  return {points:score.points,first};
}
async function match(game:Game,team:number,practice:boolean,league:boolean){
  const score=tipoff(practice||Math.random()<.5?0:1),history:number[]=[];
  const update=(phase=score.side===1?'Defense':'Offense')=>hud(score,phase,practice);
  async function timed<T>(cost:number,play:()=>Promise<T>,finalAction=false){
    if(practice)return play();
    const from=score.left,used=Math.min(cost,from-(finalAction?0:1));
    let elapsed=0;
    game.onFrame=dt=>{
      elapsed+=dt;
      const left=from-Math.min(used,Math.floor(elapsed*2.35));
      if(left!==score.left){score.left=left;time(score);}
    };
    try{return await play();}
    finally{game.onFrame=undefined;score.left=from-used;time(score);}
  }
  game.prepare(team);
  if(!practice){
    update('Tip-off');call(DUKE,'Duke goes up for the tip. White attacks right.');
    await game.jumpBall(score.side===1,()=>{
      update();call(DUKE,score.side===1?rivals[team].name+' win the tip.':'Duke tips it to Kai!');
    });
  }
  let change:Change|undefined,intercepted=false;
  for(;;){
    const away=score.side===1,n=score.attempts[score.side]++,ball=n+1;
    const shape=away?'help':scheme(team,history);
    let s:State,assist=-1;
    if(change){
      const trip=change,live=liveBall(trip.cause),hurry=score.left<=4;
      const afterCross=score.left-3;
      const decide=live&&!away&&!hurry?(q:Point[])=>runBreak(game,q,trip.cause,afterCross):undefined;
      const way=hurry?'push':away&&live?(rivals[team].book===1?'outlet':'push'):'set';
      update(hurry?'Last shot':live?'Fast break':'Inbound');
      call(trip.owner,away?rivals[team].name+(live?' on the break.':' bring it up.'):live?'We have the ball.':'Our inbound.');
      s=await timed(live?3:4,()=>game.cross(away,trip,way,live,(w,wing)=>breakState(wing,shape,w),decide));
      if(s.h===FINN&&!away)assist=KAI;
    }else{
      s=setup('check',ball,shape);update(practice?'Practice':undefined);
      if(practice||score.half>1)call(KAI,away?rivals[team].name+' ball.':'We start with the ball.');
      await timed(3,()=>game.takeCourt(s,away,score.half>1||practice));
    }
    if(away&&rivals[team].book===1&&s.phase==='check'&&n%4!==1&&score.left>6){
      const swing=actions(s,score.left).find(a=>a.kind==='pass'&&a.target===FINN);
      if(swing&&'next' in swing){
        const end=react(s,swing);
        call(FINN,rivals[team].name+' find their shooter on the wing.');
        await timed(2,()=>game.move(s,swing,end));s=end;
      }
    }
    let second=false,look=false;
    for(;;){
      const phase=score.left<=3?'Last shot':second?'2nd chance':s.phase==='rush'?'3 on 2':practice?'Practice':undefined;
      update(phase);
      let shot:Shot,reply:Response|undefined,chance=.23;
      if(away){
        const trailing=score.half>=2&&score.left<=9&&score.points[0]-score.points[1]===3;
        const t=threat(s,team,n,trailing,score.left<=3,intercepted);
        if(t.intent==='cut')intercepted=false;
        if(s.phase==='roll')update('Rotate');
        await timed(1,()=>game.telegraph(s,t));
        const choice=await defense(game,s,t);
        const plan=defend(s,t,choice),guard=plan.defender-N;
        call(choice==='help'?DUKE:guard,plan.reason);
        if(plan.steal){
          intercepted=true;
          score.lines[guard].stops++;
          change={cause:'steal',owner:guard};
          await timed(2,()=>game.intercept(s,true,guard),true);
          break;
        }
        await game.commit(s,choice);
        const move=plan.play;
        if(move)await timed(seconds(move),()=>game.move(s,move,plan.end));
        s=plan.end;
        if(plan.rotate)continue;
        reply=contest(plan,Math.random());chance=plan.board;shot=plan.shot;
      }else{
        const a=await offense(game,s,score.left);
        call(actor(s,a),a.detail);
        if('next' in a){
          const next=react(s,a);
          look=a.kind==='look';
          assist=next.h!==s.h?s.h:-1;
          await timed(seconds(a),()=>game.move(s,a,next));s=next;
          continue;
        }
        shot=a;
        if(a.target===DUKE)assist=s.h;
        history.push(actor(s,a));
        chance=extraBoard(record.team[RUDY]);
      }
      const lastShot=score.left<=3;
      const result=await timed(lastShot?score.left:seconds(shot),()=>game.finish(s,shot,r=>{
        const player=reply?reply.defender-N:r.who;
        credit(score,r,assist,signature(shot),player);
        if(look&&r.points&&assist===JAX)score.lines[JAX].specials++;
        if(away&&r.blocked&&s.phase==='roll'&&player===RUDY)score.lines[RUDY].specials++;
        update();call(player,r.reason);
      },{response:reply,lastShot:lastShot||practice,assist}),true);
      if(score.left===0||practice)break;
      const next=recovery(result,shot,second,Math.random(),chance);
      if(next==='again'){
        second=true;assist=-1;look=false;
        const board=setup('rebound',s.ball,s.scheme);
        if(!away)score.lines[RUDY].boards++;
        await game.rebound(s,RUDY,board);s=board;
        continue;
      }
      change=next;
      if(next.cause==='block'||next.cause==='board'){
        if(away&&next.cause==='board')score.lines[next.owner].boards++;
        await game.rebound(s,next.owner);
      }
      break;
    }
    if(practice){
      if(score.trip===6)break;
      score.trip++;change=undefined;continue;
    }
    if(score.left===0){
      const done=final(score),title=done?'Full time':score.half===1?'Half time':'Overtime';
      update(title);
      await game.horn(title,done?score.points[0]>score.points[1]:undefined);
      if(done)break;
      await report(score,team,false,false,[]);
      change=undefined;
    }
    advance(score);
  }
  const xp=score.lines.map(l=>1+Math.min(4,Math.ceil(l.points/3)+l.assists+l.stops+l.boards));
  const pay=practice?0:settle(score.points,xp,score.pairs,league);
  await report(score,team,true,practice,xp,pay,league);
}
async function run(){
  await Promise.all([loadArtwork(),loadAtlas(),initIcons(),document.fonts.load('italic 900 18px "Barlow Condensed"'),document.fonts.load('20px "Jersey 10"')]);
  get('app').innerHTML=shell();
  arena(get('stands') as HTMLCanvasElement);
  controls();
  const game=new Game(get('app'));
  let rival=0,showCup=false,ending:Awaited<ReturnType<typeof prologue>>|undefined;
  for(;;){
    const {team,mode}=await welcome(rival,showCup,ending);
    showCup=mode==='league';ending=undefined;
    if(mode==='tutorial')ending=await prologue(game);
    else {
      await match(game,team,mode==='practice',showCup);
      rival=team;
    }
  }
}
run().catch(e=>{console.error(e);get('app').textContent='Could not load Anime Arena. Refresh to retry.';});

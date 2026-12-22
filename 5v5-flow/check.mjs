import assert from 'node:assert/strict';
import {actions,setup,seconds,react,actor,dist,GLASS,rim} from '../src/five-flow/plays.ts';
import {advance,tipoff,scheme,final,contest,threat,defend,counters,credit,clock,recovery,breakState} from '../src/five-flow/match.ts';
import {KAI,FINN,JAX,DUKE,RUDY,N,roster,settle,select,sign,train,completeIntro,rivals,record,enter,decode,link,level,learned} from '../src/five-flow/team.ts';
import {createCup,nextGame,champion,playRound,validCup,wonConference,opponent,club} from '../src/five-flow/league.ts';
import {resolve,accuracy,takeoff} from '../src/five-flow/reads.ts';
import {readFileSync} from 'node:fs';
import {dunkPose} from '../src/five-flow/finish.ts';
import {attackGuide,planGuide} from '../src/five-flow/guides.ts';
import {brushPoints} from '../src/five-flow/ink.ts';
import {movement,arc} from '../src/five-flow/motion.ts';
import {project,screen,spread,reverse,camera,hoop,lanes,outletSide,outlets,W,H} from '../src/five-flow/geometry.ts';
import {arrange} from '../src/five-flow/flags.ts';

// The hand of the first frame after release must meet the iron on either hoop.
const atlas=JSON.parse(readFileSync(new URL('../src/pixel/art/atlas.json',import.meta.url),'utf8'));
const clips=new Set();
for(const away of [false,true])for(const [phase,kind] of [['drive','lob'],['screen','lob'],['cut','dunk']]){
  const {tag,flip,contact,lift,reach,height,hang}=dunkPose(phase,kind,away);
  clips.add(tag);
  const [begin,end]=atlas.tags[tag];
  assert.ok(atlas.p['ball:'+(begin+2)]&&!atlas.p['ball:'+(begin+3)]&&end>=begin+3+hang);
  assert.equal(flip,away);
  const anchor=project(contact,away,lift);
  const iron=hoop(away);
  const hand={x:anchor.x+(flip?-reach:reach),y:anchor.y-height};
  assert.ok(Math.abs(hand.y-iron.y)<.001);
  assert.ok(Math.abs((iron.x-hand.x)*(away?-1:1)-5)<.001);
}
assert.equal(clips.size,3);
for(const [kind,max] of [['pass',32],['lob',42],['shot',54]]){
  for(const x of [3,211,424]){
    const at=arc({x,y:145},{x:211,y:100},32);
    assert.deepEqual(brushPoints({at,kind,t:0}),[]);
    for(let i=1;i<=35;i++){
      const t=i/35,tail=brushPoints({at,kind,t});
      assert.ok(tail.length);
      tail.forEach((v,j)=>{
        assert.ok(v.distance<max+.001&&v.distance>(j?tail[j-1].distance:0));
        assert.ok(v.nx*tail[0].nx+v.ny*tail[0].ny>0);
        assert.ok(dist(at(t),v)<=v.distance+.001);
      });
    }
  }
}

const screens=new Set(),problems=new Set(),moves=new Set();
let layouts=0,stops=0,transitions=0,defenses=0;
function flags(p,items,ring,key,state){
  const id=JSON.stringify([p,items.map(a=>[a.label,a.target])]);
  if(screens.has(id))return;
  screens.add(id);
  const lanes=[];
  if(state){
    const from={x:p[state.h].x,y:p[state.h].y-16};
    for(const a of items){
      const path=planGuide(attackGuide(state,a),from,p,ring,{x:from.x,y:from.y-28});
      assert.ok(path.points.every(q=>Number.isFinite(q.x)&&Number.isFinite(q.y)));
      if(path.kind==='shot'){
        assert.ok(dist(path.points[0],from)<.001&&dist(path.points.at(-1),ring)<.001);
      }
      lanes.push(...path.points);
      if(path.spark)lanes.push(path.spark);
    }
  }
  for(const mobile of [false,true]){
    const rects=arrange(items.map(a=>{
      const star=!!a.signature||a.kind==='look'||a.label==='Chase-down';
      const guide=state?attackGuide(state,a):undefined;
      const target=guide?.kind==='pass'?guide.to:a.target;
      const portrait=guide?.kind==='pass'||a.label==='Long pass'?32:0;
      const text=Math.max(a.label.length+(star?1.6:0),a.hint.length*.8);
      return {at:target===GLASS?ring:p[target],glass:a.target===GLASS,
        w:Math.round((Math.max(50,text*5.2+10)+portrait)*(mobile?1.17:1)),h:mobile?30:25};
    }),p,ring,lanes);
    rects.forEach((f,i)=>{
      const {x,y,w,h}=f;
      if(x<w/2||x>W-w/2||y<h/2||y>H-h/2)problems.add(key+' outside '+items[i].label);
      for(const b of rects.slice(0,i))if(Math.abs(b.x-x)<(b.w+w)*.5&&Math.abs(b.y-y)<(b.h+h)*.5)problems.add(key+' flags '+items[i].label);
      for(const q of p)if(Math.abs(q.x-x)<w/2+9&&Math.abs(q.y-15-y)<h/2+14)
        problems.add(key+' covers '+items[i].label+' '+(mobile?'mobile':'wide'));
    });
    layouts++;
  }
}
function checkPose(s,away=false){
  const ps=spread(s.p);
  assert.equal(ps.length,N*2);
  for(const p of ps){
    assert.ok(dist(project(p,away),project(reverse(p),!away))<.001);
    const {x,y}=screen(project(p,away),away);
    assert.ok(x>12&&x<W-12&&y>40&&y<H-10);
  }
  return ps.map(p=>screen(project(p,away),away));
}
function checkMove(s,a,to){
  const m=movement(s,a,to);
  assert.equal(m.routes.length,N*2);
  m.routes.forEach((track,i)=>{
    assert.ok(dist(track(0),s.p[i])<.001&&dist(track(1),to.p[i])<.001);
    assert.ok(Number.isFinite(track(.52).x));
  });
  if(s.h!==to.h)assert.ok(m.release>0&&m.catchAt<1&&m.catchAt>m.release);
  transitions++;
}
const visited=new Set();
function visit(s,left,depth=0){
  assert.ok(depth<=6);
  const key=[s.phase,s.ball,s.scheme,left].join('-');
  if(visited.has(key))return;
  visited.add(key);stops++;
  const opts=actions(s,left);
  assert.ok(opts.length>=1&&opts.length<=3,key);
  assert.equal(new Set(opts.map(o=>o.target)).size,opts.length,key);
  flags(checkPose(s),opts,screen(hoop(false),false),s.phase+s.ball,s);
  for(const a of opts){
    const guide=attackGuide(s,a);
    if('next' in a){
      const next=react(s,a);
      if(next.h!==s.h)assert.deepEqual(guide,{kind:'pass',to:next.h});
      else {
        assert.equal(guide.kind,'floor');
        const mover=a.kind==='screen'?DUKE:s.h;
        assert.ok(dist(guide.points[0],screen(project(s.p[mover],false),false))<.01);
        if(a.kind==='drive')assert.ok(dist(guide.points.at(-1),screen(project(next.p[s.h],false),false))<.01);
        if(a.hint==='Free Duke')assert.equal(guide.free,DUKE);
      }
      assert.ok(seconds(a)<left);
      if(a.kind==='look')assert.equal(next.h,RUDY);
      if(a.hint==='Free Duke')assert.ok(actions(next,left-seconds(a)).some(x=>x.signature==='power'));
      checkMove(s,a,next);
      if(a.kind==='look')moves.add(a.kind);
      visit(next,left-seconds(a),depth+1);
    }else{
      if(a.kind==='lob')assert.deepEqual(guide,{kind:'pass',to:DUKE,lob:true});
      else assert.equal(guide.kind,'shot');
      const rate=accuracy(s,a,-1);
      assert.ok(rate<=1&&rate>0);
      if(a.signature)moves.add(a.signature);
      if(a.points===3)assert.ok(dist(s.p[s.h],rim)>6.3);
      const made=resolve(s,a,0);
      assert.equal(made.who,actor(s,a));
      assert.equal(made.points,a.points);
      assert.equal(recovery(made,a,false,0,.4).cause,'basket');
      const miss={...made,points:0};
      assert.notEqual(recovery(miss,a,true,0,.4),'again');
      if(a.kind!=='lob')assert.equal(recovery(miss,a,false,.01,.4),'again');
    }
  }
}
function guard(s,team,n,depth=0){
  assert.ok(depth<=1);
  const t=threat(s,team,n,false,false);
  const opts=counters(s,t);
  if(s.phase==='check'||s.phase==='rush'){
    const urgent=threat(s,team,n,false,true);
    for(const o of counters(s,urgent))assert.equal(defend(s,urgent,o.choice).shot.points,3);
  }
  assert.ok(opts.length>=2&&opts.length<=3);
  flags(checkPose(s,true),opts,screen(hoop(true),true),'def '+s.phase+s.ball);
  for(const o of opts){
    const plan=defend(s,t,o.choice);
    assert.deepEqual(plan,defend(s,t,o.choice));
    assert.ok(plan.block+plan.make<=1);
    if(plan.play)checkMove(s,plan.play,plan.end);
    if(plan.rotate){
      assert.equal(plan.end.h,DUKE);
      guard(plan.end,team,n,depth+1);
    }
    if(o.choice==='rotate')assert.equal(plan.defender,RUDY+N);
    if(o.choice==='box')assert.equal(plan.board,0);
    if(o.choice==='jump')assert.equal(!!plan.steal,t.intent==='pass');
    for(const luck of [.01,.37,.73,.96]){
      const {result}=contest(plan,luck);
      assert.ok(!(result.blocked&&result.points));
    }
    defenses++;
  }
}
for(const ball of [1,2])for(const shape of ['pack','help','chase']){
  const mid=lanes(true,ball===1).map(p=>{const q=project(p,false);q.x-=camera(.5,false);return q;});
  flags(mid,[{label:'Push',target:0,hint:'3 on 2'},{label:'Long pass',target:1,hint:'Quick 3'},{label:'Set up',target:3,hint:'5 on 5'}],undefined,'break '+ball);
  for(const way of ['push','set','outlet','board']){
    const s=way==='board'?setup('rebound',ball,shape):breakState(ball,shape,way);
    for(const left of [1,2,3,4,5,6,7,8,9,10,60])visit(s,left);
    for(let i=0;i<4;i++)for(let team=0;team<rivals.length;team++)guard(s,team,i);
  }
}
assert.deepEqual([...moves].sort(),['euro','look','power','putback','quick']);
for(const ball of [1,2]){
  const state=setup('check',ball,'help');
  const cutter=threat(state,0,1,false,false,true);
  assert.equal(cutter.intent,'cut');
  const gamble=defend(state,cutter,'jump'),cover=defend(state,cutter,'stay');
  assert.ok(!gamble.steal&&gamble.make>cover.make);
  checkMove(state,gamble.play,gamble.end);
  checkPose(cover.end,true);
}
assert.equal(scheme(0,[DUKE,DUKE]),'pack');
assert.equal(scheme(1,[FINN,FINN]),'chase');
assert.equal(scheme(2,[KAI,KAI]),'help');
for(const side of [0,1]){
  const game=tipoff(side);
  assert.equal(clock(game.left),'1:00');game.left=0;
  assert.equal(final(game),false);advance(game);
  assert.equal(game.side,1-side);assert.equal(game.half,2);game.left=0;advance(game);
  assert.equal(game.left,20);assert.equal(game.side,side);game.left=0;assert.equal(final(game),false);
  advance(game);assert.equal(game.half,4);game.left=0;game.points[0]=1;assert.equal(final(game),true);
}
const box=tipoff(0);
credit(box,{points:2,who:DUKE},JAX,true,DUKE);
assert.equal(box.lines[JAX].assists,1);assert.equal(box.lines[DUKE].points,2);
// Progression, migration, market, first-win replay protection and a full knockout.
function checkDrop(){
  const state=setup('screen',1,'pack'),options=actions(state,9);
  const lob=options.find(a=>a.kind==='lob'),pull=options.find(a=>a.kind==='pullup');
  assert.ok(accuracy(state,lob,JAX)<accuracy(state,pull,-1));
  assert.equal(pull.hint,'Open');assert.equal(lob.hint,'Guarded');
  const entry=setup('point',1,'pack');
  assert.equal(attackGuide(entry,actions(entry,10).find(a=>a.kind==='screen')).free,JAX);
}
checkDrop();
const original={games:2,wins:1,xp:[4,2,1,6,3,7,0,0],team:[0,5,2,3,4],signed:[5],links:record.links};
const migrated=decode(original,true);
assert.equal(migrated.credits,150);
assert.equal(migrated.team[FINN],5);assert.equal(migrated.xp[5],7);
assert.ok(decode(migrated));
assert.equal(decode({...migrated,team:[0,6,2,3,4]}),undefined);
assert.equal(record.credits,0);sign(5);select(FINN,5);assert.equal(roster[1].name,'Finn');
completeIntro();completeIntro();
assert.equal(record.credits,20);assert.equal(record.games,0);
assert.deepEqual(record.xp.slice(0,5),[1,1,1,1,1]);
settle([20,13],[5,5,5,5,5],box.pairs,false);
assert.equal(record.credits,140);assert.equal(level(FINN),2);assert.equal(link(DUKE,JAX),1);
for(const [phase,shape,signature] of [['drive','pack','float'],['corner','chase','side'],['screen','help','pull']]){
  const state=setup(phase,1,shape);
  const a=actions(state,10).find(o=>o.signature===signature);
  assert.ok(a);
  if(signature==='side')assert.ok(dist(takeoff(state,a),rim)>6.3);
}
checkDrop();
const seal=setup('screen',2,'help');
assert.equal(accuracy(seal,actions(seal,10).find(a=>a.kind==='lob'),JAX),1);
sign(5);sign(5);select(FINN,5);
assert.equal(roster[1].name,'Miles');assert.equal(record.credits,40);assert.ok(!learned(FINN));
train(5);assert.equal(record.xp[5],0);
select(FINN,FINN);assert.equal(roster[FINN].name,'Finn');assert.ok(learned(FINN));
for(const side of ['East','West'])for(let wins=0;wins<=4;wins++){
  let cup=createCup(side);
  assert.equal(new Set(cup.stages[0].flatMap(g=>[g.a,g.b])).size,16);
  let played=0;
  while(nextGame(cup)){
    const g=nextGame(cup);
    assert.ok(rivals[opponent(g)]);assert.ok(validCup(cup));
    const win=played++<wins;
    playRound(cup,win?18:12,16,()=>.35);
    cup=JSON.parse(JSON.stringify(cup));
    assert.ok(validCup(cup));
  }
  assert.equal(played,Math.min(wins+1,4));
  assert.equal(wonConference(cup),wins>=3);
  assert.equal(champion(cup)===club,wins===4);
  assert.equal(cup.stages.flat().length,15);
}
enter('West');enter('East');
assert.equal(record.cup.side,'West');
const before=JSON.stringify(record.cup);
settle([11,14],[1,1,1,1,1],[],false);
assert.equal(JSON.stringify(record.cup),before);
train(record.team[1]);assert.equal(record.xp[FINN],9);
for(let i=0;i<4;i++)settle([19,14],[1,1,1,1,1],[],true);
assert.equal(record.titles,1);assert.equal(record.crowns,1);
assert.ok(decode(JSON.parse(JSON.stringify(record))));
enter('East');assert.equal(record.runs,2);assert.equal(record.titles,1);
let oldDistance=0,newDistance=0;
for(const phase of ['drive','wing','screen','point','corner','roll','rebound','cut','backdoor','check']){
  for(const ball of [1,2]){
    const p=spread(setup(phase,ball,'help').p);
    const from=[...p.slice(5),...p.slice(0,5)].map(reverse);
    const wing=outletSide(from),mid=outlets(from,true,wing===1);
    assert.equal(wing,ball);
    const old=lanes(true,ball===2);
    mid.forEach((v,i)=>{
      assert.ok(v.y<=from[i].y);
      assert.ok(v.x>0&&v.x<15);
      oldDistance+=Math.abs(old[i].x-from[i].x);
      newDistance+=Math.abs(v.x-from[i].x);
    });
  }
}
assert.ok(newDistance<oldDistance*.4);
console.log({knockouts:10,oldDistance,newDistance});
console.log({stops,transitions,defenses,layouts,problems:problems.size});
if(problems.size){console.log([...problems].slice(0,25));process.exitCode=1;}

// Management: prior levels grant points once, and upgrades affect the match
// exactly as previewed. Use memory only, even when running with Node storage.
{
  const {invest,unspent,slots,players,scoring,syncBonus,trainingFee}=await import('../src/five-flow/team.ts');
  const {samples}=await import('../src/five-flow/scouting.ts');
  const previous=structuredClone(record);
  delete previous.builds;
  const restored=decode(previous);
  assert.deepEqual(restored.builds,players.map(()=>[0,0]));
  const bad=structuredClone(record);
  bad.builds[0]=[0,level(0)];
  assert.equal(decode(bad),undefined);
  assert.equal(train(6),false);
  assert.equal(invest(6,1),false);
  assert.equal(invest(0,2),false);
  record.credits=2500;
  train(5);
  assert.equal(record.xp[5],2);assert.equal(record.credits,2500-trainingFee);
  for(const id of [6,7])sign(id);
  for(let id=0;id<players.length;id++){
    const slot=id<N?id:slots[id-N];
    if(id>=N)select(slot,id);
    record.xp[id]=12;
    assert.equal(unspent(id),2);
    for(const area of [0,1]){
      const before=samples(id);
      const preview=samples(id,area);
      assert.ok(preview.some(([,rate],i)=>rate>before[i][1]));
      assert.deepEqual(samples(id),before);
      assert.equal(invest(id,area),true);
      assert.deepEqual(samples(id),preview);
      assert.ok(preview.every(([,rate])=>rate>=0&&rate<=1));
    }
    assert.equal(unspent(id),0);
    assert.equal(invest(id,0),false);
    assert.ok(decode(structuredClone(record)));
  }
  const corner=setup('corner',1,'help');
  const three=actions(corner,9).find(a=>a.kind==='three');
  assert.equal(accuracy(corner,three,-1),samples(5)[0][1]);
  assert.equal(accuracy(corner,three,JAX),samples(6)[2][1]);
  assert.equal(syncBonus(-1,FINN),0);
  assert.ok(syncBonus(JAX,FINN)>0);
  assert.equal(scoring(5),.044);
  const closed=defend(corner,{intent:'shot',receiver:FINN,hint:''},'stay');
  assert.equal(1-closed.make,samples(5)[2][1]);
  const roll=setup('roll',1,'help');
  assert.equal(defend(roll,threat(roll,0,1,false,false),'rotate').block,samples(7)[1][1]);
  const balance=record.credits;
  record.xp[0]=29;
  assert.ok(train(0));assert.equal(record.xp[0],30);assert.equal(train(0),false);
  assert.equal(record.credits,balance-trainingFee);
  const state=JSON.stringify(record);
  let reads=0,writes=0;
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem(){reads++;return state;},setItem(){writes++;}
  }});
  const real=await import('../src/five-flow/team.ts?career-test');
  assert.deepEqual(real.record,record);
  assert.equal(reads,1);
  globalThis.location={search:'?demo'};
  const preview=await import('../src/five-flow/team.ts?demo-test');
  assert.equal(preview.record.credits,350);
  preview.sign(5);preview.select(1,5);preview.train(0);preview.invest(0,1);
  assert.equal(preview.record.credits,150);
  assert.equal(preview.roster[1].name,'Miles');
  assert.equal(preview.level(0),2);
  assert.equal(preview.unspent(0),0);
  assert.equal(reads,1);assert.equal(writes,0);
  console.log('Management: roster, scout, progression, old saves and demo isolation passed.');
}

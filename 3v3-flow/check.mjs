import { shooting, resolve, read, stance } from '../src/flow/reads.ts';
import { matchup, rivals } from '../src/flow/rivals.ts';
import assert from 'node:assert/strict';
import { actions, actionSeconds, matchActions, balls, check, react, dist, rim, GLASS, closing, defenders, attemptsAt } from '../src/flow/plays.ts';
import { movement, arc } from '../src/flow/motion.ts';

const seen=new Set(), finishes=new Set(), phases=new Set();
let transitions=0, minRoom=Infinity;
const pressures=new Set(),poses=new Set();
const gap=(a,b)=>Math.hypot((a.x-b.x)/1.35,(a.y-b.y)/2);
const close=(p,q)=>assert.ok(dist(p,q)<1e-6);
const samples=Array.from({length:101},(_,i)=>Math.min(.999,i/100));

function visit(s, depth) {
  assert.ok(depth<=5,'A possession must end in at most five taps');
  const id=JSON.stringify(s);
  if(seen.has(id))return;
  seen.add(id);
  phases.add(s.phase);
  const choices=actions(s);
  assert.ok(choices.length===2||choices.length===3);
  assert.equal(choices.length,new Set(choices.map(a=>a.target)).size);
  for(const [i,p] of s.p.entries()) {
    assert.ok(p.x>0 && p.x<15 && p.y>0 && p.y<11);
    for(const q of s.p.slice(0,i)) {
      minRoom=Math.min(minRoom,gap(p,q));
      assert.ok(gap(p,q)>.92,'overlapping players at '+s.read);
    }
  }
  for(const i of defenders){
    const pose=stance(s,i);
    assert.ok(pose.at && Number.isFinite(pose.at.x));
    poses.add(pose.move);
  }
  for(const a of choices) {
    const info=read(s,a);
    assert.ok(info.detail && defenders.includes(info.defender));
    pressures.add(info.pressure);
    if(a.label==='Fake & go')assert.ok(closing(s));
    if(s.defense.focus==='duke')assert.notEqual(a.kind,'lob');
    if(!('next' in a)) {
      finishes.add(a.kind);
      const {accuracy,open,pressure}=shooting(s,a);
      assert.equal(pressure,info.pressure);
      assert.ok(accuracy>0 && accuracy<=open && open<=1);
      assert.equal(open===accuracy,pressure==='Open');
      assert.ok(attemptsAt(a));
      const made=resolve(s,a,0);
      assert.equal(made.points,a.points);
      assert.ok(made.reason && !made.blocked);
      if(accuracy<open) {
        const forced=resolve(s,a,(accuracy+open)/2);
        assert.equal(forced.points,0);
        assert.ok(forced.reason && !forced.reason.includes('Good look'));
      }
      if(open<1){
        const missed=resolve(s,a,(open+1)/2);
        assert.equal(missed.points,0);
        assert.ok(!missed.blocked && missed.reason);
      }
      if(a.target===GLASS)assert.equal(a.points,dist(s.p[s.h],rim)>6.3?3:2);
      continue;
    }
    const outcomes=new Set();
    for(const r of samples){
      const next=react(s,a,r);
      if(outcomes.has(next.read))continue;
      outcomes.add(next.read);
      transitions++;
      assert.equal(s.ball,next.ball);
      const {routes,duration,release,catchAt}=movement(s,a,next);
      assert.equal(routes.length,6);
      if(s.h!==next.h){
        assert.ok(0<release && release<catchAt && catchAt<=1);
        close(routes[s.h](release),s.p[s.h]);
        close(routes[next.h](catchAt),next.p[next.h]);
      }
      routes.forEach((f,i)=>{
        close(f(0),s.p[i]);
        close(f(1),next.p[i]);
        for(let k=1;k<=60;k++){
          const p=f(k/60);
          const speed=dist(f((k-1)/60),p)*60/duration;
          assert.ok(speed<13,'jump in route for '+s.phase+' to '+next.phase+' player '+i);
          for(let j=0;j<i;j++){
            const space=gap(p,routes[j](k/60));
            assert.ok(space>.35,'collision in '+s.phase+' to '+next.phase+' '+next.read+' pair '+i+'/'+j+' at '+k);
          }
        }
      });
      visit(next,depth+1);
    }
  }
}
for(const team of rivals.keys())for(let b=1;b<=balls;b++)for(const focus of (b<3?[null]:[null,'lane','arc','duke'])){
  visit(check(b,{team,focus}),1);
}
assert.deepEqual([...pressures].sort(),['Contested','Open','Smothered']);
assert.deepEqual([...poses].sort(),['block','chase','close','guard','reach']);
const nextMove=(s,kind,r=.5)=>react(s,actions(s).find(a=>a.kind===kind),r);
for(const id of rivals.keys()){
  for(const type of ['arc','duke','lane']){
    assert.equal(matchup(id,[type]).focus,null);
    assert.equal(matchup(id,[type,type]).focus,type);
    assert.equal(matchup(id,[type,type,type]).focus,type);
    assert.equal(matchup(id,[type,type,type==='arc'?'lane':'arc']).focus,null);
  }
  const counter=type=>check(3,matchup(id,[type,type]));
  const denied=nextMove(counter('duke'),'drive');
  assert.ok(actions(denied).some(a=>a.kind==='kick' && read(denied,a).pressure==='Open'));
  const closeout=nextMove(counter('arc'),'pass');
  assert.ok(closing(closeout) && actions(closeout).some(a=>a.label==='Fake & go'));
  const wall=nextMove(counter('lane'),'drive');
  assert.equal(read(wall,actions(wall)[0]).pressure,'Smothered');
}
const plan=id=>actions(nextMove(check(2,matchup(id)),'drive')).map(a=>a.kind);
assert.deepEqual(plan(0),['layup','lob']);
assert.deepEqual(plan(1),['dunk','kick']);
assert.deepEqual(plan(2),['layup','kick']);
const opening=check(1), drive=actions(opening).find(a=>a.kind==='drive');
for(const r of samples){
  const first=react(opening,drive,r);
  assert.deepEqual(actions(first).map(a=>a.kind),['layup','kick','lob']);
}
const flight=arc({x:52,y:78},{x:132,y:55},15);
close(flight(0),{x:52,y:78});
close(flight(1),{x:132,y:55});
assert.ok(flight(.6).y<42);
assert.equal(phases.size,8);
assert.equal(finishes.size,7);
console.log(seen.size+' stops, '+transitions+' transitions, '+finishes.size+' finishes. Minimum spacing at a stop '+minRoom.toFixed(2));

import {advance, clock, period, newPeriod, credit, final, breakState, counterplay, counters, opening as opponent, recovery, secondChance, threat, tipoff, wingSetup} from '../src/flow/match.ts';

for(const side of [0,1]){
  const game=tipoff(side);
  assert.equal(game.side,side);
  assert.equal(clock(game.left),'1:00');
  advance(game);
  assert.equal(game.side,1-side);
  advance(game);
  assert.equal(game.round,2);
  assert.equal(game.side,side);
  game.left=0;
  assert.equal(final(game),false);
  newPeriod(game);
  assert.equal(period(game.half),'2nd');
  assert.equal(game.side,1-side);
  assert.equal(game.left,60);
  game.left=0;
  assert.equal(final(game),false);
  newPeriod(game);
  assert.equal(game.side,side);
  assert.equal(game.left,20);
  assert.equal(period(game.half),'OT 1');
  game.points[0]=3;
  assert.equal(final(game),false);
  game.left=0;
  assert.equal(final(game),true);
  game.points[1]=3;
  assert.equal(final(game),false);
  newPeriod(game);
  assert.equal(period(game.half),'OT 2');
}
const box=tipoff();
for(const [setup,signature,who,points] of [['drive','euro',0,2],['pass','quick',1,3],['screen','power',2,2]]){
  const state=nextMove(check(1),setup,.02);
  const a=matchActions(state,30).find(o=>o.signature===signature);
  assert.ok(a,signature);
  assert.equal(actionSeconds(a),signature==='quick'?1:3);
  assert.notEqual(read(state,a).pressure,'Smothered');
  const result=resolve(state,a,0);
  assert.equal(result.who,who);
  assert.equal(result.points,points);
  credit(box,a,result,0,0);
  assert.equal(box.lines[who].specials,1);
  assert.equal(box.lines[who].points,points);
}
assert.equal(box.lines[0].assists,2);
assert.equal(box.points[0],7);
advance(box);
credit(box,{kind:'three',points:3},{who:1,blocked:true,points:0},-1,1);
assert.equal(box.blocks,1);
assert.equal(box.lines[1].stops,1);
assert.equal(matchActions(check(1),1)[0].label,'Deep 3');
assert.equal(matchActions(check(1),60).some(o=>o.signature),false);
const calls=new Set();
for(const team of rivals.keys())for(const round of [1,2,3,7]) {
  const d=matchup(team);
  for(const way of ['push','outlet','set'])for(const lead of [false,true]){
    const s=breakState(round,d,way,lead);
    visit(s,1);
    visit(secondChance(s),1);
  }
  for(const fast of [true,false])for(const roll of [0,.5,.99]){
    const start=opponent(team,round,fast,roll);
    const s=breakState(round,d,start.way,true);
    const setup=start.pass?wingSetup(s):s;
    for(const state of [setup,secondChance(setup)]){
      for(const r of [0,.26,.45,.6,.81,.99]){
        const t=threat(state,team,r,.99);
        const fake=threat(state,team,r,.01);
        assert.equal(fake.intent,t.intent);
        assert.equal(t.intent,t.tell);
        assert.equal(fake.tell===t.tell,round===1||state.phase==='rebound');
        const options=counters(state,t);
        assert.equal(options.length,state.phase==='rebound'?2:3);
        assert.equal(options.filter(o=>counterplay(state,t,o.value,.2).matched).length,1);
        for(const {value} of options)for(const luck of [.05,.32,.6,.99]){
          const {play,end,shot,result,steal,matched}=counterplay(state,t,value,luck);
          calls.add([t.intent,value].join('/'));
          assert.ok(!result.points||(!result.blocked&&!steal));
          assert.ok(!steal||matched);
          if(play){
            const m=movement(state,play,end);
            m.routes.forEach((f,i)=>{close(f(0),state.p[i]);close(f(1),end.p[i]);});
          }
          if(steal)continue;
          assert.equal(dist(end.p[end.h],rim)>6.3,shot.points===3);
          const again=recovery(end,shot,result,false,0);
          assert.equal(again==='again',!result.points);
          const final=recovery(end,shot,result,true,0);
          assert.equal(final.cause,result.points?'basket':result.blocked?'block':'board');
        }
      }
    }
  }
}
assert.equal(calls.size,9);
// At the same roll each defender has a distinct strength.
const guard=check(1),wing=wingSetup(guard),post=secondChance(guard);
const opposed=(s,intent,choice,luck)=>counterplay(s,{intent,tell:intent,receiver:s.h===1?0:1},choice,luck);
assert.equal(opposed(guard,'drive','contain',.22).steal,true);
assert.equal(opposed(wing,'drive','contain',.22).steal,false);
assert.equal(opposed(wing,'pass','steal',.61).steal,true);
assert.equal(opposed(guard,'pass','steal',.61).steal,false);
assert.equal(opposed(guard,'shot','block',.66).result.points,3);
assert.equal(opposed(wing,'shot','block',.66).result.points,0);
assert.equal(opposed(post,'shot','block',.41).result.blocked,true);
assert.equal(opposed(wing,'shot','block',.41).result.blocked,false);
assert.equal(phases.size,10);
for(const team of rivals.keys())for(const way of ['set','push','outlet']){
  const base=breakState(balls,matchup(team),way,true);
  for(const s of [base,secondChance(base)])for(const r of samples){
    const t=threat(s,team,r,.99,true);
    assert.equal(counterplay(s,t,'contain',.54).shot.points,3);
  }
  for(const lead of [false,true])for(const focus of ['arc','duke','lane']){
    visit(breakState(4,{team,focus},way,lead),1);
  }
}
console.log('Full match checks passed. '+seen.size+' stops, '+transitions+' transitions, '+calls.size+' defensive matchups, overtime and rebounds.');

// A turnover changes roles, never the projected feet, the end of the camera
// move or the scoring basket. Test the same stops against both directions.
import { camera, endScroll, lanes, project, reverse, runLane, spread, W, H, screen, hoop } from '../src/flow/geometry.ts';
import { arrange } from '../src/flow/flags.ts';
const formations=new Set();
let layouts=0;
function checkFlags(options,ps,ring) {
  const flags=arrange(options.map(o=>({w:Math.max(51,o.label.length*5.2+(o.signature?18:10)),h:26,
    at:o.target===GLASS?ring:ps[o.target],glass:o.target===GLASS})),ps,ring);
  flags.forEach(({x,y,w,h},i)=>{
    assert.ok(x>w/2&&x<W-w/2&&y>h/2&&y<H-h/2,'flag outside screen');
    for(const f of flags.slice(0,i)){
      assert.ok(Math.abs(f.x-x)>(f.w+w)/2||Math.abs(f.y-y)>(f.h+h)/2,'overlapping flags');
    }
    for(const p of ps)assert.ok(Math.abs(p.x-x)>w/2+8||Math.abs(p.y-14-y)>h/2+13,'flag on a player '+options[i].label+' '+JSON.stringify(ps));
  });
  layouts++;
}
for(const id of seen){
  const s=JSON.parse(id),key=JSON.stringify(s.p);
  for(const time of [1,2,3,4,5,6,7,60]){
    const opts=matchActions(s,time);
    assert.ok(opts.length && opts.length<=3);
    assert.equal(new Set(opts.map(o=>o.target)).size,opts.length);
    assert.ok(opts.filter(o=>o.signature).length<=1);
    for(const o of opts){
      if(o.next)assert.ok(actionSeconds(o)<time);
      if(o.signature){
        const {accuracy}=shooting(s,o);
        assert.ok(accuracy>0 && accuracy<=1);
        assert.equal(o.signature==='quick',s.h===1);
        assert.equal(o.signature==='power',s.phase==='screen');
      }
    }
  }
  if(formations.has(key))continue;
  formations.add(key);
  const ps=spread(s.p);
  for(const away of [false,true]){
    const pixels=ps.map(p=>screen(project(p,away),away));
    const ring=screen(hoop(away),away);
    if(!away){for(const seconds of [60,5,1])checkFlags(matchActions(s,seconds),pixels,ring);}
    else if(['check','rush','wing','rebound'].includes(s.phase))
      checkFlags(counters(s,threat(s,0,.4,.7)),pixels,ring);
    assert.equal(camera(0,away),endScroll(!away));
    assert.equal(camera(1,away),endScroll(away));
    for(const lead of [false,true]){
      const mid=lanes(lead,s.ball%2===1);
      for(let i=0;i<6;i++){
        const prev=ps[(i+3)%6],start=reverse(prev);
        close(project(prev,!away),project(start,away));
        for(const second of [false,true]){
          const a=second?mid[i]:start,b=second?ps[i]:mid[i];
          for(const pause of [false,true]){
            const at=t=>runLane(a,b,t,!second||pause,second||pause);
            close(at(0),a);close(at(1),b);
            let last;
            for(let k=0;k<=60;k++){
              const t=k/60,scroll=camera((Number(second)+(pause?t*t*(3-2*t):t))/2,away);
              const x=project(at(t),away).x-scroll;
              assert.ok(x>11 && x<W-11,'runner leaves view');
              if(last!==undefined)assert.ok(Math.abs(last-x)<8,'camera jump');
              last=x;
            }
          }
        }
      }
    }
  }
}
console.log(formations.size+' formations verified in both directions, '+layouts+' label layouts.');

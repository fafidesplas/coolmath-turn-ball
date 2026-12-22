// Run from the project root using node --experimental-strip-types 5v5-duel/check.mjs
import assert from 'node:assert/strict';
import {setup} from '../src/five-duel/plays.ts';
import {board,commit,resolve,reboundChance,seconds} from '../src/five-duel/match.ts';
import {roster,surge} from '../src/five-duel/team.ts';
import {movement} from '../src/five-duel/motion.ts';
const phases=['check','rush','wing','drive','screen','point','cut','backdoor','rebound','break','corner'];
let count=0,quiet=0;
const outcomes=new Set();
for(const [att,def] of [[roster,surge],[surge,roster]])
for(const phase of phases)for(const edge of [-2,-1,0,1,2])
for(const left of [1,2,3,4,5,6,7,30])for(const side of [1,2]){
  const state=setup(phase,side,'help',edge),b=board(state,att,def,left);
  assert(b.plays.length>1&&b.plays.length<=3);
  assert(b.guards.length>1&&b.guards.length<=3);
  assert.equal(new Set(b.guards.map(g=>g.man)).size,b.guards.length);
  if(left<=3)assert(!b.guards.some(g=>g.lane==="box"));
  for(const n of [0,.45,.998]){
    const cpu=commit(b,[],n);
    assert(b.plays.includes(cpu.attack)&&b.guards.includes(cpu.defense));
    assert.deepEqual(cpu,commit(b,[],n));
  }
  for(const p of b.plays)for(const g of b.guards)for(const roll of [0,.25,.5,.75,.9,.999]){
    const r=resolve(b,p,g,roll,1-roll);
    outcomes.add(r.outcome);
    const special=r.ability || ['lob','dunk','look'].includes(p.action.kind) || p.action.signature==='quick';
    const successful=r.next?r.next.edge>0:r.response?.result.points>0;
    const show=r.steal!==undefined || (r.next
      ?highlightMove(p.action.kind,r.matched,r.next.edge)
      :!!shotCut(r.shot,r.response,att===surge));
    assert.equal(show,Boolean(r.matched||special||!successful),[phase,p.action.label,r.outcome].join(' / '));
    if(!show)quiet++;
    assert(r.chance>0&&r.chance<1);
    assert.equal(r.matched,p.lane===g.lane);
    assert.equal(+Boolean(r.next)+Number(r.steal!==undefined)+Number(Boolean(r.shot)),1);
    if(r.shot){
      assert.equal(r.response.result.points>0,roll<r.chance);
      const cut=shotCut(r.shot,r.response,att===surge);
      const blocked=r.response.result.blocked;
      if(blocked){assert(r.matched);assert.equal(cut,'block');}
      else if(r.matched&&!['lob','dunk'].includes(r.shot.kind))assert.equal(cut,'contest');
      assert.equal(buzzerThree(r.shot,r.response,false),false);
      assert.equal(buzzerThree(r.shot,r.response,true),r.shot.kind==='three'&&!blocked);
    }
    if(r.next&&phase!=='break'){
      assert(seconds(p.action)<left);
      const m=movement(state,p.action,r.next);
      for(const path of m.routes)for(const t of [0,.45,1])assert(Number.isFinite(path(t).x+path(t).y));
    }
    count++;
  }
}
function drive(rating,marker=90,read=true){
  const att=structuredClone(roster),def=structuredClone(surge);
  att[0].ratings.drive=rating;def[0].ratings.guard=marker;
  const b=board(setup('check',1,'help'),att,def,30);
  return resolve(b,b.plays[0],b.guards[read?0:1],.46,.5);
}
assert.equal(drive(94).ability,'Ankle breaker');
assert(drive(65).next.edge<0);
assert(drive(94).chance>drive(65).chance);
assert(drive(94).chance<drive(94,60).chance);
assert(drive(94).chance<drive(94,90,false).chance);
assert(reboundChance(roster,surge,true)<reboundChance(roster,surge,false));
assert(outcomes.has('Posterizer')&&outcomes.has('Chase-down')&&outcomes.has('Intercepted')&&outcomes.has('Stripped'));
assert(quiet>0&&quiet<count);
console.log(quiet,'ordinary open successes without a cut-in');
console.log(count,'resolutions,',outcomes.size,'outcomes. Matched drive 94 vs 90',drive(94).chance,'65 vs 90',drive(65).chance,'unmatched',drive(94,90,false).chance);

// Both teams get every choice at the buzzer. A read changes the odds,
// and a mismatch between board instances must never resolve.
for(const [att,def] of [[roster,surge],[surge,roster]]){
  const b=board(setup('rush',1,'help'),att,def,1);
  assert.deepEqual(b.plays.map(p=>p.action.label),['Deep 3','Quick lob']);
  for(const p of b.plays){
    const read=b.guards.find(g=>g.lane===p.lane);
    const missed=b.guards.find(g=>g.lane!==p.lane);
    const contested=resolve(b,p,read,.99,0);
    assert.equal(contested.offensiveBoard,false);
    assert(contested.chance<resolve(b,p,missed,.99,0).chance);
    assert.throws(()=>resolve(b,p,{...read},0,0));
  }
  const open=board(setup('check',1,'help'),att,def,25);
  const recent=Array(4).fill({phase:'check',attack:'wing',defense:'drive'});
  const picks=hist=>Array.from({length:100},(_,i)=>commit(open,hist,i/100));
  const wing=hist=>picks(hist).filter(x=>x.defense.lane==='wing').length;
  const drives=hist=>picks(hist).filter(x=>x.attack.lane==='drive').length;
  assert(wing(recent)>wing([])&&drives(recent)<drives([]));
}

// A defensive read is a projection of every public option, before either
// team's choice can affect the view. Test at desktop and compact flag sizes.
import {defenseMap,threatName} from '../src/five-duel/defense.ts';
import {project,spread,hoop,lanes,W,H,middle} from '../src/five-duel/geometry.ts';
import {arrange} from '../src/five-duel/flags.ts';
let layouts=0;
for(const phase of phases)for(const side of [1,2])
for(const scheme of ['help','chase','pack'])for(const left of [1,3,6,20]){
  const state=setup(phase,side,scheme),b=board(state,surge,roster,left);
  const mid=phase==='break';
  const players=(mid?lanes(true,side===1):spread(state.p)).map(p=>{
    const v=project(p,true);
    if(mid)v.x-=middle-W/2;
    return v;
  });
  const locked=commit(b,[],.26);
  const map=defenseMap(b,players);
  assert.deepEqual(map.routes.map(r=>r.lane),b.plays.map(p=>p.lane));
  assert.deepEqual(map.covers.map(c=>c.lane),b.guards.map(g=>g.lane));
  assert(map.lanes.every(p=>Number.isFinite(p.x+p.y)));
  assert(b.guards.every(g=>threatName(b,g)));
  commit(b,[],.94);
  assert.deepEqual(map,defenseMap(b,players));
  assert.deepEqual(locked,commit(b,[],.26));
  for(const [w,h] of [[86,25],[101,30]]){
    const flags=arrange(map.covers.map(c=>({at:c.from,w,h})),players,mid?undefined:hoop(true),map.lanes,map.covers.map(c=>c.to));
    for(const [i,f] of flags.entries()){
      assert(f.x>=w/2&&f.x<=W-w/2&&f.y>=h/2&&f.y<=H-h/2,phase);
      assert(flags.slice(i+1).every(o=>Math.abs(o.x-f.x)>=w||Math.abs(o.y-f.y)>=h),phase);
      assert(players.every(p=>Math.abs(f.x-p.x)>=w/2+10||Math.abs(f.y-p.y+14)>=h/2+15),phase);
      assert(map.covers.every(c=>Math.abs(f.x-c.to.x)>=w/2+6||Math.abs(f.y-c.to.y)>=h/2+6),phase);
    }
    layouts++;
  }
}
console.log(layouts,'defensive layouts tested');

// An accurate read can lose. An uncovered attempt can miss. The player
// sees the same decision label in either outcome, including on defense.
import {feedback} from '../src/five-duel/feedback.ts';
for(const defending of [false,true]){
  const sides=defending?[surge,roster]:[roster,surge];
  const check=board(setup('check',1,'help'),...sides,20);
  const lane=check.plays.find(p=>p.lane==='drive');
  const contain=check.guards.find(g=>g.lane==='drive');
  const explain=(b,p,g,n)=>feedback(b,p,g,resolve(b,p,g,n,.2),defending);
  const beaten=explain(check,lane,contain,.01),stopped=explain(check,lane,contain,.999);
  assert.equal(beaten.read,defending?'You read it':'Surge read it');
  assert.equal(beaten.read,stopped.read);
  assert.match(beaten.summary,/beat .*Ankle breaker/);
  assert.match(stopped.summary,/stripped/);
  assert.match(beaten.compare(),/from \d+% to \d+%/);
  const wing=board(setup('wing',2,'help'),...sides,9);
  const shot=wing.plays.find(p=>p.lane==='shot');
  const close=wing.guards.find(g=>g.lane==='shot');
  const deny=wing.guards.find(g=>g.lane==='cut');
  const miss=explain(wing,shot,deny,.99),score=explain(wing,shot,close,0);
  assert.equal(miss.read,'Open look');
  assert.match(miss.summary,/missed/);
  assert.equal(score.read,beaten.read);
  assert.match(score.summary,/scored anyway/);
  assert.match(miss.compare(),/Close out/);
  assert.equal(explain(wing,shot,wing.guards.find(g=>g.lane==='box'),.9).read,'Box out');
}
console.log('Read and outcome feedback verified for both teams');

// A player sees the tactical read before any result is announced.
// The second bubble explains a broken read or an open miss at the action.
import {onCourtRead} from '../src/five-duel/feedback.ts';
for(const defending of [false,true]){
  const sides=defending?[surge,roster]:[roster,surge];
  const check=board(setup('check',1,'help'),...sides,20);
  const drivePlay=check.plays.find(p=>p.lane==='drive');
  const contain=check.guards.find(g=>g.lane==='drive');
  const bubble=(b,p,g,n)=>onCourtRead(b,p,g,resolve(b,p,g,n,.2),defending);
  const beaten=bubble(check,drivePlay,contain,.01);
  const stop=bubble(check,drivePlay,contain,.999);
  assert.equal(beaten.label,stop.label);
  assert.equal(beaten.first,contain.man+5);
  assert.equal(beaten.end,drivePlay.man);
  assert.match(beaten.result,/got by/);
  assert.equal(stop.result,undefined);
  assert.equal(bubble(check,drivePlay,check.guards[1],.01),undefined);
  const wing=board(setup('wing',2,'help'),...sides,9);
  const shot=wing.plays.find(p=>p.lane==='shot');
  const close=wing.guards.find(g=>g.lane==='shot');
  const other=wing.guards.find(g=>g.lane==='cut');
  const miss=bubble(wing,shot,other,.999),make=bubble(wing,shot,close,.01);
  assert.equal(miss.label,'Wide open!');
  assert.equal(miss.first,shot.man);
  assert.equal(miss.end,'hoop');
  assert.match(miss.result,/misses/);
  assert.equal(miss.good,defending);
  assert.equal(make.label,beaten.label);
  assert.match(make.result,/scores \+3/);
  assert.equal(make.good,!defending);
  assert.equal(bubble(wing,shot,close,.999).result,undefined);
}
console.log('On-court cues verified for both teams');

// Illustrated outcomes require a real turnover, block or contested win.
// In particular an open shot and an open drive should keep the normal art.
import {beatGuard} from '../src/five-duel/feedback.ts';
for(const sides of [[roster,surge],[surge,roster]]){
  const check=board(setup('check',1,'help'),...sides,24);
  const drivePlay=check.plays.find(p=>p.lane==='drive');
  const contain=check.guards.find(g=>g.lane==='drive');
  const attack=resolve(check,drivePlay,contain,.21,1);
  assert(beatGuard(attack.move,contain,attack.next.edge));
  assert(!beatGuard(attack.move,contain,-1));
  assert(!beatGuard(attack.move,check.guards[1],1));
  const take=resolve(check,drivePlay,contain,.999,1);
  assert.equal(take.steal,contain.man);
  const driveBoard=board(attack.next,...sides,24);
  const shot=driveBoard.plays.find(p=>p.lane==='rim');
  const rotate=driveBoard.guards.find(g=>g.lane==='rim');
  const help=driveBoard.guards.find(g=>g.lane==='wing');
  const clip=(g,roll)=>shotCut(shot.action,resolve(driveBoard,shot,g,roll,1).response,sides[0]===surge);
  assert.equal(clip(rotate,.1),'contest');
  assert.equal(clip(rotate,.999),'block');
  assert.equal(clip(rotate,.6),'contest');
  assert.equal(clip(help,.1),undefined);
  assert.equal(clip(help,.999),'miss');
}
console.log('Manga highlights verified for both teams');

// Covers ordinary plays as well as the four decisive duel outcomes above.
import {tempo,sample,strips,movePanel,buzzerThree,highlightMove,shotCut} from '../src/five-duel/cinema.ts';
import {existsSync} from 'node:fs';
for(const [file,row,center,cue] of Object.values(strips)){
  assert(existsSync(new URL('../src/five-duel/panels/arena-'+file+'.webp',import.meta.url)));
  assert([0,1].includes(row)&&center>=25&&center<=75&&cue in tempo);
}
for(const [cue,profile] of Object.entries(tempo)){
  const elapsed=[];
  for(const fps of [30,60,120]){
    let sum=0;
    const end=profile.ms/1000;
    for(let i=1;i<=Math.ceil(end*fps);i++){
      const delta=Math.min(1/fps,end-(i-1)/fps);
      const v=sample(cue,Math.min(end,i/fps),delta);
      assert(v.dt>0&&v.dt<=delta&&v.light>=0&&v.light<=1);
      sum+=v.dt;
    }
    assert.equal(sample(cue,end+.01,0).light,0);
    if(profile.speed===1)assert(Math.abs(sum-end)<1e-8);
    else assert(sum<end);
    elapsed.push(sum);
  }
  assert(Math.max(...elapsed)-Math.min(...elapsed)<.005);
}
for(const kind of ['pass','look','return'])assert.equal(movePanel(kind,1),'pass');
assert.equal(movePanel('drive',-2),'stop');
assert.equal(movePanel('drive',1),'drive');
assert.equal(movePanel('screen',1),'screen');
assert.equal(tempo[strips.miss[3]].speed,1);
assert.equal(tempo[strips.miss[3]].light,0);
assert.equal(tempo.suspense.light,0);
console.log('Arena artwork, timing and outcome selection verified');

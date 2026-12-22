import assert from 'node:assert/strict';
import { routePixels, arrowAt } from '../src/five-lab/route-ink.ts';
import { keyPlayers, movement } from '../src/five-lab/movement.ts';
import { tipoff, targets, stopped, rebound, rookie, linkKey, PG, SG, SF, PF, C, roles, lineup, roster, dist, rim } from '../src/five-lab/rules.ts';

const first = tipoff(1, rookie());
const at = (s, id) => targets(s).find(t=>t.player===id).opts;
const pick = at(first, PF)[0];
assert.equal(pick.kind, 'screen');
assert.equal(pick.after.roll, PF);
assert.equal(at(pick.after, PF)[0].kind, 'lob');
const pickPlan=movement(first,pick);
assert.deepEqual(pickPlan.tracks[PF].at(pickPlan.plant),pick.via);
assert.deepEqual(pickPlan.tracks[PG].at(pickPlan.plant),first.p[PG]);
assert.ok(dist(pick.after.p[C],rim)>4);
const project=(x,y)=>({x:Math.round(20*x),y:Math.round(18*y)});
const pickLine=routePixels(pickPlan.tracks[PF],project);
assert.ok(pickLine.some(p=>dist(p,project(pick.via.x,pick.via.y))<=1));
assert.equal(arrowAt([{x:0,y:0}],[]),-1);
const kick=targets(first).find(t=>t.title==='Drive left lane').opts[0];
assert.deepEqual(keyPlayers(first,kick),[PG,SG,SG+5]);
assert.deepEqual(keyPlayers(first,pick),[PG,PF]);
assert.deepEqual(keyPlayers(first,{...kick,after:{...kick.after,free:-1}}),[PG,SG]);
assert.equal(kick.helper,SG);
assert.equal(kick.after.free,SG);
assert.ok(kick.after.p[SG].x<2 && kick.after.p[SG].y<3);
assert.ok(dist(kick.after.p[SG],kick.after.p[SG+5])>3);
const findFinn=at(first,SG)[0];
assert.deepEqual(keyPlayers(first,findFinn),[PG]);
assert.ok(dist(findFinn.after.p[PG],rim)<2.78);
assert.ok(dist(findFinn.after.p[PF],first.p[PG])<.7);
const back=at(findFinn.after,PG).find(q=>q.kind==='pass');
assert.ok(dist(back.after.p[SG],findFinn.after.p[SG])>2);
assert.ok(dist(back.after.p[C],findFinn.after.p[SG])<1.6);
const cut=at(first,SF).find(q=>q.kind==='cut');
assert.ok(dist(cut.after.p[PG],first.p[SF])<.5);
assert.deepEqual(keyPlayers(first,cut),[SF]);
const wait=at(first,PG).find(q=>q.kind==='hold');
assert.equal(wait.screener,C);
assert.equal(wait.after.free,SG);
assert.equal(wait.after.roll,PF);
const linked = tipoff(1, rookie());
linked.growth.links[linkKey(PG, SG)] = 2;
const give = at(linked, SG)[0];
assert.equal(give.name, 'Give & go');
assert.equal(give.after.roll, PG);
assert.equal(at(give.after, PG)[0].pts, 4);
const miss = {...first, chain:3, clock:1};
const board = rebound(miss, ()=>0);
assert.ok(board.win);
assert.equal(board.after.ball, miss.ball);
assert.equal(board.after.clock, 3);
assert.equal(board.after.chain, 0);
assert.equal(board.after.h, board.winner);
assert.ok(board.after.second);
assert.ok(!rebound(miss, ()=>.999).win);

let seed=534456, turns=0;
const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/2**32);
const choose = a=>a[Math.floor(rand()*a.length)];
function verify(s){
  assert.ok(s.h>=0 && s.h<5);
  assert.ok(s.clock>=1 && s.clock<=8);
  assert.equal(s.p.length,10);
  s.p.forEach((v,i)=>{
    assert.ok(v.x>=.75 && v.x<=14.25 && v.y>=1.15 && v.y<=10.05);
    for(const w of s.p.slice(0,i))assert.ok(Math.hypot((w.x-v.x)/1.22,(w.y-v.y)/2.02)>=.99999);
  });
}
for(let n=0;n<600;n++){
  const g=rookie();
  for(let i=1;i<=3;i++){
    lineup[i]=rand()<.5?i:i+4;
    roles[i]=roster[lineup[i]];
  }
  g.links=g.links.map(()=>Math.floor(rand()*3));
  g.level=g.level.map(()=>Math.floor(rand()*6));
  let s=tipoff(1+n%6,g);
  for(let k=0;k<50;k++){
    turns++;
    verify(s);
    const before=JSON.stringify(s);
    const ts=targets(s), plays=ts.flatMap(t=>t.opts);
    assert.equal(JSON.stringify(s),before);
    assert.ok(plays.some(q=>q.kind==='shot'));
    assert.equal(new Set(ts.map(t=>t.key)).size,ts.length);
    if(s.clock>1){
      assert.equal(ts.filter(t=>t.player!=null).length,5);
      assert.ok(plays.some(q=>q.kind==='drive'),before);
    }else assert.ok(plays.every(q=>q.pts>0));
    for(const q of plays){
      assert.ok(q.odds>0 && q.odds<=1);
      const key=keyPlayers(s,q);
      assert.ok(key.length<=3 && new Set(key).size===key.length);
      assert.ok(key.every(i=>Number.isInteger(i) && i>=0 && i<10));
      for(const i of key)for(const j of key)if(i!==j){
        const a=s.p[i],b=q.after.p[j];
        assert.ok(Math.hypot((a.x-b.x)/1.07,(a.y-b.y)/1.64)>1);
      }
      for(const i of key.filter(i=>i>=5)){
        assert.equal(q.kind,'drive');
        assert.equal(i,q.helper+5);
        assert.equal(q.after.free,q.helper);
      }
      if(!q.pts){
        assert.equal(q.after.clock,s.clock-1);
        verify(q.after);
      }
    }
    const active=plays.filter(q=>!q.pts);
    const q=choose(active.length && rand()<.88?active:plays);
    if(!q.pts){
      const plan=movement(s,q);
      assert.equal(plan.tracks.length,10);
      const key=keyPlayers(s,q);
      let moving=0;
      for(const [i,route] of plan.tracks.entries()){
        assert.deepEqual(route.from,s.p[i]);
        assert.deepEqual(route.to,q.after.p[i]);
        if(key.includes(i) && dist(route.from,route.to)>.85){
          const line=routePixels(route,project);
          assert.deepEqual(line[0],project(route.from.x,route.from.y));
          assert.deepEqual(line.at(-1),project(route.to.x,route.to.y));
          if(line.length>15)assert.ok(arrowAt(line,[])>=0);
        }
        if(i<5&&route.length>.78)moving++;
        for(const t of [.2,.4,.6,.8]){
          const v=route.at(t);
          assert.ok(v.x>=.75 && v.x<=14.25 && v.y>=1.15 && v.y<=10.05);
        }
      }
      if(q.kind==='pass'||q.kind==='cut'){
        assert.ok(moving>=2);
        assert.deepEqual(plan.tracks[q.who].at(plan.flight),q.after.p[q.who]);
      }
      if(q.kind==='screen')assert.deepEqual(plan.tracks[q.who].at(plan.plant),q.via);
    }
    if(q.pts){
      const carom=rebound(s,rand);
      if(!carom.win)break;
      s=carom.after;
    }else if(q.kind==='drive' && rand()>q.odds)s=stopped(s,q.after.p[s.h]);
    else s=q.after;
  }
}
console.log(`Pass · ${turns} turns in 600 simulated possessions, including reserve lineups`);

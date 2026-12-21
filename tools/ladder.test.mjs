import test from 'node:test';
import assert from 'node:assert/strict';
import {chooseTurn,prepareTurn,sampleLine,replay,analysisTurnKey} from '../public-engine/transport.mjs';
import {profiles,settings} from '../public-engine/profiles.mjs';
import {validatePlan} from '../public-engine/turn-plan.mjs';
import {grid,ratings,select,report} from './fit.mjs';

test('softmax is colour-aware and numerically stable for mate scores',()=>{
  const lines=[{score:{type:'cp',value:-200}},{score:{type:'cp',value:100}}];
  assert.equal(sampleLine(lines,-1,0,Math.random),lines[0]);
  assert.equal(sampleLine(lines,1,100,()=>0.04),lines[0]);
  assert.equal(sampleLine(lines,1,100,()=>0.05),lines[1]);
  lines.push({score:{type:'mate',value:-2}});
  assert.equal(sampleLine(lines,-1,1,()=>0.999),lines[2]);
});
test('random turns are seeded, complete and legal',()=>{
  const state=replay(['e2e4']).state;
  const p={...profiles[4].profile,blunder:1};
  const plans=new Set();
  for(let i=0;i<14;i++) {
    const plan=chooseTurn({},['e2e4'],p,i);
    assert.deepEqual(prepareTurn(state,p,i).moves,plan);
    validatePlan(state,plan);
    assert.equal(plan.length,2);
    plans.add(analysisTurnKey(state,plan));
  }
  assert.ok(plans.size>5);
});
test('full strength uses the original single-PV guard and budget',()=>{
  const engine={runSearch(...args){
    assert.deepEqual(args,['','',1048576,20,20,false]);
    return 'info string bestturn e2e4\nbestmove e2e4';
  }};
  assert.deepEqual(chooseTurn(engine,[],profiles[14].profile,7),['e2e4']);
});
test('MultiPV ignores duplicate turns and strips the opponent reply',()=>{
  const engine={runAnalysis(...args){
    assert.equal(args[4],10);
    return ['info depth 4 multipv 1 score cp 5 pv c7c6 pass d7d5 e4d5',
      'info depth 4 multipv 2 score cp 5 pv d7d5 pass c7c6 e4d5',
      'info depth 4 multipv 3 score cp 5 pv e7e6 pass g8f6 e4e5',
      'info string bestturn c7c6 d7d5','bestmove c7c6'].join('\n');
  }};
  const p={...profiles[6].profile,guard:0,temperature:100,blunder:0};
  const plans=Array.from({length:100},(_,seed)=>chooseTurn(engine,['e2e4'],p,seed).join(' '));
  assert.deepEqual(new Set(plans),new Set(['c7c6 d7d5','e7e6 g8f6']));
  const n=plans.filter(x=>x.startsWith('e7')).length;
  assert.ok(n>39&&n<61);
});
test('rating fit recovers a known 200 Elo gradient and excludes capped games',()=>{
  assert.equal(grid(settings).length,40);
  const games=[];
  for(let lo=0;lo<13;lo++){
    for(let i=0;i<500;i++) games.push({lo,hi:lo+1,round:i>>1,score:Number(i<380)});
    games.push({lo,hi:lo+1,round:250,score:null});
  }
  const fit=ratings(14,games);
  assert.ok(Math.abs(fit[0]+2600)<10);
  assert.equal(fit.at(-1),0);
  assert.equal(report(games)[0].games,500);
  assert.equal(report(games)[0].elo,200);
  assert.deepEqual(select(Array.from({length:40},(_,i)=>i*200/3)),Array.from({length:14},(_,i)=>3*i));
  assert.throws(()=>ratings(3,[{lo:0,hi:1,score:1}]),/Disconnected/);
});

test('difficulty budgets are ordered and valid for the browser bridge',()=>{
  assert.equal(settings.length,14);
  for(const [index,row] of settings.entries()){
    const [nodes, depth, temperature, random, guard]=row;
    assert.ok(Number.isInteger(nodes) && nodes>=1 && nodes<=1048576);
    assert.ok(Number.isInteger(depth) && depth>=1 && depth<=20);
    assert.ok(temperature>=0 && random>=0 && random<=1 && guard>=0 && guard<=1);
    if(index>0){
      const previous=settings[index-1];
      assert.ok(nodes>=previous[0] && depth>=previous[1]);
      assert.ok(temperature<=previous[2] && random<=previous[3] && guard>=previous[4]);
    }
  }
});

test('the former 11 settings remain unchanged at levels 4 to 14',async()=>{
  const {readFileSync}=await import('node:fs');
  const prior=JSON.parse(readFileSync(new URL('./previous-validation.json',import.meta.url)));
  assert.deepEqual(settings.slice(3),prior.ladder);
  for(const [i,[nodes,depth,temperature,blunder,guard]] of prior.ladder.entries()){
    assert.deepEqual(profiles[i+4].profile,{nodes,depth,temperature,blunder,guard,skill:20});
  }
});

test('beginner profiles complete legal single and double turns without a search when random',()=>{
  for(const history of [[],['b1c3'],['e2e4','d7d5','g8f6']]){
    const {state}=replay(history);
    for(const level of [1,2,3]){
      const profile=profiles[level].profile;
      const plan=chooseTurn({},history,profile,12345);
      validatePlan(state,plan);
      assert.deepEqual(plan,chooseTurn({},history,profile,12345));
    }
  }
});

test('all levels stop at mate and keep both kings on the board',()=>{
 const {state}=replay(['b1c3','g8f6','b8c6','c3b5']);
 for(const {profile} of Object.values(profiles))assert.throws(()=>prepareTurn(state,profile,17),/finished/);
 assert.ok(state.b.includes('K') && state.b.includes('k'));
});

test('level 1 passes up captures more often than level 2',async()=>{
  const {position}=await import('./fixtures.mjs');
  const s=position({a1:'K',h8:'k',c3:'N',e4:'q',d5:'r',b5:'p'},3);
  const takes=[1,2].map(level=>{
    let count=0;
    for(let seed=0;seed<500;seed++) {
      const plan=prepareTurn(s,profiles[level].profile,seed).moves;
      validatePlan(s,plan);
      if(['c3e4','c3d5','c3b5'].includes(plan[0]))count++;
    }
    return count;
  });
  assert.ok(takes[0]<takes[1] && takes[1]>20);
});

test('double-turn threats depend on the schedule and cannot be ignored',async()=>{
 const {legal,uci,threat,status}=await import('../public-engine/reference.mjs');
 const {state}=replay(['e2e4','d7d5','c7c6','f1b5']);
 assert.equal(threat(state).length,2);
 assert.deepEqual(legal(state).map(uci).sort(),['b8d7','c6b5','c8d7','d8d7']);
 assert.equal(threat({...state,n:11}),null);
 assert.equal(status(state).done,false);
 for(let seed=0; seed<25; seed++)validatePlan(state,prepareTurn(state,profiles[1].profile,seed).moves);
});

test('forced exposure without a current threat is stalemate',async()=>{
 const {position}=await import('./fixtures.mjs');
 const {status,legal,threat,pseudo}=await import('../public-engine/reference.mjs');
 const s=position({a1:'K',a4:'n',h8:'k'});
 assert.equal(threat(s),null);assert.ok(pseudo(s).length);
 assert.equal(legal(s).length,0);
 assert.match(status(s).text,/stalemate/);
});

test('the king can cross an attacked square when it can finish safely',async()=>{
 const {position}=await import('./fixtures.mjs');
 const {afterPlan}=await import('./tactical-tests.mjs');
 const {kingAttacked,legal,uci}=await import('../public-engine/reference.mjs');
 const s=position({d1:'K',e8:'r',a8:'k'},9);
 const step=afterPlan(s,['d1e1']);
 assert.ok(kingAttacked(step));
 assert.ok(legal(step).some(m=>uci(m)==='e1f1'));
 assert.ok(!legal({...s,n:5}).some(m=>uci(m)==='d1e1'));
});

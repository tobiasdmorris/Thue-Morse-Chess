import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {fitGuard,targets} from './fit-tactics.mjs';
import {prepareTurn,replay,defences,tacticalGuards,analysisTurnKey} from '../public-engine/transport.mjs';
import {profiles} from '../public-engine/profiles.mjs';
import {legal,apply,uci,kingCapturePlan,status,turn} from '../public-engine/reference.mjs';
import {validatePlan} from '../public-engine/turn-plan.mjs';
import {captureThisTurn,afterPlan} from './tactical-tests.mjs';

const rows=JSON.parse(gunzipSync(readFileSync(new URL('./tactical-cases.json.gz',import.meta.url))));
const none={offensiveGuard:0,defensiveGuard:0,criticalDefensiveGuard:0};
const p={...profiles[14].profile};
function suggest(state,plan,guards){
  const d=prepareTurn(state,p,1,guards);
  return d.moves??d.finish('info string bestturn '+plan.join(' ')+'\nbestmove '+plan[0]);
}
test('targets separate ordinary and only defences and cap intervention',()=>{
  assert.equal(targets().length,14);
  assert.deepEqual(targets()[7],[402/1679,632/14886,184/750]);
  assert.equal(fitGuard(0.2,0.05),0.75);
  assert.equal(fitGuard(0.05,0.2),0);
  assert.equal(fitGuard(0,0),0);
  assert.throws(()=>fitGuard(NaN,0.1));
  assert.deepEqual(Object.values(tacticalGuards(p)),[1,1,1]);
  for(const {profile} of Object.values(profiles)){
    for(const g of Object.values(tacticalGuards(profile)))assert.ok(g>=0&&g<=1);
  }
});
test('sample is split by source game and starts at full turns',()=>{
  assert.equal(rows.length,10000);
  const ids=new Map();
  for(const {id,fold,moves} of rows){
    assert.notEqual(turn(moves.length-1),turn(moves.length));
    if(ids.has(id))assert.equal(ids.get(id),fold);
    ids.set(id,fold);
  }
});
test('offensive check finds a knight capture independently of defence',()=>{
  const {state}=replay(['b1c3','g8f6','a7a5','c3b5','b8c6']);
  const plan=suggest(state,['e2e3','e3e4'],{...none,offensiveGuard:1});
  validatePlan(state,plan);
  assert.equal(status(afterPlan(state,plan)).winner,1);
  assert.deepEqual(suggest(state,['e2e3','e3e4'],none),['e2e3','e3e4']);
});
test('ordinary guard protects against a double reply and leaves a safe choice alone',()=>{
  const {state}=replay(['e2e4','d7d5','c7c6','f1b5']);
  const bad=['a7a6'];
  assert.equal(defences(state).safe,2);
  assert.deepEqual(suggest(state,bad,{...none,criticalDefensiveGuard:1}),bad);
  const guard={...none,defensiveGuard:1};
  const plan=suggest(state,bad,guard);
  assert.ok(!captureThisTurn(afterPlan(state,plan)));
  assert.deepEqual(suggest(state,plan,guard),plan);
});
test('critical guard counts distinct finished boards, including double turns',()=>{
  for(const double of [false,true]){
    const row=rows.find(r=>r.kind==='only'&&(turn(r.moves.length)===turn(r.moves.length+1))===double);
    const {state}=replay(row.moves);
    assert.equal(kingCapturePlan(state),null);
    const safe=new Set();
    let bad;
    function visit(s,plan){
      for(const m of legal(s)){
        const next=apply(s,m,false),line=[...plan,uci(m)];
        if(next.t===state.t&&!status(next).done)visit(next,line);
        else if(captureThisTurn(next))bad=line;
        else safe.add(analysisTurnKey(state,line));
      }
    }
    visit(state,[]);
    assert.ok(bad);
    assert.equal(safe.size,1);
    assert.deepEqual(suggest(state,bad,{...none,defensiveGuard:1}),bad);
    const guarded=suggest(state,bad,{...none,criticalDefensiveGuard:1});
    assert.ok(safe.has(analysisTurnKey(state,guarded)));
  }
});

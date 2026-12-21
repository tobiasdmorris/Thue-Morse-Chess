import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {fitGuard,targets} from './fit-tactics.mjs';
import {prepareTurn,replay,tacticalGuards} from '../public-engine/transport.mjs';
import {profiles} from '../public-engine/profiles.mjs';
import {legal,apply,uci,kingCapturePlan,status,turn} from '../public-engine/reference.mjs';
import {validatePlan} from '../public-engine/turn-plan.mjs';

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
test('mate ends the turn before the old capture sequence',()=>{
  const line=['b1c3','g8f6','a7a5','c3b5'];
  const {state}=replay(line);
  assert.equal(status(state).winner,1);
  assert.throws(()=>replay([...line,'b8c6']),/Invalid move history/);
});
test('even an unguarded profile rejects an exposed turn',()=>{
  const {state}=replay(['e2e4','d7d5','c7c6','f1b5']);
  assert.throws(()=>suggest(state,['a7a6'],none));
  assert.deepEqual(suggest(state,['c6b5'],none),['c6b5']);
});
test('every generated double turn has a safe finish',()=>{
  const {state}=replay(['e2e4','e7e5','d8h4','a2a3','h4f2']);
  for(const first of legal(state)){
    const next=apply(state,first,false);
    assert.equal(next.t,state.t);
    assert.ok(legal(next).length);
    for(const second of legal(next)){
      const end=apply(next,second,false);
      assert.equal(kingCapturePlan(end),null);
      validatePlan(state,[uci(first),uci(second)]);
    }
  }
});

import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {profiles} from '../public-engine/profiles.mjs';
import {chooseTurn,guardDraw,mateFlags,mateKey} from '../public-engine/transport.mjs';

const report=JSON.parse(readFileSync(new URL('mate-report.json',import.meta.url)));

test('all 14 levels use error targets and retain the calibrated labels',()=>{
  assert.equal(report.games,6500);
  assert.equal(report.labelShift,0);
  assert.equal(report.levels.length,14);
  for(const [i,row] of report.levels.entries()){
    assert.equal(row.level,i+1);
    for(const [k,goal] of row.target.entries()){
      assert.ok(goal>0 && goal<1);
      if(i) assert.ok(report.levels[i-1].target[k]>=goal);
      assert.ok(Math.abs(row.projected[k]-goal)<=Math.abs(row.observed[k]-goal)+0.000002);
    }
  }
});

test('deployed probabilities match the fit for all fourteen profiles',()=>{
  assert.equal(new Set(Object.values(profiles).map(({profile})=>mateKey(profile))).size,14);
  for (const [key,{profile}] of Object.entries(profiles)) {
    const rates=report.correction[mateKey(profile)];
    assert.equal(rates.length,4);
    assert.equal(rates[0]*rates[3],0);
    assert.ok(rates.every(r=>r>=0 && r<=1));
    for (let seed=0;seed<8192;seed++) {
      const flags=rates.reduce((bits,p,k)=>bits | (guardDraw(seed,k===0||k===3)<p ? 1<<k : 0),0);
      assert.equal(mateFlags(profile,seed),flags);
    }
  }
});

test('a guarded beginner uses the full game history and rejects invalid plans',()=>{
  const {profile}=profiles[4];
  const seed=Array.from({length:100},(_,i)=>i).find(s=>mateFlags(profile,s)&1);
  assert.notEqual(seed,undefined);
  const moves=['b1c3','g8f6','b8c6'];
  const engine={
    protectTurn(history,plan,flags) {
      assert.equal(history,'b1c3 g8f6 pass b8c6');
      assert.ok(flags&1);
      return 'c3b5';
    },
    runSearch(){return 'info string bestturn c3b5\nbestmove c3b5';},
    runAnalysis(){throw Error('Unexpected analysis');}
  };
  assert.deepEqual(chooseTurn(engine,moves,profile,seed),['c3b5']);
  assert.throws(()=>chooseTurn({...engine,protectTurn:()=> 'c3c3'},moves,profile,seed),/Illegal/);
});

test('lower-level paired game records agree with the ordering report',async()=>{
  const {summarize}=await import('./verify-mate-order.mjs');
  const report=JSON.parse(readFileSync(new URL('mate-order.json',import.meta.url)));
  const games=readFileSync(new URL('mate-games.jsonl',import.meta.url),'utf8').trim().split(/\r?\n/).map(s=>JSON.parse(s));
  assert.equal(games.length,report.games);
  const rows=summarize(games);
  assert.deepEqual(rows,report.results);
  assert.ok(rows.every(row=>row.ahead));
});

test('middle-level paired results and upper-level bounds use the intended matchups',async()=>{
  const {summarize}=await import('./verify-mate-order.mjs');
  const lower=readFileSync(new URL('mate-games.jsonl',import.meta.url),'utf8').trim().split(/\r?\n/).map(s=>JSON.parse(s));
  const middle=JSON.parse(readFileSync(new URL('mate-middle.json',import.meta.url)));
  assert.equal(middle.records.length,120);
  const results=summarize([...lower,...middle.records],10).slice(7);
  assert.deepEqual(results,middle.results);
  const {bounds}=JSON.parse(readFileSync(new URL('mate-bounds.json',import.meta.url)));
  assert.equal(bounds.length,6);
  for(const [i,row] of bounds.entries()){
    assert.deepEqual(row.pair,[8+i,9+i]);
    assert.equal(row.games,500);
    assert.ok(row.minimum>=0 && row.minimum<=row.maximum && row.maximum<=row.games);
  }
});

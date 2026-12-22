import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {profiles} from '../public-engine/profiles.mjs';
import {chooseTurn,guardDraw,mateFlags,mateKey} from '../public-engine/transport.mjs';

const report=JSON.parse(readFileSync(new URL('mate-report.json',import.meta.url)));

test('calibration keeps upper archived gap estimates within tolerance',()=>{
  assert.equal(report.games,6500);
  assert.equal(report.gaps.length,13);
  for (const {games,before,expectation,archivedSeeds} of report.gaps.slice(7)) {
    assert.equal(games,500);
    for(const [lo,hi] of [expectation,archivedSeeds]) {
      assert.ok(lo<=hi && lo>=150 && hi<=250);
      assert.ok(lo>=before-25.00001 && hi<=before+25.00001);
    }
  }
});

test('deployed probabilities match the fit for all fourteen profiles',()=>{
  assert.equal(new Set(Object.values(profiles).map(({profile})=>mateKey(profile))).size,14);
  for (const [key,{profile}] of Object.entries(profiles)) {
    const rates=key==='14' ? [0,0,0] : report.correction[mateKey(profile)];
    assert.ok(rates.every(r=>r>=0 && r<=1));
    for (let seed=0;seed<8192;seed++) {
      const flags=rates.reduce((bits,p,k)=>bits | (guardDraw(seed,k===0)<p ? 1<<k : 0),0);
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

test('the stronger side scored above 50% in each lower matchup',async()=>{
  const {summarize}=await import('./verify-mate-order.mjs');
  const report=JSON.parse(readFileSync(new URL('mate-order.json',import.meta.url)));
  const games=readFileSync(new URL('mate-games.jsonl',import.meta.url),'utf8').trim().split(/\r?\n/).map(s=>JSON.parse(s));
  assert.equal(games.length,report.games);
  const rows=summarize(games.map((g,i)=>i<336?g:{...g,round:g.round+24}));
  assert.deepEqual(rows,report.results);
  assert.ok(rows.every(row=>row.ahead));
});

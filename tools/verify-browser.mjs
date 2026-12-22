import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {fixtures,position} from './fixtures.mjs';
import {tacticalCases,verifyTactical,afterPlan} from './tactical-tests.mjs';
import {start,status,legal,uci,apply,idx} from './reference.mjs';
import {fen,parsePlan,parseAnalysis,replay,analysisTurnKey} from '../public-engine/transport.mjs';
import {profiles} from '../public-engine/profiles.mjs';
import {chooseTurn,analyzePosition} from '../public-engine/transport.mjs';
// Identical complete-turn correction protocol in the native and browser builds.
const mateCases = [
  ['b1c3 g8f6 pass b8c6','c3b5',8,'a2a3'],
  ['e2e4 a7a6 pass a8a7 c2c3 a7a8','f1b5 d1b3',8,'f1b5 a2a3'],
  ['b1c3 g8f6 pass b8c6','a2a3',1,'c3b5'],
  ['b1c3 g8f6 pass b8c6','c3b5',7,'c3b5'],
  ['e2e4 a7a6 pass a8a7 c2c3 a7a8','b2b3 f1e2',1,'f1b5 d1b3'],
  ['e2e4 a7a6 pass a8a7 c2c3','a7a8',2,'e7e6'],
  ['e2e4 a7a6 pass a8a7 c2c3','a7a8',4,'a7a8'],
  ['h2h3 g7g5 pass f8g7 e2e3 g7f8 g1e2 pass c2c3 f8g7 pass f7f5 e2d4 pass d4c2 g7d4 d1h5','g8h6 h6f7',4,'g8f6 f6h5'],
  ['h2h3 g7g5 pass f8g7 e2e3 g7f8 g1e2 pass c2c3 f8g7 pass f7f5 e2d4 pass d4c2 g7d4 d1h5','g8h6 h6f7',2,'g8h6 h6f7']
];
const levels=Object.values(profiles).map(item=>item.profile);
assert.equal(levels.length,14);
assert.deepEqual(levels.at(-1),{nodes:1048576,depth:20,skill:20,blunder:0,temperature:0,guard:1});
const tests=fixtures().filter(c=>!status(c.state).done);
const tactics=tacticalCases();
const requests=[...tests.map(c=>[fen(c.state),'',1,1,20,true]),...tactics.map(c=>[fen(c.state),'',c.profile.nodes,c.profile.depth,20,false]),['',replay(['b1c3']).tokens.join(' '),32768,20,20,false]];
const fullTurnIndex=requests.length-1;
const skillPosition=replay(['b1c3']);
// Bounded smoke search using each production depth.
for(const p of levels)requests.push(['',skillPosition.tokens.join(' '),Math.min(4096,p.nodes),p.depth,20,false]);
const drawBoundary=position({a1:'K',h8:'k',d2:'P'},4,0,[],98);
const boundaryIndex=requests.length;
requests.push([fen(drawBoundary),'',32768,1,20,false]);
// Check actual engine replay at the turn-based draw boundary, not just the JS oracle.
const drawStart=position({a1:'K',h8:'k',e5:'p',d4:'P'},1,0,[],99);
const drawCases=[
 {history:['h8g7'],done:false},
 {history:['e5d4'],done:false},
 {history:['h8g7','e5d4'],done:false},
 {history:['e5d4','h8g7'],done:false},
 {history:['h8g7','g7h8'],done:true},
];
const drawCaseIndex=requests.length;
for(const c of drawCases){
 c.state=afterPlan(drawStart,c.history);
 const tokens=[c.history[0],'pass',...c.history.slice(1)];
 assert.equal(status(c.state).done,c.done);
 requests.push([fen(drawStart),tokens.join(' '),4096,4,20,false]);
}
// Full-history repetition from the ordinary starting position.
let repeatState=start(),repeatMoves=[];
while(!status(repeatState).done&&repeatState.n<100){
 const white=repeatState.t===1,from=white?(repeatState.b[idx('g1')]==='N'?'g1':'f3'):(repeatState.b[idx('g8')]==='n'?'g8':'f6');
 const to=({g1:'f3',f3:'g1',g8:'f6',f6:'g8'})[from];
 repeatMoves.push(from+to);repeatState=afterPlan(repeatState,[from+to]);
}
assert.match(status(repeatState).text,/threefold repetition/);
const repetitionIndex=requests.length;
requests.push(['',replay(repeatMoves).tokens.join(' '),4096,4,20,false]);
const castleIndex=requests.length;
const castleMate=replay('e2e4 e7e5 b8c6 f1c4 d7d5 e4d5 g1f3 e5e4 f7f5 d5c6 b1c3 e4f3'.split(' '));
requests.push(['',castleMate.tokens.join(' '),4096,4,20,false]);
let outputs;
if(process.argv[2]){
 const input=requests.map(([f,h,n,d,s,p])=>`${n} ${d} ${s} ${+p}\t${f}\t${h}`).join('\n')+'\n';
 const r=spawnSync(process.argv[2],[],{input,encoding:'utf8',timeout:180000,maxBuffer:32*1024*1024});
 if(r.error)throw r.error;if(r.status!==0)throw Error(r.stderr||`Exit ${r.status}`);outputs=r.stdout.split('END_REQUEST').slice(0,-1);
}else{
 const {default:createEngine}=await import('../public-engine/fairy-engine.mjs');
 const engine=await createEngine({wasmBinary:readFileSync(new URL('../public-engine/fairy-engine.wasm',import.meta.url))});
 outputs=requests.map(args=>engine.runSearch(...args));
}
assert.equal(outputs.length,requests.length);
assert.match(outputs[castleIndex],/^bestmove \(none\)/m);
let edges=0;
for(let i=0;i<tests.length;i++){
 const c=tests[i],expected=legal(c.state).map(uci).sort();
 const actual=[...outputs[i].matchAll(/^([a-h][1-8][a-h][1-8][qrbn]?): 1\r?$/gm)].map(m=>m[1]).sort();
 assert.deepEqual(actual,expected,c.name);edges+=actual.length;
}
console.log(`PASS ${tests.length} positions, ${edges} legal moves`);
for(let i=0;i<tactics.length;i++){
 const c=tactics[i],output=outputs[tests.length+i],plan=parsePlan(output,c.state);verifyTactical(c,plan);console.log('PASS',c.name,plan.join(' '));
 if(c.expect==='mate'){
  const analysis=parseAnalysis(output,c.state);
  assert.deepEqual(analysis.score,{type:'mate',value:c.state.t},c.name+' must report mate within the current numbered move');
 }
}
const plan=parsePlan(outputs[fullTurnIndex],replay(['b1c3']).state);assert.equal(plan.length,2);console.log('PASS full history double turn',plan);

function cacheStats(output){
 const stats=output.match(/info string turncache pv (\d+) capture (\d+) legal (\d+) eval (\d+) reversed_geometry (\d+) history_fallbacks (\d+)/);
 assert.ok(stats,'Missing engine turn-cache diagnostics');
 return Object.fromEntries(['pv','capture','legal','eval','reversedGeometry','historyFallbacks'].map((k,i)=>[k,Number(stats[i+1])]));
}
const cached=cacheStats(outputs[fullTurnIndex]);
assert.ok(cached.reversedGeometry>0,'Search must reuse geometrically equivalent reversed turns');
assert.ok(cached.capture+cached.legal+cached.eval>0);
console.log('PASS engine equivalent-turn cache',cached);
const boundaryOutput=outputs[boundaryIndex],boundaryPlan=parsePlan(boundaryOutput,drawBoundary);
assert.equal(afterPlan(drawBoundary,boundaryPlan).half,99);
console.log('PASS quiet defense at 99-turn boundary',boundaryPlan);

for(let i=0;i<drawCases.length;i++){
 const c=drawCases[i],out=outputs[drawCaseIndex+i];
 if(c.done)assert.match(out,/^bestmove \(none\)/m);
 else parsePlan(out,c.state);
 console.log('PASS completed-turn draw clock',c.history.join(' '),c.state.half,c.done?'draw':'ongoing');
}
assert.match(outputs[repetitionIndex],/^bestmove \(none\)/m);
console.log('PASS completed-turn threefold repetition',repeatMoves.length,'real plies');

for(let i=0;i<levels.length;i++){
  const output=outputs[fullTurnIndex+1+i];
  const plan=parsePlan(output,skillPosition.state);
  assert.equal(plan.length,2);
  console.log('PASS level',i+1,plan.join(' '));
}
if(!process.argv[2]){
  const {default:createEngine}=await import('../public-engine/fairy-engine.mjs');
  const wasm=await createEngine({wasmBinary:readFileSync(new URL('../public-engine/fairy-engine.wasm',import.meta.url))});
  for (const [history,plan,flags,expected] of mateCases)
    assert.equal(wasm.protectTurn(history,plan,flags),expected);
  for(const p of levels)assert.equal(chooseTurn(wasm,['b1c3'],p,12345).length,2);
}

// Exercise the analysis parser on the actual compiled engine's search output.
const analysis=parseAnalysis(outputs[fullTurnIndex],skillPosition.state);
assert.equal(analysis.moves.length,2);assert.ok(analysis.score&&Number.isFinite(analysis.score.value));
assert.ok(analysis.depth>0);assert.ok(analysis.pv.length>0);
console.log('PASS analysis score and legal principal variation',analysis.score,analysis.pv.join(' '));


// Real MultiPV test through the native harness or compiled WASM binding.
let multiOutput, resetOutput;
if(process.argv[2]){
 const input=`131072 20 20 0 6\t\t${skillPosition.tokens.join(' ')}\n32768 20 20 0\t\t${skillPosition.tokens.join(' ')}\n`;
 const r=spawnSync(process.argv[2],[],{input,encoding:'utf8',timeout:180000,maxBuffer:8*1024*1024});
 if(r.error)throw r.error;if(r.status!==0)throw Error(r.stderr||`Exit ${r.status}`);
 [multiOutput,resetOutput]=r.stdout.split('END_REQUEST');
}else{
 const {default:createEngine}=await import('../public-engine/fairy-engine.mjs');
 const engine=await createEngine({wasmBinary:readFileSync(new URL('../public-engine/fairy-engine.wasm',import.meta.url))});
 multiOutput=engine.runAnalysis('',skillPosition.tokens.join(' '),131072,20,6);
 let lastDepth=0;
 const live=analyzePosition(engine,['b1c3'],131072,5,undefined,batch=>{
   assert.ok(batch.depth>lastDepth);
   assert.ok(batch.lines.every(line=>line.depth===batch.depth));
   const turns=batch.lines.map(line=>analysisTurnKey(skillPosition.state,line.pv));
   assert.ok(turns.every(Boolean));
   assert.equal(new Set(turns).size,turns.length);
   lastDepth=batch.depth;
 });
 assert.ok(lastDepth>0,'Expected live results before the search returned');
 assert.equal(live.depth,lastDepth);
 assert.equal(live.lines.length,5);
 assert.equal(live.moves.length,2);
 console.log('PASS live analysis and five distinct double turns');
 assert.equal(engine.configureAnalysis(2,32,1000),false);
 assert.equal(engine.configureAnalysis(1,32,1000),true);
 const timed=analyzePosition(engine,[],0,3);
 assert.ok(timed.elapsed>0 && timed.lines.length>0);
 console.log('PASS timed analysis',timed.elapsed,'ms');
 resetOutput=engine.runSearch('',skillPosition.tokens.join(' '),32768,20,20,false);
}
const multi=parseAnalysis(multiOutput,skillPosition.state,3);
assert.equal(multi.lines.length,3);const keys=multi.lines.map(x=>analysisTurnKey(skillPosition.state,x.pv));
assert.ok(keys.every(Boolean));assert.equal(new Set(keys).size,3);
assert.ok(multi.lines.every(x=>x.depth===multi.depth&&Number.isFinite(x.score.value)&&x.pv.length>0));
assert.equal(parsePlan(resetOutput,skillPosition.state).length,2);
assert.doesNotMatch(resetOutput,/\bmultipv [2-9]\b/);
console.log('PASS MultiPV',multi.lines.map(x=>[x.score.value,x.pv.join(' ')]),'and gameplay reset');

if (process.argv[2]) {
  const input=mateCases.map(([h,p,f])=>'protect '+f+'\t'+h+'\t'+p+'\n').join('');
  const run=spawnSync(process.argv[2],[],{input,encoding:'utf8',timeout:30000});
  assert.equal(run.status,0,run.stderr);
  assert.deepEqual([...run.stdout.matchAll(/^plan (.+)$/gm)].map(m=>m[1]),mateCases.map(c=>c[3]));
}
console.log('PASS complete-turn mate, ordinary and unique defences');

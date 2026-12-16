import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {fixtures} from './fixtures.mjs';
import {tacticalCases,verifyTactical} from './tactical-tests.mjs';
import {start,status,legal,uci} from './reference.mjs';
import {fen,parsePlan,replay} from '../public-engine/transport.mjs';
const tests=fixtures().filter(c=>!status(c.state).done);
const tactics=tacticalCases();
const requests=[...tests.map(c=>[fen(c.state),'',1,1,20,true]),...tactics.map(c=>[fen(c.state),'',c.profile.nodes,c.profile.depth,20,false]),['',replay(['b1c3']).tokens.join(' '),32768,20,20,false]];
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
let edges=0;
for(let i=0;i<tests.length;i++){
 const c=tests[i],expected=legal(c.state).map(uci).sort();
 const actual=[...outputs[i].matchAll(/^([a-h][1-8][a-h][1-8][qrbn]?): 1\r?$/gm)].map(m=>m[1]).sort();
 assert.deepEqual(actual,expected,c.name);edges+=actual.length;
}
console.log(`PASS ${tests.length} positions, ${edges} legal moves`);
for(let i=0;i<tactics.length;i++){
 const c=tactics[i],plan=parsePlan(outputs[tests.length+i],c.state);verifyTactical(c,plan);console.log('PASS',c.name,plan.join(' '));
}
const plan=parsePlan(outputs.at(-1),replay(['b1c3']).state);assert.equal(plan.length,2);console.log('PASS full history double turn',plan);

import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fixtures} from './fixtures.mjs';
import {candidates} from './profiles.mjs';
import {legal,status,apply,uci} from './reference.mjs';
import {pack,decode} from '../public-engine/protocol.mjs';
const file=new URL('../engine-vectors.json',import.meta.url);
const proofFile=new URL('../native-build-proof.json',import.meta.url);
const sha=x=>createHash('sha256').update(x).digest('hex');
function validate(s,plan){const side=s.t;if(status(s).done){if(plan.length)throw Error('Terminal move');return;}if(!plan.length)throw Error('Empty turn');for(const u of plan){if(s.t!==side||status(s).done)throw Error('Overlong turn');const m=legal(s).find(m=>uci(m)===u);if(!m)throw Error('Illegal move '+u);s=apply(s,m,false);}if(s.t===side&&!status(s).done)throw Error('Incomplete turn');}
function cases(){const all=fixtures(0);const result=[];for(let i=0;i<all.length;i++){const {name,state}=all[i];for(const j of [0,9,17,23])result.push({name:`${name} / ${j}`,state,profile:candidates[j],seed:(i*137+j*19)>>>0});}for(const j of [27,30,33,34]){const {state}=all.find(x=>x.name==='king capture while checked');result.push({name:`high-budget capture / ${j}`,state,profile:candidates[j],seed:4242});}return result;}
function runNative(binary,cases,webTransport=false){const args=webTransport?[]:['--thue-morse'];const input=cases.map(c=>(webTransport?'':'choose-turn ')+pack(c.state,c.profile,c.seed)).join('\n')+'\n';const result=spawnSync(binary,args,{input,encoding:'utf8',maxBuffer:16*1024*1024,timeout:180000,windowsHide:true});if(result.error||result.status!==0)throw result.error??Error(result.stderr||'Native engine failed');const lines=result.stdout.trimEnd().split(/\r?\n/);if(lines.length!==cases.length)throw Error(`Expected ${cases.length} replies; got ${lines.length}`);return lines.map((line,i)=>{const plan=decode(line);validate(cases[i].state,plan);return plan;});}
const [mode,binary]=process.argv.slice(2);
if(mode==='generate'){const data=cases();const plans=runNative(binary,data);writeFileSync(file,JSON.stringify(data.map((c,i)=>({...c,moves:plans[i]}))));console.log(`Generated ${data.length} native turn vectors`);}
else {const raw=readFileSync(file),vectors=JSON.parse(raw);let plans;if(mode==='native-proof'||mode==='native-web-test'){plans=runNative(binary,vectors,mode==='native-web-test');}else if(mode==='wasm-test'){const {default:createEngine}=await import('../public-engine/fairy-engine.mjs');const module=await createEngine({wasmBinary:readFileSync(new URL('../public-engine/fairy-engine.wasm',import.meta.url))});plans=vectors.map(c=>decode(module.chooseTurn(pack(c.state,c.profile,c.seed))));}else throw Error('Use native-proof <stockfish.exe>, native-web-test <transport>, wasm-test or generate <native binary>.');
for(let i=0;i<vectors.length;i++){validate(vectors[i].state,plans[i]);if(JSON.stringify(plans[i])!==JSON.stringify(vectors[i].moves))throw Error(`Search mismatch: ${vectors[i].name}, expected ${vectors[i].moves}, got ${plans[i]}`);}console.log(`${vectors.length} exact turn vectors passed`);
if(mode==='native-proof')writeFileSync(proofFile,JSON.stringify({version:1,binarySha256:sha(readFileSync(binary)),vectorsSha256:sha(raw)},null,2)+'\n');}

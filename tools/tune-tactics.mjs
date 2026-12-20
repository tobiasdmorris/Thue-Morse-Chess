import {Worker} from 'node:worker_threads';
import {readFileSync,writeFileSync,appendFileSync,existsSync,mkdirSync,truncateSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {parseArgs} from 'node:util';
import {createHash} from 'node:crypto';
import {profiles} from '../public-engine/profiles.mjs';
const {values:o}=parseArgs({options:{
  workers:{type:'string',default:'4'},seeds:{type:'string',default:'3'},
  positions:{type:'string',default:'10000'},out:{type:'string',default:'fairy-tuning-awareness'},
  verify:{type:'boolean'},levels:{type:'string',default:'1-13'}
}});
const workers=Number(o.workers),seeds=Number(o.seeds),n=Number(o.positions);
if(!o.levels.split(',').every(part=>{
  if(!/^\d+(-\d+)?$/.test(part))return false;
  const [a,b=a]=part.split('-').map(Number);
  return a>=1&&a<=b&&b<=14;
}))throw Error('Use levels from 1 to 14, for example --levels 1-7,9');
const levels=Object.keys(profiles).map(Number).filter(i=>o.levels.split(',').some(x=>{
  const [lo,hi=lo]=x.split('-').map(Number);return i>=lo&&i<=hi;
}));
if(!levels.length||![workers,seeds,n].every(x=>Number.isSafeInteger(x)&&x>0)||workers>64||n>10000)throw Error('Invalid run parameters');
const pool=JSON.parse(gunzipSync(readFileSync('tools/tactical-cases.json.gz')));
const rows=[];
for(const kind of ['only','win','threat','other','quiet']){
  const group=pool.filter(r=>r.kind===kind);
  rows.push(...group.slice(0,Math.ceil(group.length*n/10000)));
}
if(pool.length!==10000)throw Error('Unexpected tactical sample size');
const selected=rows.filter(r=>!o.verify||!r.fold);
const dir=o.out;
if(!existsSync('public-engine/fairy-engine.wasm')||!existsSync('public-engine/fairy-engine.mjs'))
  throw Error('Install both single-threaded engine files under public-engine before calibrating.');
mkdirSync(dir,{recursive:true});
const file=dir+'/samples.jsonl';
const digest=createHash('sha256').update(JSON.stringify([seeds,levels,!!o.verify]));
for(const f of ['tools/fit-tactics.mjs','tools/chesscom-mate-rates.csv','tools/tactical-worker.mjs','tools/tune-tactics.mjs','tools/tactical-cases.json.gz','tools/tactical-tests.mjs','tools/reference.mjs',...['reference.mjs','turn-plan.mjs','profiles.mjs','transport.mjs','fairy-engine.mjs','fairy-engine.wasm'].map(x=>'public-engine/'+x)])
  digest.update(readFileSync(f));
const signature=digest.digest('hex');
const config=dir+'/run.txt';
if(existsSync(config)&&readFileSync(config,'utf8')!==signature)throw Error('Engine, code or settings changed. Use another --out.');
writeFileSync(config,signature);
const key=r=>r.id+'/'+r.kind;
const done=new Map();
if(existsSync(file)){
  const bytes=readFileSync(file);
  const end=bytes.lastIndexOf(10)+1;
  if(end<bytes.length)truncateSync(file,end);
  for(const line of bytes.subarray(0,end).toString().split('\n').filter(Boolean)){
    const block=JSON.parse(line);done.set(key(block[0]),block);
  }
}
const jobs=selected.filter(r=>!done.has(key(r)));
let index=0;
console.log(selected.length,'positions;',jobs.length,'remaining');
function run(){
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('./tactical-worker.mjs',import.meta.url));
    worker.on('error',reject);
    function next(){
      if(index>=jobs.length){worker.terminate();resolve();return;}
      worker.postMessage({row:jobs[index++],levels,seeds,verify:o.verify});
    }
    worker.on('message',block=>{
      appendFileSync(file,JSON.stringify(block)+'\n');
      done.set(key(block[0]),block);
      if(done.size%25===0)console.log(done.size,'saved');
      next();
    });
    next();
  });
}
await Promise.all(Array.from({length:Math.min(workers,jobs.length)},run));
const samples=selected.flatMap(r=>done.get(key(r)));
const {summarise}=await import('./fit-tactics.mjs');
summarise(samples,seeds,levels,dir,o.verify);

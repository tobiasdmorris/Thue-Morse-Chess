import { readFileSync, writeFileSync, renameSync, existsSync } from 'node:fs';
import { Worker } from 'node:worker_threads';
import { parseArgs } from 'node:util';
import { anchor, anchorIndex, candidates, order, referenceFor, fingerprint, seedFor, estimate, bestAttempt, nextCandidate, assignProfiles } from './calibration-core.mjs';

const {values,positionals}=parseArgs({allowPositionals:true,options:{'tune-pairs':{type:'string',default:'12'},'workers':{type:'string',default:'2'},'attempts':{type:'string',default:'7'},'tolerance':{type:'string',default:'100'},'publish-only':{type:'boolean',default:false}}});
function integer(value,min,max){const n=Number(value);if(!Number.isSafeInteger(n)||n<min||n>max)throw Error(`Expected an integer in ${min}–${max}: ${value}`);return n;}
if(positionals.length>1)throw Error('Usage: node calibrate.mjs [validation pairs] [--tune-pairs 12] [--workers 2] [--attempts 7] [--tolerance 100] [--publish-only]');
const options={validationPairs:integer(positionals[0]??50,1,10000),tunePairs:integer(values['tune-pairs'],1,10000),attempts:integer(values.attempts,1,candidates.length),tolerance:integer(values.tolerance,1,1000)};
const workerCount=integer(values.workers,1,64);
const progressPath=new URL('./calibration-progress.json',import.meta.url),ratingsPath=new URL('./ratings.json',import.meta.url);
const retryableFileErrors=new Set(['EPERM','EACCES','EBUSY']);
const retrySignal=new Int32Array(new SharedArrayBuffer(4));
function retryFileOperation(operation,description){
  const deadline=Date.now()+60000;
  let delay=100, warned=false;
  for(;;){
    try{return operation();}
    catch(error){
      if(!retryableFileErrors.has(error.code)||Date.now()>=deadline)throw error;
      if(!warned){console.warn(`${description}: file temporarily locked; retrying for up to 60 seconds.`);warned=true;}
      Atomics.wait(retrySignal,0,0,Math.min(delay,Math.max(0,deadline-Date.now())));
      delay=Math.min(delay*2,1000);
    }
  }
}
function atomic(path,data){
  const tmp=new URL(path.href+'.tmp'),json=JSON.stringify(data,null,2);
  retryFileOperation(()=>writeFileSync(tmp,json),`Writing ${tmp.pathname}`);
  retryFileOperation(()=>renameSync(tmp,path),`Replacing ${path.pathname}`);
}
const base={index:anchorIndex,profile:candidates[anchorIndex],estimated:anchor,se:0,withinTolerance:true,reference:null};
let state={version:1,fingerprint,options,profiles:{[anchor]:base},work:{}};
if(values['publish-only']&&!existsSync(progressPath))throw Error('No calibration-progress.json to publish.');
if(existsSync(progressPath)){
  const old=JSON.parse(readFileSync(progressPath,'utf8'));
  if(old.version!==1||old.fingerprint!==fingerprint||JSON.stringify(old.options)!==JSON.stringify(options))throw Error('Checkpoint differs in engine or settings. Resume with identical options (workers may change), or archive calibration-progress.json to start a new run.');
  state=old;
}
const save=()=>atomic(progressPath,state);
save();
async function collect(pairs,count,reference,candidate,id,label){
  if(pairs.filter(Boolean).length>=count)return;
  const missing=Array.from({length:count},(_,i)=>i).filter(i=>!pairs[i]);
  const workers=[];
  try{
    await Promise.all(Array.from({length:Math.min(workerCount,missing.length)},()=>new Promise((resolve,reject)=>{
      const worker=new Worker(new URL('./calibration-worker.mjs',import.meta.url));workers.push(worker);
      function dispatch(){const index=missing.shift();if(index===undefined){resolve();return;}worker.postMessage({index,reference,candidate,seed:seedFor(id,index)});}
      worker.on('error',reject);worker.on('exit',code=>{if(code!==0)reject(Error('Worker exited: '+code));});
      worker.on('message',({index,pair,error})=>{
        if(error){reject(Error(error));return;}
        try{pairs[index]=pair;save();console.log(`${label}: ${pairs.filter(Boolean).length}/${count} pairs`);dispatch();}
        catch(error){reject(error);}
      });dispatch();
    })));
  }finally{await Promise.all(workers.map(w=>w.terminate()));}
}
// Old checkpoints used the immediately preceding target as a reference.
// Preserve that reference when resuming an unfinished trial.
const assigned=()=>assignProfiles(state.profiles,options.tolerance);
console.log(`Fixed targets 100–3100; reference ${anchor}; ${workerCount} workers.`);
if(!values['publish-only'])for(const target of order){
  if(state.profiles[target])continue;
  const existing=state.work[target];
  if(!existing&&assigned()[target]){console.log(`${target}: already covered by another validated profile.`);continue;}
  const ref=existing?.reference??(existing?referenceFor(target):Number(Object.keys(state.profiles).sort((a,b)=>Math.abs(state.profiles[a].estimated-target)-Math.abs(state.profiles[b].estimated-target))[0]));
  const reference=state.profiles[ref];
  if(!reference)throw Error(`Missing reference ${ref} for ${target}; checkpoint cannot safely resume.`);
  const work=state.work[target]??={attempts:[],validation:[],reference:ref};
  work.reference=ref;
  // Search the entire appropriate side of the ladder, even if the last
  // measured profile overshot its intended rating.
  const min=target<anchor?0:anchorIndex+1;
  const max=target<anchor?anchorIndex-1:candidates.length-1;
  save();
  for(let a=0;!work.validation.some(Boolean)&&a<options.attempts;a++){
    let attempt=work.attempts[a];
    if(!attempt){
      const previous=work.attempts;
      if(previous.length&&Math.abs(reference.estimated+estimate(bestAttempt(previous,target,reference.estimated).pairs).delta-target)<=options.tolerance/2)break;
      const excluded=new Set([reference.index,...Object.values(state.profiles).map(p=>p.index)]);
      const index=nextCandidate(previous,target,reference.estimated,min,max,reference.index+(target<reference.estimated?-3:3),[...excluded]);
      if(index===null)break;
      attempt={index,pairs:[]};work.attempts.push(attempt);save();
    }
    const candidate=candidates[attempt.index];
    await collect(attempt.pairs,options.tunePairs,reference.profile,candidate,`tune:${target}:${ref}:${attempt.index}`,`${target} vs ${ref}, candidate ${attempt.index}`);
    console.log(`  Tuning estimate: ${Math.round(reference.estimated+estimate(attempt.pairs).delta)} Elo`);
  }
  if(!work.attempts.length){console.log(`${target}: no untested candidate profiles remain.`);continue;}
  const best=bestAttempt(work.attempts,target,reference.estimated),candidate=candidates[best.index];
  await collect(work.validation,options.validationPairs,reference.profile,candidate,`validate:${target}:${ref}:${best.index}`,`${target} validation`);
  const result=estimate(work.validation),estimated=reference.estimated+result.delta,se=Math.hypot(reference.se,result.se);
  const withinTolerance=Math.abs(estimated-target)<=options.tolerance;
  state.profiles[target]={index:best.index,profile:candidate,estimated,se,withinTolerance,reference:ref,validation:result};save();
  console.log(`${target} target: estimated ${Math.round(estimated)} (approx. 95% interval ${Math.round(estimated-1.96*se)}–${Math.round(estimated+1.96*se)}); ${withinTolerance?'within tolerance':'MISSED TARGET'}; ${result.capped} capped draws`);
}
const published={version:4,rulesVersion:'turn-king-capture-3',anchor,fingerprint,tolerance:options.tolerance,profiles:assigned()};
atomic(ratingsPath,published);
console.table(Object.entries(published.profiles).map(([target,p])=>({target,originalTarget:p.originalTarget??anchor,estimated:Math.round(p.estimated),nodes:p.profile.nodes,noise:p.profile.noise,blunder:p.profile.blunder,withinTolerance:p.withinTolerance})));
const available=Object.keys(published.profiles).map(Number);
console.log(`Unavailable targets: ${order.filter(t=>!published.profiles[t]).sort((a,b)=>a-b).join(', ')||'none'}.`);
console.log(`Published ratings.json: ${Math.min(...available)}–${Math.max(...available)} Elo (${available.length} settings). Keep calibration-progress.json private.`);

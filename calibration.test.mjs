import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, cpSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { spawnSync } from 'node:child_process';
import { createContext, runInContext } from 'node:vm';
import { anchor, anchorIndex, candidates, targets, order, referenceFor, estimate, nextCandidate, bestAttempt, seedFor, assignProfiles } from './calibration-core.mjs';

const pair=(a,b)=>[{score:a,capped:false},{score:b,capped:false}];
test('reference and fixed target ladder; tuning chooses closest observed strength',()=>{
  assert.equal(anchor,1100);assert.equal(candidates[anchorIndex].nodes,512);
  assert.equal(targets.length,16);assert.equal(order.length,15);
  assert.deepEqual(order.slice(0,5),[900,700,500,300,100]);assert.equal(referenceFor(1300),1100);
  const sample=[pair(1,1),pair(1,0),pair(1,1),pair(0,0)];
  assert.ok(estimate(sample).delta>0);assert.equal(estimate([pair(1,0)]).delta,0);
  assert.equal(nextCandidate([],1300,1100,23,39,25),25);
  const trials=[{index:25,pairs:[pair(1,0)]},{index:30,pairs:Array(5).fill(pair(1,1))}];
  assert.equal(nextCandidate(trials,1300,1100,23,39,25),27);
  assert.equal(bestAttempt(trials,1100,1100).index,25);
  assert.notEqual(seedFor('tune',0),seedFor('validate',0));
});
test('real worker plays a paired match with the bundled engine',async()=>{
  const worker=new Worker(new URL('./calibration-worker.mjs',import.meta.url));
  try{
    const result=await new Promise((resolve,reject)=>{worker.once('error',reject);worker.once('message',resolve);worker.postMessage({index:0,reference:candidates[0],candidate:candidates[1],seed:123});});
    assert.ok(!result.error,result.error);assert.equal(result.pair.length,2);assert.ok(result.pair.every(g=>[0,.5,1].includes(g.score)&&typeof g.capped==='boolean'));
  }finally{await worker.terminate();}
});
test('published profiles are loaded directly, with legacy fallback and validation',()=>{
  const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
  const js=html.split('<script>')[1].split('</script>')[0];
  const c=createContext({});runInContext(js.split('// UI')[0]+js.slice(js.indexOf('// Published ratings only.'),js.indexOf('// Server-authoritative online play.')),c);
  const data={version:3,anchor,profiles:Object.fromEntries(targets.map((t,i)=>[t,{profile:candidates[i],estimated:t,withinTolerance:true}]))};
  c.data=data;assert.equal(runInContext('validPublished(data)',c),true);
  runInContext('publishedProfiles=validatedProfiles(data)',c);
  assert.deepEqual(JSON.parse(runInContext('JSON.stringify(profileForElo(3100))',c)),candidates[15]);
  assert.equal(runInContext('profileForElo(200)',c),null);
  assert.equal(runInContext('validPublished({...data,anchor:1500})',c),false);
  assert.equal(runInContext('validPublished({...data,profiles:{}})',c),false);
});
test('calibration CLI continues past missed targets and resumes checkpoint (synthetic match scores)',()=>{
  const folder=mkdtempSync(join(tmpdir(),'tm-calibration-'));
  try{
    for(const name of ['index.html','calibrate.mjs','calibration-core.mjs'])cpSync(fileURLToPath(new URL('./'+name,import.meta.url)),join(folder,name));
    writeFileSync(join(folder,'calibration-worker.mjs'),`import {parentPort} from 'node:worker_threads';parentPort.on('message',({index,reference,candidate})=>{const score=reference.nodes===512?(candidate.nodes<512?0:1):.5;parentPort.postMessage({index,pair:[{score,capped:false},{score,capped:false}]});});`);
    const args=['calibrate.mjs','1','--tune-pairs','1','--attempts','1','--workers','1'];
    const invoke=()=>spawnSync(process.execPath,args,{cwd:folder,encoding:'utf8',timeout:30000});
    const first=invoke();assert.equal(first.status,0,first.stderr);const path=join(folder,'ratings.json');const json=readFileSync(path,'utf8');const data=JSON.parse(json);
    assert.equal(data.version,4);assert.equal(data.anchor,1100);assert.deepEqual(Object.keys(data.profiles).map(Number),[900,1100,1300]);const checkpoint=JSON.parse(readFileSync(join(folder,'calibration-progress.json'),'utf8'));assert.equal(checkpoint.profiles[700].withinTolerance,false);assert.equal(checkpoint.profiles[1500].withinTolerance,false);assert.ok(checkpoint.profiles[3100]);assert.ok(!first.stdout.includes('outside the validated range'));
    const second=invoke();assert.equal(second.status,0,second.stderr);assert.equal(readFileSync(path,'utf8'),json);assert.ok(!second.stdout.includes('1/1 pairs'));
    const publish=spawnSync(process.execPath,[...args,'--publish-only'],{cwd:folder,encoding:'utf8',timeout:30000});assert.equal(publish.status,0,publish.stderr);assert.equal(readFileSync(path,'utf8'),json);assert.ok(!publish.stdout.includes('1/1 pairs'));
  }finally{rmSync(folder,{recursive:true,force:true});}
});

test('browser hides unvalidated tails of old and new fixed-target files',()=>{
  const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
  const js=html.split('<script>')[1].split('</script>')[0];
  const elements=new Map();
  const get=id=>{if(!elements.has(id))elements.set(id,{setAttribute(name,value){this[name]=value;}});return elements.get(id);};
  const c=createContext({$:get});
  runInContext(js.split('// UI')[0]+js.slice(js.indexOf('// Published ratings only.'),js.indexOf('// Server-authoritative online play.')),c);
  c.data={version:3,anchor,profiles:Object.fromEntries(targets.map((t,i)=>[t,{profile:candidates[i],estimated:t,withinTolerance:![500,2300].includes(t)}]))};
  runInContext('preferredStrength=3100;publishedProfiles=validatedProfiles(data);updateStrengthOptions(getRatings())',c);
  assert.equal(runInContext('strengthTargets.join()',c),'700,900,1100,1300,1500,1700,1900,2100');
  assert.equal(get('strength').max,'7');
  assert.equal(get('strength').value,'7');
  assert.equal(runInContext('selectedStrength()',c),2100);
  assert.equal(runInContext('profileForElo(3100)',c),null);
  assert.equal(runInContext('profileForElo(100)',c),null);
  c.data={version:3,anchor,profiles:{1100:{profile:candidates[anchorIndex],estimated:1100,withinTolerance:true}}};
  assert.equal(runInContext('validPublished(data)',c),true);
  runInContext('publishedProfiles=validatedProfiles(data);updateStrengthOptions(getRatings())',c);
  assert.equal(get('strength').value,'0');
  assert.equal(get('strength').disabled,true);
  assert.equal(get('strengthValue').textContent,'Level 1');
  assert.equal(runInContext('selectedStrength()',c),1100);
});

test('reassign independent estimates to nearest fixed label without filling unmeasured gaps',()=>{
  const result=(index,estimated,se=100)=>({index,profile:candidates[index],estimated,se,withinTolerance:false,validation:{games:20}});
  const results={1100:{...result(anchorIndex,1100,0),withinTolerance:true},1500:result(25,1705),1700:result(27,1844),2100:result(28,1709,150),2300:result(29,3400)};
  const assigned=assignProfiles(results,100);
  assert.deepEqual(Object.keys(assigned).map(Number),[1100,1700,1900]);
  assert.equal(assigned[1700].originalTarget,1500);assert.equal(assigned[1900].originalTarget,1700);
  assert.equal(assigned[1700].withinTolerance,true);
  const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
  const js=html.split('<script>')[1].split('</script>')[0];
  const c=createContext({data:{version:4,anchor,profiles:assigned}});
  runInContext(js.split('// UI')[0]+js.slice(js.indexOf('// Published ratings only.'),js.indexOf('// Server-authoritative online play.')),c);
  assert.equal(runInContext('validPublished(data)',c),true);
  assert.equal(runInContext('Object.keys(validatedProfiles(data)).join()' ,c),'1100,1700,1900');
});


test('strength slider skips gaps, preserves choice, and handles no ratings',()=>{
  const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
  const js=html.split('<script>')[1].split('</script>')[0];
  const elements=new Map();
  const get=id=>{if(!elements.has(id))elements.set(id,{setAttribute(name,value){this[name]=value;}});return elements.get(id);};
  const c=createContext({$:get});
  runInContext(js.split('// UI')[0]+js.slice(js.indexOf('// Published ratings only.'),js.indexOf('// Server-authoritative online play.')),c);
  runInContext('updateStrengthOptions(null)',c);
  assert.equal(get('strength').disabled,true);
  assert.equal(runInContext('selectedStrength()',c),null);
  runInContext('updateStrengthOptions({1100:{},1700:{},1900:{}})',c);
  assert.equal(get('strength').max,'2');
  assert.equal(get('strengthMin').textContent,'Level 1');
  assert.equal(get('strengthMax').textContent,'Level 3');
  assert.equal(get('strength').value,'1');
  assert.equal(get('strengthValue').textContent,'Level 2');
  get('strength').value='2';runInContext('updateStrengthLabel()',c);
  assert.equal(get('strength')['aria-valuetext'],'Level 3');
  runInContext('updateStrengthOptions({1100:{},1700:{},1900:{}})',c);
  assert.equal(runInContext('selectedStrength()',c),1900);
  get('strength').value='0';runInContext('updateStrengthLabel()',c);
  assert.equal(runInContext('selectedStrength()',c),1100);
});

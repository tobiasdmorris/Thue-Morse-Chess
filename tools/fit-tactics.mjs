import {readFileSync,writeFileSync} from 'node:fs';
import {profiles} from '../public-engine/profiles.mjs';
import {profileKey,tacticalGuards} from '../public-engine/transport.mjs';

export function targets(){
  const [header,...data]=readFileSync('tools/chesscom-mate-rates.csv','utf8').trim().split(/\r?\n/);
  const names=header.split(',');
  const rows=data.map(line=>Object.fromEntries(line.split(',').map((x,i)=>[names[i],Number(x)])));
  return rows.map((r,i)=>{
    if(r.rating!==200*(i+1))throw Error('Rating order changed');
    // The overall avoidable denominator already includes only-defence cases.
    const ordinary=(r.allowed-r.only_failed)/(r.avoidable-r.only);
    const win=i===9||i===10?(rows[9].misses+rows[10].misses)/(rows[9].opportunities+rows[10].opportunities):r.misses/r.opportunities;
    return [win,ordinary,r.only_failed/r.only];
  });
}
export function fitGuard(rate,target){
  if(!Number.isFinite(rate)||!Number.isFinite(target)||rate<0||rate>1||target<0||target>1)
    throw Error('Invalid error rate');
  return rate<=target?0:1-target/rate;
}
const groups=[['win'],['threat','other'],['only']];
const names=['win','ordinary','only'];
const round=x=>x===null?null:+x.toFixed(6);
export function summarise(samples,seeds,levels,dir,verify){
  const goals=targets(),table={},report=[];
  for(const level of levels){
    const p=profiles[level].profile;
    const current=Object.values(tacticalGuards(p));
    const results=samples.filter(s=>s.level===level);
    const guards=[];
    for(const [i,kinds] of groups.entries()){
      const cases=results.filter(r=>kinds.includes(r.kind));
      const train=cases.filter(r=>r.fold!==0),test=cases.filter(r=>r.fold===0);
      const rate=(set,guard=0)=>set.length?set.reduce((sum,r)=>sum+r.errors.filter(x=>x>=guard).length,0)/(set.length*seeds):null;
      const baseline=rate(train),target=goals[level-1][i];
      const sparse=train.length<15||test.length<2;
      const guard=verify||sparse||level===14?current[i]:round(fitGuard(baseline,target));
      guards.push(guard);
      report.push({level,category:names[i],target:round(target),train:train.length,test:test.length,
        baseline:round(baseline),guard,heldOut:round(rate(test,verify?0:guard)),
        status:verify?'replayed':level===14?'unrestricted':sparse?'insufficient data':baseline<=target?'already at or below target':'fitted'});
    }
    if(level!==14)table[profileKey(p)]=guards;
  }
  writeFileSync(dir+'/report.json',JSON.stringify({seeds,verify:!!verify,report},null,2));
  console.table(report);
  if(verify)return;
  const source=readFileSync('public-engine/transport.mjs','utf8');
  const pattern=/\/\* tactical-fit \*\/[\s\S]*?\/\* end-fit \*\//;
  if(!pattern.test(source))throw Error('Missing guard table');
  writeFileSync(dir+'/transport.mjs',source.replace(pattern,'/* tactical-fit */ '+JSON.stringify(table,null,2)+' /* end-fit */'));
}

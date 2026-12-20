import {readFileSync,writeFileSync} from 'node:fs';
import {targets} from './fit-tactics.mjs';
import {profiles} from '../public-engine/profiles.mjs';
import {tacticalGuards} from '../public-engine/transport.mjs';

const runs=process.argv.slice(2);
if(!runs.length)throw Error('Pass the completed baseline directories, with overrides last');
const rows=new Map(),replays=new Map();
for(const dir of runs){
  const {seeds,verify}=JSON.parse(readFileSync(dir+'/report.json','utf8'));

  const data=readFileSync(dir+'/samples.jsonl','utf8').trim().split('\n').flatMap(x=>JSON.parse(x));
  for(const level of new Set(data.map(r=>r.level))) (verify?replays:rows).set(level,{seeds,data:data.filter(r=>r.level===level)});
}
const headers=['level','nominal_rating','category','target_pct','guard_pct','train_positions','baseline_train_pct','test_positions','seeds','baseline_test_errors','projected_test_errors','projected_test_pct','replay_errors','replay_pct','status'];
const result=[headers];
const goals=targets();
for(const [level,{seeds,data}] of rows){
  const guards=Object.values(tacticalGuards(profiles[level].profile));
  for(const [k,kinds] of [['win'],['other','threat'],['only'],['quiet']].entries()){
    const group=data.filter(r=>kinds.includes(r.kind));
    const train=group.filter(r=>r.fold),test=group.filter(r=>!r.fold);
    const target=goals[level-1][k], guard=guards[k]??0;
    const errors=(set,g=0)=>set.reduce((sum,r)=>sum+r.errors.filter(x=>x>=g).length,0);
    const baseline=errors(train)/(seeds*train.length);
    const post=errors(test,guard);
    const replay=replays.get(level);
    const checked=replay?.data.filter(r=>kinds.includes(r.kind));
    const ids=set=>set.map(r=>r.id+'/'+r.kind).sort().join(',');
    if(replay&&(ids(test)!==ids(checked)||replay.seeds!==seeds))
      throw Error('Mismatched verification cases for level '+level);
    const measured=checked?errors(checked):NaN;
    const pct=x=>Number.isFinite(x)?(x*100).toFixed(3):'';
    result.push([level,level*200,['missed win','multiple defences','only defence','control'][k],pct(target),pct(guards[k]),
      train.length,pct(baseline),test.length,seeds,errors(test),post,pct(post/(test.length*seeds)),
      checked?measured:'',pct(measured/(test.length*seeds)),
      k===3?'control':level===14?'full strength':train.length<15||test.length<2?'insufficient data':baseline<=target?'baseline at or below target':'fit']);
  }
}
writeFileSync('tactical-results.csv',result.map(row=>row.join(',')).join('\n')+'\n');

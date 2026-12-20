import {readFileSync,writeFileSync} from 'node:fs';
import {defences,replay} from '../public-engine/transport.mjs';
import {turn,kingCapturePlan} from '../public-engine/reference.mjs';
const [part,total]=process.argv.slice(2).map(Number);
if(!Number.isInteger(part)||!Number.isInteger(total)||part<0||total<=part)
  throw Error('Specify a zero-based partition and the number of partitions, e.g. 0 1');
const rows=readFileSync('tactics-pool.jsonl','utf8').trim().split('\n');
const selected=[];
for(let j=part;j<rows.length;j+=total){
  const row=JSON.parse(rows[j]);
  const {moves,kind}=row;
  if(kind==='risk'){
    const {state}=replay(moves);
    const {safe,unsafe}=defences(state);
    if(!safe)continue;
    const next=state.n+1+Number(turn(state.n+1)===state.t);
    const threat=kingCapturePlan({...state,t:-state.t,n:next,ep:[],turnReset:false});
    row.kind=!unsafe?'quiet':safe===1?'only':threat?'threat':'other';
  }
  selected.push(JSON.stringify(row));
}
writeFileSync('tactics-'+part+'.jsonl',selected.join('\n')+'\n');

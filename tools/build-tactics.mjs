import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {start,legal,apply,turn,uci,kingCapturePlan} from '../public-engine/reference.mjs';

const hash=s=>createHash('sha256').update(s).digest().readUInt32LE();
const games=new Map();
for(const file of process.argv.slice(2)){
  for(const line of readFileSync(file,'utf8').trim().split(/\r?\n/)){
    const {moves}=JSON.parse(line);
    games.set(moves.join(' '),moves);
  }
}
if(!games.size) throw Error('Pass validation.jsonl file paths');
const seen=new Set(), selected=[], counts={};
const sorted=[...games].map(([key,moves])=>[hash(key),moves]).sort((a,b)=>a[0]-b[0]);
for(const [id,moves] of sorted){
  let s=start();
  const candidates={};
  for(let i=0;i<moves.length;i++){
    if(i>=3 && turn(i-1)!==s.t){
      const double=turn(i+1)===s.t, next=i+1+Number(double);
      const key=[s.b.join(''),s.c,[...s.ep].sort(),i].join('/');
      if(!seen.has(key)){
        seen.add(key);
        const kind=kingCapturePlan(s)?'win':turn(next+1)===turn(next)?'risk':'quiet';
        (candidates[kind]??=[]).push(i);
      }
    }
    const m=legal(s).find(m=>uci(m)===moves[i]);
    if(!m)throw Error('Invalid history '+moves.slice(0,i+1));
    s=apply(s,m,false);
  }
  for(const [kind,indices] of Object.entries(candidates)){
    const fold=hash('fold'+id)%5, i=indices[hash(kind+id)%indices.length];
    const group=kind+(turn(i+1)===turn(i)?2:1);
    counts[group]=(counts[group]??0)+1;
    selected.push({id,fold,kind,moves:moves.slice(0,i)});
  }
}
console.log(games.size,counts);
writeFileSync('tactics-pool.jsonl',selected.map(x=>JSON.stringify(x)).join('\n')+'\n');

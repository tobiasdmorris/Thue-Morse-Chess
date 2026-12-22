// node tools/fit-mate-turns.mjs > tools/mate-report.json
import {readFileSync} from 'node:fs';
import {profiles} from '../public-engine/profiles.mjs';
import {mateKey} from '../public-engine/transport.mjs';
const read=name=>readFileSync(new URL(name,import.meta.url),'utf8');
const paths=JSON.parse(read('mate-paths.json'));
const lichess=JSON.parse(read('lichess-rapid.json'));
const [header,...lines]=read('chesscom-mate-rates.csv').trim().split(/\r?\n/);
const fields=header.split(',');
const direct=lines.map((line,i)=>{
  const row=Object.fromEntries(line.split(',').map((x,j)=>[fields[j],Number(x)]));
  if(row.rating!==200*(i+1)) throw Error('Unexpected rating');
  return [[row.misses,row.opportunities],[row.allowed-row.only_failed,row.avoidable-row.only],[row.only_failed,row.only]];
});
const levels=Object.values(profiles).map(x=>x.profile);
const counts=levels.map(()=>[0,1,2].map(()=>({bad:0,good:0})));
const edges=levels.slice(1).map(()=>0);
// Uppercase = success. Every mate and sole defence was checked. Ordinary
// defensive successes were sampled on one turn in ten, with random phase.
for(const [lower,whiteHigh,, ,book,path] of paths){
  edges[lower-1]++;
  for(let j=book;j<path.length;j++){
    const k='wdo'.indexOf(path[j].toLowerCase());
    if(k<0)continue;
    const level=lower-1+Number((j%2===0)===whiteHigh);
    counts[level][k][path[j]==='wdo'[k]?'bad':'good']++;
  }
}
if(edges.some(n=>n!==500))throw Error('Incomplete baseline');
// Give converted rapid opportunities a quarter of the weight of direct ones.
// Pool adjacent reversals using their effective opportunity counts.
function curve(k){
  const blocks=[];
  direct.forEach((row,i)=>{
    const [bad,total]=row[k], [extra,n]=lichess.levels[i][k];
    const block={bad:bad+extra/4,total:total+n/4,size:1};
    while(blocks.length && blocks.at(-1).bad/blocks.at(-1).total < block.bad/block.total){
      const prev=blocks.pop();
      block.bad+=prev.bad;block.total+=prev.total;block.size+=prev.size;
    }
    blocks.push(block);
  });
  return blocks.flatMap(b=>Array(b.size).fill(b.bad/b.total));
}
const curves=[0,1,2].map(curve);
const correction={};
const report=levels.map((profile,i)=>{
  const target=curves.map(c=>c[i]);
  const observed=counts[i].map(({bad,good},k)=>bad/(bad+good*(k===1?10:1)));
  const rates=observed.map((p,k)=>{
    if(!(p>target[k]))return 0;
    const {bad,good}=counts[i][k];
    const confidence=k===2?(bad+good)/(bad+good+12):bad/(bad+2);
    return (1-target[k]/p)*confidence;
  });
  // When too accurate, occasionally choose a safe non-mating continuation.
  // Shrink this adjustment most heavily for sparse human samples.
  const opportunities=direct[i][0][1];
  const miss=observed[0]<target[0] ?
    (target[0]-observed[0])/(1-observed[0])*opportunities/(opportunities+100):0;
  correction[mateKey(profile)]=[...rates,miss];
  const projected=observed.map((p,k)=>p*(1-rates[k])+(k===0?(1-p)*miss:0));
  return {level:i+1,counts:counts[i],direct:direct[i],converted:lichess.levels[i],target,observed,projected};
});
const output={games:paths.length,labelShift:0,order:['missed mate','allowed mate with multiple defences','failed unique defence'],
  units:'Human counts are [errors, opportunities]. Weight ordinary bot successes by 10. Projections assume safe non-mating alternatives exist.',
  policy:'[find mate, correct ordinary defence, correct only defence, overlook mate]. No minimum Elo gap. No deliberate defensive losses.',
  correction,levels:report};
console.log(JSON.stringify(output,(_,x)=>typeof x==='number'?+x.toFixed(6):x,2));

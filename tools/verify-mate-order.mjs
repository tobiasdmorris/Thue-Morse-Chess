// node tools/verify-mate-order.mjs ./thue-native [pairs] [workers] [seed]
import {mkdtempSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {matches} from './matches.mjs';
import {profiles} from '../public-engine/profiles.mjs';

export function summarize(games,edges=7) {
  return Array.from({length:edges},(_,lo)=>{
    const subset=games.filter(g=>g.lo===lo && g.hi===lo+1);
    const rounds=new Map();
    for (const game of subset) {
      // Separate tournaments may reuse the same round and opening.
      const pairSeed=(game.seed-Number(game.whiteHigh))>>>0;
      const group=rounds.get(pairSeed)??new Map();
      if(group.has(game.whiteHigh)) throw Error('Duplicate colour in pair');
      group.set(game.whiteHigh,game.score);
      rounds.set(pairSeed,group);
    }
    const pairs=[...rounds.values()];
    if(pairs.length<2 || pairs.some(g=>g.size!==2)) throw Error('Incomplete pairs');
    const points=subset.reduce((sum,g)=>sum+(g.score??0),0);
    const capped=subset.filter(g=>g.score===null).length;
    // Conservative ordering check: award every unfinished game to the lower bot.
    const scores=pairs.map(g=>((g.get(true)??0)+(g.get(false)??0))/2);
    const mean=points/subset.length;
    const se=Math.sqrt(scores.reduce((sum,v)=>sum+(v-mean)**2,0)/(pairs.length*(pairs.length-1)));
    return {levels:[lo+1,lo+2],games:subset.length,capped,points,score:+mean.toFixed(4),
      paired95:[Math.max(0,mean-1.96*se),Math.min(1,mean+1.96*se)].map(x=>+x.toFixed(4)),
      ahead:mean>0.5};
  });
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const [binary='./thue-native',pairCount='24',workerCount='6',initialSeed='1883191']=process.argv.slice(2);
  const [pairs,workers,seed]=[pairCount,workerCount,initialSeed].map(Number);
  if (![pairs,workers,seed].every(Number.isSafeInteger)||pairs<2||workers<1) throw Error('Invalid arguments');
  const file=join(mkdtempSync(join(tmpdir(),'tm-order-')),'games.jsonl');
  const edges=Array.from({length:Object.keys(profiles).length-1},(_,lo)=>[lo,lo+1]);
  const games=await matches({binary,workers,limit:240,file,rows:Object.values(profiles).map(x=>x.profile),edges,pairs,seed});
  const results=summarize(games,edges.length);
  console.table(results);
  if(results.some(x=>!x.ahead)) process.exitCode=1;
}

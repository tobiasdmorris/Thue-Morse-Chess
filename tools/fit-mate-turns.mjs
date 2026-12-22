// Run at project root. Writes a report only. The paths are ordered by shuffled game ID.
// Each record holds lower level, White stronger?, result for stronger side, RNG seed,
// number of book turns and classifications by complete turn. Lowercase = error.
// w = missed mate, d = several safe outcomes, o = unique safe outcome.
// Correct defences were sampled on turn index % 10 == game ID % 10.
import {readFileSync} from 'node:fs';
import {targets} from './fit-tactics.mjs';
import {profiles} from '../public-engine/profiles.mjs';
import {guardDraw, mateKey} from '../public-engine/transport.mjs';
import {seeded} from '../public-engine/reference.mjs';

const paths = JSON.parse(readFileSync('tools/mate-paths.json'));
const levels = Object.values(profiles).map(x=>x.profile);
const target = targets();
const counts = levels.map(()=>[0,0,0].map(()=>({bad:0,good:0})));
const pairs = levels.slice(1).map(()=>[]);
for (const [lower,whiteHigh,score,seed,book,path] of paths) {
  const errors = [], rng = seeded(seed);
  for (let j=book;j<path.length;j++) {
    const turnSeed = Math.floor(rng()*2**32);
    const high = Number((j%2===0)===whiteHigh);
    const level = lower-1+high;
    const kind = 'wdo'.indexOf(path[j].toLowerCase());
    if (kind<0) continue;
    const count = counts[level][kind];
    if (path[j]==='WDO'[kind]) count.good++;
    else {
      count.bad++;
      errors.push({high,level,kind,draw:guardDraw(turnSeed,kind===0),j});
    }
  }
  pairs[lower-1].push({score,errors});
}

if (pairs.some(games=>games.length!==500)) throw Error('Expected 500 games per pair');
const elo = p=>400*Math.log10(p/(1-p));
const baseline = pairs.map(games=>elo(games.reduce((s,g)=>s+g.score,0)/games.length));
const observed = counts.map(row=>row.map(({bad,good},k)=>bad/(bad+good*(k?10:1))));
const ceiling = counts.map((row,i)=>row.map(({bad,good},k)=>{
  // Avoid reacting to noisy estimates for rare only-defence opportunities.
  const conservative = k===2 ? bad/(bad+10*(good+2*Math.sqrt(good+1))) : observed[i][k];
  return i===13 || bad<10 || !(conservative>target[i][k]) ? 0 : 1-target[i][k]/conservative;
}));
const rates = levels.map(()=>[0,0,0]);

// Integrate over independent rolls up to the first change. A mate ends the game.
// After a changed defence allow either player to win, regardless of the old score.
function interval(edge,seededReplay=false) {
  let low=0,unknown=0;
  for (const {score,errors} of pairs[edge]) {
    let remaining=1;
    for (const {level,kind,high,draw} of errors) {
      const rate=rates[level][kind];
      const mass=remaining*(seededReplay ? Number(draw<rate) : rate);
      if (kind===0) low+=mass*high;
      else unknown+=mass;
      remaining-=mass;
      if (!remaining) break;
    }
    low+=score*remaining;
  }
  const n=pairs[edge].length;
  return [elo(low/n),elo((low+unknown)/n)];
}
function allowed(i,budget) {
  return [i-1,i].filter(e=>e>=0 && e<pairs.length).every(e=>{
    if (e<7) return true;
    const [lo,hi]=interval(e);
    if (lo<Math.max(150,baseline[e]-budget) || hi>Math.min(250,baseline[e]+budget)) return false;
    const [seedLo,seedHi]=interval(e,true);
    return seedLo>=Math.max(150,baseline[e]-25) && seedHi<=Math.min(250,baseline[e]+25);
  });
}
function increase(i,k,budget) {
  let lo=rates[i][k],hi=ceiling[i][k];
  if (lo>=hi) return;
  for (let step=0;step<21;step++) {
    const trial=(lo+hi)/2;
    rates[i][k]=trial;
    if (allowed(i,budget)) lo=trial;
    else hi=trial;
  }
  rates[i][k]=Math.floor(lo*1e6)/1e6;
}
// Reserve part of the tolerance for each type. Grow from the full-strength end.
for (const [kind,budget] of [[2,5],[1,13],[0,19],[1,20]]) {
  for(let i=12;i>=7;i--) increase(i,kind,budget);
}
for(let i=0;i<7;i++) rates[i]=ceiling[i].map(v=>+v.toFixed(6));
for (let i=0;i<levels.length;i++) {
  if (!allowed(i,20)) throw Error('Gap constraint failed at level '+(i+1));
}
const report={
  labelShift:0,
  lowerLevels:'1-7 prioritise complete-turn error rates. Check ordering by fresh paired games.',
  upperLevels:'8-14 retain the original spacing within 20 expected and 25 archived-seed Elo.',
  units:'Probabilities per eligible complete turn. Defence successes use a sampling weight of 10.',
  method:'Original positions only. Replay ranges cover unknown outcomes after changed defences. They are not confidence intervals or fresh self-play results.',
  games:paths.length,
  order:['missed mate','allowed mate with multiple defences','failed unique defence'],
  correction:Object.fromEntries(levels.slice(0,-1).map((p,i)=>[mateKey(p),rates[i]])),
  levels:levels.map((p,i)=>({level:i+1,counts:counts[i],target:target[i],observed:observed[i],
    projectedOnOriginalPositions:observed[i].map((r,k)=>r*(1-rates[i][k]))})),
  gaps:pairs.map((games,i)=>({pair:[i+1,i+2],games:games.length,before:baseline[i],
    ...(i<7 ? {} : {expectation:interval(i),archivedSeeds:interval(i,true)})}))
};
console.log(JSON.stringify(report,(_,v)=>typeof v==='number'?+v.toFixed(6):v,2));

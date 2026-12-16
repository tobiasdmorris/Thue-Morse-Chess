import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

export const anchor = 1100;
export const targets = Array.from({length:16}, (_,i)=>100+200*i);
const profile = (nodes, noise, blunder=0)=>({depth:12,nodes,noise,blunder});
// A finite ladder of reproducible engine settings; not an assumed Elo scale.
export const candidates = [
  ...[1,.99,.97,.94,.9,.85,.78,.7,.6,.5,.4,.3,.2,.1].map(b=>profile(1,650,b)),
  profile(1,650),profile(1,450),profile(1,300),profile(8,260),profile(32,220),
  profile(64,150),profile(128,100),profile(256,65),profile(512,35),
  profile(768,20),profile(1024,15),profile(1536,10),profile(2048,8),
  profile(3072,4),profile(4096,2),profile(8192,0),profile(12288,0),
  profile(16384,0),profile(24576,0),profile(32768,0),profile(49152,0),
  profile(65536,0),profile(98304,0),profile(131072,0),profile(196608,0),profile(262144,0)
];
export const anchorIndex = candidates.findIndex(p=>p.nodes===512);
export const order = [...targets.filter(t=>t<anchor).reverse(),...targets.filter(t=>t>anchor)];
export const referenceFor = target=>target<anchor?target+200:target-200;
const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
const js=html.split('<script>')[1].split('</script>')[0];
const engine=js.split('// UI')[0]+'\n'+js.slice(js.indexOf('function seeded('),js.indexOf('// Published ratings only.'));
export const fingerprint=createHash('sha256').update(engine).update(JSON.stringify({anchor,candidates,method:1})).digest('hex');
// Execute only our bundled, trusted engine source, not data from the network.
const runPair=new Function(engine+`\nreturn (reference,candidate,seed)=>{const opening=randomOpening(seed);return [benchmarkGame(opening,reference,candidate,1,seed),benchmarkGame(opening,reference,candidate,-1,seed)];};`)();
export function playPair(reference,candidate,seed){return runPair(reference,candidate,seed);}
export function seedFor(id,index){return createHash('sha256').update(fingerprint+':'+id+':'+index).digest().readUInt32LE();}
export function estimate(pairs){
  if(!pairs.length)throw Error('No games');
  const pairScores=pairs.map(p=>(p[0].score+p[1].score)/2);
  const n=pairScores.length,mean=pairScores.reduce((a,b)=>a+b,0)/n;
  const p=(2*n*mean+.5)/(2*n+1);
  const delta=400*Math.log10(p/(1-p));
  // Paired standard error with a small-sample floor, transformed to Elo.
  const sampleVariance=n>1?pairScores.reduce((a,b)=>a+(b-mean)**2,0)/(n-1):.25;
  const se=400/Math.log(10)*Math.sqrt(Math.max(sampleVariance/n,p*(1-p)/(2*n)))/(p*(1-p));
  return {delta,se,score:mean,games:2*n,capped:pairs.flat().filter(g=>g.capped).length};
}
export function bestAttempt(attempts,target,reference){
  return [...attempts].sort((a,b)=>Math.abs(reference+estimate(a.pairs).delta-target)-Math.abs(reference+estimate(b.pairs).delta-target))[0];
}
export function nextCandidate(attempts,target,reference,min,max,preferred,excluded=[]){
  const unused=Array.from({length:max-min+1},(_,i)=>i+min).filter(i=>!excluded.includes(i)&&!attempts.some(a=>a.index===i));
  if(!unused.length)return null;
  if(!attempts.length)return unused.reduce((a,b)=>Math.abs(b-preferred)<Math.abs(a-preferred)?b:a);
  const measured=attempts.map(a=>({index:a.index,rating:reference+estimate(a.pairs).delta}));
  const below=measured.filter(a=>a.rating<target).sort((a,b)=>b.index-a.index)[0];
  const above=measured.filter(a=>a.rating>=target).sort((a,b)=>a.index-b.index)[0];
  let desired;
  if(below&&above&&below.index<above.index)desired=(below.index+above.index)/2;
  else if(below&&!above)desired=(below.index+max)/2;
  else if(above&&!below)desired=(above.index+min)/2;
  else desired=bestAttempt(attempts,target,reference).index;
  return unused.reduce((a,b)=>Math.abs(b-desired)<Math.abs(a-desired)?b:a);
}

// Independent validation estimates determine the public label, not the original
// tuning objective. Reserve the anchor and never publish a configuration twice.
export function assignProfiles(results,tolerance){
  const byIndex=new Map();
  for(const [target,result] of Object.entries(results)){
    if(!result?.validation||!Number.isFinite(result.estimated)||!Number.isFinite(result.se)||result.index===anchorIndex)continue;
    const prior=byIndex.get(result.index);
    if(!prior||result.se<prior.result.se)byIndex.set(result.index,{target:Number(target),result});
  }
  const assigned={[anchor]:results[anchor]};
  for(const {target,result} of byIndex.values()){
    const label=100+200*Math.round((result.estimated-100)/200);
    if(!targets.includes(label)||label===anchor||Math.abs(result.estimated-label)>tolerance)continue;
    const current=assigned[label];
    // Prefer more precise independent measurements; break ties by proximity.
    if(current&&(current.se<result.se||(current.se===result.se&&Math.abs(current.estimated-label)<=Math.abs(result.estimated-label))))continue;
    assigned[label]={...result,originalTarget:target,withinTolerance:true};
  }
  return assigned;
}

import {parseArgs} from 'node:util';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync,existsSync,renameSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {settings, makeProfile} from '../public-engine/profiles.mjs';
import {matches} from './matches.mjs';
import {report} from './fit.mjs';

const {values:opts}=parseArgs({options:{
  binary:{type:'string',default:'./thue-native'},out:{type:'string',default:'fairy-tuning-beginners'},
  workers:{type:'string',default:'6'},plies:{type:'string',default:'2200'},
  pairs:{type:'string',default:'10'},validation:{type:'string',default:'250'},
  targeted:{type:'boolean'},pilot:{type:'boolean'}, seed:{type:'string',default:'525673'}
}});
const [workers,limit,pairs,validation,seed]=['workers','plies','pairs','validation','seed'].map(k=>Number(opts[k]));
if (![workers,limit,pairs,validation,seed].every(v=>Number.isSafeInteger(v)&&v>0)||workers>64)
  throw Error('Use positive integers and at most 64 workers');
if(!opts.pilot) opts.targeted=true;
const binary=resolve(opts.binary);
const dir=resolve(opts.out);
mkdirSync(dir,{recursive:true});
const digest=createHash('sha256').update(readFileSync(binary));
for(const file of ['./calibrate.mjs','./matches.mjs','./fit.mjs','../public-engine/transport.mjs',
  '../public-engine/reference.mjs','../public-engine/profiles.mjs','../public-engine/turn-plan.mjs'])
  digest.update(readFileSync(new URL(file,import.meta.url)));
if(opts.targeted) digest.update(readFileSync(new URL('./previous-validation.json',import.meta.url)));
const manifest=JSON.stringify({sha256:digest.digest('hex'),limit,pairs,validation,seed,targeted:!!opts.targeted,pilot:!!opts.pilot});
const config=join(dir,'config.json');
if(existsSync(config)&&readFileSync(config,'utf8')!==manifest)
  throw Error('Different settings or engine. Choose another --out directory.');
writeFileSync(config,manifest);
function save(name,data) {
  const path=join(dir,name);
  writeFileSync(path+'.tmp',data);
  renameSync(path+'.tmp',path);
}
function adjacent(n,step=1) {
  return Array.from({length:n-step},(_,i)=>[i,i+step]);
}
function run(name,rows,edges,reps,offset) {
  return matches({binary,workers,limit,file:join(dir,name+'.jsonl'),rows:rows.map(makeProfile),
    edges,pairs:reps,seed:seed+offset});
}

const ladder=settings;

const retained=new Map();
if(opts.targeted) {
  if(opts.pilot)throw Error('Choose either pilot or targeted validation');
  const previous=JSON.parse(readFileSync(new URL('./previous-validation.json',import.meta.url)));
  for(let lo=0;lo<ladder.length-1;lo++){
    const same=previous.ladder.findIndex((row,i)=>JSON.stringify([row,previous.ladder[i+1]])===JSON.stringify(ladder.slice(lo,lo+2)));
    if(same<0) continue;
    const gap=previous.gaps[same];
    if(!gap.capped && gap.games>=validation*2) retained.set(lo,{...gap,levels:[lo+1,lo+2],source:'previous validation'});
  }
}
const scheduled=adjacent(ladder.length).filter(([lo])=>!retained.has(lo));
console.log('Reusing',retained.size,'matchups. Scheduled games',scheduled.length*validation*2);
const games=await run(opts.pilot?'pilot':'validation',ladder,scheduled,validation,200000000);
const gaps=report(games,ladder.length).map((g,i)=>retained.get(i)??g);
console.table(gaps);
const passed=!opts.pilot && gaps.every(g=>g.games>=500 && !g.capped && g.elo!==null &&
  Math.abs(g.elo-200)<=50 && g.paired95 && g.paired95[1]-g.paired95[0]<=110);
save('report.json',JSON.stringify({passed,gaps,ladder},null,2));

console.log(passed?'Validation passed.':'Provisional only. The 200 Elo spacing is unverified.');

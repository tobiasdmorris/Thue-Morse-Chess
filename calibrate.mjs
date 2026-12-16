import { readFileSync, writeFileSync, renameSync, existsSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const directory = dirname(fileURLToPath(import.meta.url));
const target = Number(process.argv[2] ?? 50);
if (!Number.isSafeInteger(target) || target < 1) throw new Error('Usage: node calibrate.mjs [target pairs per matchup]');
const html = readFileSync(join(directory,'index.html'),'utf8');
const js = html.split('<script>')[1].split('</script>')[0];
const context = createContext({ console });
runInContext(js.split('// UI')[0]+'\n'+js.slice(js.indexOf('function seeded('),js.indexOf('// Published ratings only.')), context);
const levels = runInContext('RATED',context);
const path = join(directory,'ratings.json');
let samples = Array.from({length:4},()=>[]);
if (existsSync(path)) {
  const old = JSON.parse(readFileSync(path,'utf8'));
  if (old.version !== 1 || JSON.stringify(old.levels) !== JSON.stringify(levels) || !Array.isArray(old.samples) || old.samples.length !== 4) throw new Error('Existing ratings.json is incompatible; archive it first.');
  samples = old.samples;
}
function save(){const tmp=path+'.tmp';writeFileSync(tmp,JSON.stringify({version:1,anchor:1500,levels,samples},null,2));renameSync(tmp,path);}
for(let round=0;round<target;round++)for(let low=1;low<=4;low++){
  if(samples[low-1].length>round)continue;
  const seed=randomBytes(4).readUInt32LE();
  const pair=runInContext(`benchmarkPair(${low},${seed})`,context);
  samples[low-1].push(pair);save();
  console.log(`Levels ${low}–${low+1}: ${samples[low-1].length}/${target} pairs; stronger-level scores ${pair.map(g=>g.score).join(', ')}${pair.some(g=>g.capped)?' (capped draw)':''}`);
}
console.log('Saved shared calibration to',path);

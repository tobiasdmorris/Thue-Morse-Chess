import {readFileSync, writeFileSync} from 'node:fs';
import createEngine from '../public-engine/fairy-engine.mjs';
import {analyzePosition, replay} from '../public-engine/transport.mjs';
import {start, legal, uci, status} from '../public-engine/reference.mjs';

const [input, budget='131072'] = process.argv.slice(2);
const nodes = Number(budget);
if (![32768,131072,1048576,4194304,16777216,33554432].includes(nodes))
  throw Error('Choose a finite analysis node budget.');
const positions = new Set(['', ...legal(start()).map(uci)]);
if (input) {
  for (const row of readFileSync(input,'utf8').split(/\r?\n/)) {
    const line = row.trim().split(/\s+/).filter(Boolean);
    replay(line);
    for (let n=1; n<=line.length; n++) positions.add(line.slice(0,n).join(' '));
  }
}
const engine = await createEngine();
const entries = {};
for (const key of positions) {
  if (status(replay(key ? key.split(' ') : []).state).done) continue;
  const result = analyzePosition(engine,key ? key.split(' ') : [],nodes,5);
  if (!result.lines.length) throw Error('No complete lines at '+key);
  const {moves, pv, lines, score, depth, nodes: searched} = result;
  entries[key] = {moves,pv,lines,score,depth,nodes:searched};
  console.log(key || 'Start',depth,lines.length);
}
writeFileSync(new URL('../public-engine/openings.json',import.meta.url),JSON.stringify(entries)+'\n');

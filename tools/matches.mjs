import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {appendFileSync, existsSync, readFileSync, truncateSync} from 'node:fs';
import {start, legal, apply, status, uci, seeded} from '../public-engine/reference.mjs';
import {validatePlan} from '../public-engine/turn-plan.mjs';
import {prepareTurn,mateFlags} from '../public-engine/transport.mjs';

export class Native {
  constructor(binary) {
    this.child = spawn(binary, [], {stdio:['pipe','pipe','inherit'], windowsHide:true});
    this.lines = createInterface({input:this.child.stdout})[Symbol.asyncIterator]();
    this.child.on('error', error => this.error = error);
    this.child.stdin.on('error', error => this.error = error);
  }
  async search(tokens, profile, width) {
    if (this.error) throw this.error;
    const {nodes,depth,skill} = profile;
    this.child.stdin.write([nodes,depth,skill,0,width].join(' ')+'\t\t'+tokens.join(' ')+'\n');
    return this.readReply();
  }
  async protect(tokens, plan, flags) {
    if (this.error) throw this.error;
    this.child.stdin.write('protect '+flags+'\t'+tokens.join(' ')+'\t'+plan.join(' ')+'\n');
    const match = (await this.readReply()).match(/^plan (.+)$/m);
    if (!match) throw Error('Rebuild the native engine with mate support');
    return match[1].split(' ');
  }
  async readReply() {
    const output = [];
    for (;;) {
      const line = await this.lines.next();
      if (line.done) throw this.error ?? Error('Engine stopped during search');
      if (line.value === 'END_REQUEST') return output.join('\n');
      output.push(line.value);
    }
  }
  close() { this.child.stdin.end(); }
}

const openings = ['e2e4','d2d4','b1c3','g1f3','c2c4','g2g3','b2b3','e2e3','d2d3','f2f4',
  'b1a3','g1h3','c2c3','a2a3','h2h3','b2b4','a2a4','h2h4','f2f3','g2g4'];

async function play(engine, rows, job, limit) {
  const {lo,hi,whiteHigh,seed,opening} = job;
  const rng = seeded(seed);
  let s = start();
  const tokens = [];
  function push(text) {
    const move = legal(s).find(m => uci(m) === text);
    if (!move) throw Error('Invalid move '+text);
    const next = apply(s,move,false);
    tokens.push(text);
    if (next.t === s.t && !status(next).done) tokens.push('pass');
    s = next;
  }
  if (opening) push(opening);
  let result = status(s);
  while (!result.done && s.n < limit) {
    const profile = rows[(s.t === 1) === whiteHigh ? hi : lo];
    const turnSeed = Math.floor(rng()*2**32);
    const decision = prepareTurn(s, profile, turnSeed);
    const plan = decision.moves ?? decision.finish(await engine.search(tokens,profile,decision.width));
    const flags = mateFlags(profile,turnSeed);
    const moves = flags ? await engine.protect(tokens,plan,flags) : plan;
    if (flags) validatePlan(s,moves);
    moves.forEach(push);
    result = status(s);
  }
  const score = !result.done ? null : result.winner === 0 ? 0.5 :
    Number(result.winner === (whiteHigh ? 1 : -1));
  return {...job,score,reason:result.done ? result.text : 'Ply cap', moves:tokens.filter(t=>t!=='pass')};
}

export async function matches({binary,workers,limit,file,rows,edges,pairs,seed}) {
  const results = new Map();
  if (existsSync(file)) {
    const raw = readFileSync(file);
    const end = raw.lastIndexOf(10)+1;
    if (end < raw.length) truncateSync(file,end);
    for (const line of raw.subarray(0,end).toString().split('\n').filter(Boolean)) {
      const result = JSON.parse(line);
      results.set(result.id,result);
    }
  }
  const jobs = [];
  for (let round=0; round<pairs; round++) {
    for (const [lo,hi] of edges) {
      const opening = round%5 === 0 ? null : openings[(seed+round-Math.floor(round/5)+lo*3)%openings.length];
      for (const whiteHigh of [false,true]) {
        const id = [lo,hi,round,+whiteHigh].join('-');
        if (!results.has(id)) jobs.push({id,lo,hi,round,whiteHigh,opening,
          seed:(seed + round*100003 + hi*1009 + lo*31 + Number(whiteHigh))>>>0});
      }
    }
  }
  let index=0, failed=false;
  async function worker() {
    const engine = new Native(binary);
    try {
      while (!failed && index<jobs.length) {
        const job = jobs[index++];
        const result = await play(engine,rows,job,limit);
        appendFileSync(file,JSON.stringify(result)+'\n');
        results.set(job.id,result);
        if (results.size%10===0) console.log(file,results.size,'/',edges.length*pairs*2);
      }
    } catch(error) {
      failed=true;
      throw error;
    } finally { engine.close(); }
  }
  await Promise.all(Array.from({length:Math.min(workers,jobs.length)},worker));
  return [...results.values()].sort((a,b)=>a.id.localeCompare(b.id));
}

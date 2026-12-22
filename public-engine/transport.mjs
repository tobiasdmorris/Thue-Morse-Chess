import {inCheck,pseudo,start,turn,legal,apply,status,uci,seeded,kingCapturePlan} from './reference.mjs';
import {validatePlan} from './turn-plan.mjs';
export function replay(moves,root=start()) {
  if(!Array.isArray(moves)||moves.length>4096)throw Error('Invalid game history');
  let state=root;const tokens=[];
  for(const text of moves){
    if(typeof text!=='string'||!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(text)||status(state).done)throw Error('Invalid move history');
    const move=legal(state).find(m=>uci(m)===text);if(!move)throw Error('Illegal move in history');
    const next=apply(state,move,false);tokens.push(text);
    if(next.t===state.t&&!status(next).done)tokens.push('pass');state=next;
  }
  return {state,tokens};
}
export function parsePlan(output,state){
  const lines=output.split(/\r?\n/), plan=lines.findLast(line=>line.startsWith('info string bestturn '))?.slice(21).trim().split(/\s+/);
  const first=lines.findLast(line=>line.startsWith('bestmove '))?.split(/\s+/)[1];
  if(!plan||plan[0]!==first)throw Error('Engine did not return a complete turn: '+output.slice(-2000).trim());
  validatePlan(state,plan);return plan;
}
function turnKey(s, end) {
  return JSON.stringify([s.b.join(''), s.n, s.t, s.c, [...s.ep].sort((a,b)=>a-b),
    s.half, s.turnReset, [...s.repetitions].sort(), end.done ? end.text : null]);
}

function randomTurn(state, rng) {
  const seen = new Set();
  let selected;
  function visit(s, prefix) {
    for (const move of legal(s)) {
      const next = apply(s, move, false);
      const plan = [...prefix, uci(move)];
      if (next.t === state.t && !status(next).done) {
        visit(next, plan);
        continue;
      }
      const key = turnKey(next, status(next));
      if (seen.has(key)) continue;
      seen.add(key);
      if (rng() < 1 / seen.size) selected = plan;
    }
  }
  visit(state, []);
  validatePlan(state, selected);
  return selected;
}

// Sample distinct complete turns. Weak beginners sometimes pass up a capture.
// If every sampled turn captures, keep the last legal plan.
// Sample complete turns. Beginner handicaps favour passive retreats and
// exposed pieces, and often overlook a check or an available capture.
function passiveTurn(state,rng,samples=10) {
  const options=legal(state), side=state.t;
  let best=-Infinity, plan;
  const value={p:1,n:3,b:3,r:5,q:9,k:0};
  for(let i=0;i<samples;i++){
    let s=state, score=rng(), moves=[];
    for(let ply=0;ply<2;ply++){
      const choices=ply===0?options:legal(s);
      const move=choices[Math.floor(rng()*choices.length)];
      const [from,to]=move, piece=s.b[from].toLowerCase();
      moves.push(uci(move));
      const taken=value[s.b[to].toLowerCase()] || +(move[3]==='ep');
      const advance=((from>>4)-(to>>4))*side;
      score-=taken*14;
      score+=piece==='k'?advance*2:piece==='p'?-2:-advance;
      if(move[2])score-=20;
      s=apply(s,move,false);
      if(s.t!==side || status(s).done)break;
    }
    const outcome=status(s);
    if(outcome.done)score-=outcome.winner===side?200:50;
    else {
      if(inCheck(s))score-=70;
      for(const m of pseudo(s,true)){
        const target=s.b[m[1]].toLowerCase();
        if(target!=='.')score+=value[target]||0;
      }
    }
    if(score>best){best=score;plan=moves;}
  }
  validatePlan(state,plan);
  return plan;
}

function learningTurn(state,profile,rng){
  const moves=rng()<profile.passivity ? passiveTurn(state,rng,profile.passiveSamples) : beginnerTurn(state,rng,profile.reluctance);
  if(!profile.missMate)return moves;
  let pos=state;
  for(const code of moves)pos=apply(pos,legal(pos).find(m=>uci(m)===code),false);
  if(status(pos).winner!==state.t || rng()>=profile.missMate)return moves;
  // Keep forced mates legal, but overlook an available win when there is another choice.
  const options=legal(state);
  for(let i=0;i<12;i++){
    const first=options[Math.floor(rng()*options.length)];
    let next=apply(state,first,false);
    const alt=[uci(first)];
    if(next.t===state.t&&!status(next).done){
      const seconds=legal(next);
      const second=seconds[Math.floor(rng()*seconds.length)];
      alt.push(uci(second));
      next=apply(next,second,false);
    }
    if(status(next).winner!==state.t)return alt;
  }
  return moves;
}

function beginnerTurn(state, rng, reluctance) {
  const firstMoves = legal(state);
  const seen = new Set();
  let selected;
  for (let attempt = 0; attempt < 8; attempt++) {
    const first = firstMoves[Math.floor(rng() * firstMoves.length)];
    let next = apply(state, first, false);
    const plan = [uci(first)];
    let capture = state.b[first[1]] !== '.' || first[3] === 'ep';
    if (next.t === state.t && !status(next).done) {
      const replies = legal(next);
      const second = replies[Math.floor(rng() * replies.length)];
      capture ||= next.b[second[1]] !== '.' || second[3] === 'ep';
      plan.push(uci(second));
      next = apply(next, second, false);
    }
    const key = turnKey(next, status(next));
    if (seen.has(key)) continue;
    seen.add(key);
    selected = plan;
    if (!capture || rng() >= reluctance) break;
  }
  validatePlan(state, selected);
  return selected;
}

export function sampleLine(lines, side, temperature, rng) {
  const values = lines.map(({score}) => {
    const v = score.value * side;
    if (score.type === 'mate') return Math.sign(v) * (4000 - Math.min(999, Math.abs(v)));
    return Math.max(-3000, Math.min(3000, v));
  });
  const max = Math.max(...values);
  if (!temperature) return lines[values.indexOf(max)];
  const weights = values.map(v => Math.exp((v - max) / temperature));
  let draw = rng() * weights.reduce((sum,w) => sum+w, 0);
  return lines.find((_,i) => (draw -= weights[i]) < 0) ?? lines.at(-1);
}

// Historical calibration data. No guard setting can override turn legality.
export function recognitionRate(profile) {
  if (profile.reluctance) return profile.reluctance > 0.9 ? 0.05 : 0.10;
  if (profile.blunder >= 0.98) return 0.15;
  if (profile.blunder >= 0.9) return 0.25;
  if (profile.blunder >= 0.7) return 0.40;
  if (profile.blunder >= 0.5) return 0.60;
  if (profile.blunder >= 0.4) return 0.80;
  if (profile.nodes <= 645) return 0.88;
  if (profile.nodes <= 1625) return 0.92;
  if (profile.nodes <= 6502) return 0.95;
  if (profile.nodes <= 49152) return 0.97;
  if (profile.nodes <= 131072) return 0.985;
  if (profile.nodes <= 330281) return 0.995;
  return 1;
}

// Values are keyed by the complete underlying profile so custom budgets cannot
// silently inherit measurements from another preset.
export function profileKey(p) {
  return [p.nodes,p.depth,p.temperature,p.blunder,p.guard,p.reluctance??0,p.skill].join('/');
}
const fittedGuards = /* tactical-fit */ {
  "128/1/800/1/0/0.995/20": [
    0.240849,
    0.511869,
    0.459112
  ],
  "128/1/800/1/0/0.62/20": [
    0.35354,
    0.59229,
    0.478967
  ],
  "128/1/800/0.98/0/0/20": [
    0.440009,
    0.662474,
    0.485319
  ],
  "128/1/800/0.9/0/0/20": [
    0.516715,
    0.708704,
    0.471915
  ],
  "128/1/800/0.733333/0/0/20": [
    0.550865,
    0.743902,
    0.479269
  ],
  "161/1/733.333333/0.583333/0/0/20": [
    0.601939,
    0.773639,
    0.518839
  ],
  "323/1/550/0.4/0/0/20": [
    0.60546,
    0.796597,
    0.39187
  ],
  "645/2/416.666667/0.266667/0/0/20": [
    0.541371,
    0.663657,
    0.14325
  ],
  "1625/3/305/0.163333/0/0/20": [
    0.148715,
    0.634325,
    0
  ],
  "6502/5/185/0.07/0/0/20": [
    0,
    0.30122,
    0
  ],
  "49152/9/90/0.021/0.2/0/20": [
    0,
    0.021815,
    0.113744
  ],
  "131072/12/55/0.008/0.45/0/20": [
    0,
    0.125535,
    0.457184
  ],
  "330281/16/28.333333/0.002333/0.716667/0/20": [
    0,
    0,
    0
  ]
} /* end-fit */;
export function tacticalGuards(profile) {
  const rate = recognitionRate(profile);
  const [offensiveGuard, defensiveGuard, criticalDefensiveGuard] =
    fittedGuards[profileKey(profile)] ?? [rate,rate,rate];
  return {offensiveGuard,defensiveGuard,criticalDefensiveGuard};
}
export function guardDraw(seed, offensive) {
  return seeded(seed ^ (offensive ? 0x7f4a7c15 : 0x391ab3de))();
}
export function prepareTurn(state, profile, seed) {
  if (status(state).done) throw Error('Game finished');
  return selectTurn(state, profile, seed);
}

function selectTurn(state, profile, seed) {
  const rng = seeded(seed);
  if (profile.passivity) return {moves:learningTurn(state,profile,rng)};
  if (rng() < profile.blunder) {
    return {moves:profile.reluctance ? beginnerTurn(state, rng, profile.reluctance) : randomTurn(state, rng)};
  }
  if (!profile.temperature || rng() < profile.guard) {
    return {width:1, finish:output => parsePlan(output, state)};
  }
  const width = Math.min(10, legal(state).length);
  return {width, finish(output) {
    const {moves, lines} = parseAnalysis(output, state, width);
    if (!lines.length || analysisTurnKey(state, lines[0].pv) === null) return moves;
    const {pv} = sampleLine(lines, state.t, profile.temperature, rng);
    const first = legal(state).find(m => uci(m) === pv[0]);
    const next = apply(state, first, false);
    const plan = pv.slice(0, next.t === state.t && !status(next).done ? 2 : 1);
    validatePlan(state, plan);
    return plan;
  }};
}

// Complete-turn mate corrections, separate from the historical capture benchmark.
const mateCorrections = /* mate-start */ {
  "128/1/800/1/0/0.995/20/1/0.98/16": [0.227054, 0.628745, 0.342824, 0],
  "128/1/800/1/0/0.995/20/0.8056/0.6136/0": [0.328042, 0.63837, 0.339379, 0],
  "128/1/800/1/0/0.995/20/0.4576/0.3256/0": [0.420396, 0.633893, 0.333967, 0],
  "128/1/800/1/0/0.995/20/0.0104/0.0074/0": [0.494824, 0.657201, 0.422386, 0],
  "128/1/800/0.986446/0/0.219233/20/0/0/0": [0.523257, 0.723651, 0.389178, 0],
  "131/1/792.993919/0.80581/0/0/20/0/0/0": [0.509576, 0.788402, 0.503988, 0],
  "214/1/659.748503/0.509749/0/0/20/0/0/0": [0.470624, 0.812704, 0.45077, 0],
  "858/2/390.177644/0.243754/0/0/20/0/0/0": [0.097451, 0.831457, 0.382569, 0],
  "7551/5/177.978047/0.066378/0.014783/0/20/0/0/0": [0, 0.817391, 0.251285, 0.128092],
  "22179/7/127.373926/0.040277/0.121318/0/20/0/0/0": [0, 0.701424, 0, 0.118224],
  "61974/10/81.728333/0.017928/0.259083/0/20/0/0/0": [0, 0.675459, 0.042336, 0.118169],
  "147844/13/51.525772/0.007262/0.484742/0/20/0/0/0": [0, 0.724772, 0.175873, 0.077139],
  "389840/17/24.348641/0.002076/0.756513/0/20/0/0/0": [0, 0.518817, 0, 0.069828],
  "1048576/20/0/0/1/0/20/0/0/0": [0, 0, 0, 0.045813]
} /* mate-end */;

export function mateKey(p) {
  return [profileKey(p),p.passivity??0,p.missMate??0,p.passiveSamples??0].join('/');
}

export function mateFlags(profile, seed) {
  const rates = mateCorrections[mateKey(profile)];
  if (!rates) return 0;
  const [attack, ordinary, only, miss] = rates;
  const defence = guardDraw(seed, false);
  const offence = guardDraw(seed, true);
  return (offence < attack ? 1 : offence < miss ? 8 : 0)
    | (defence < ordinary ? 2 : 0) | (defence < only ? 4 : 0);
}

export function chooseTurn(engine, moves, profile, seed) {
  const {state, tokens} = replay(moves);
  const decision = prepareTurn(state, profile, seed);
  const history = tokens.join(' ');
  const args = ['', history, profile.nodes, profile.depth];
  const plan = decision.moves ?? decision.finish(decision.width === 1
    ? engine.runSearch(...args, profile.skill, false)
    : engine.runAnalysis(...args, decision.width));
  const flags = mateFlags(profile, seed);
  if (!flags || !engine.protectTurn) return plan;
  const corrected = engine.protectTurn(history, plan.join(' '), flags).split(' ');
  validatePlan(state, corrected);
  return corrected;
}
export function fen(s){
  const rows=[];for(let y=0;y<8;y++){let row='',empty=0;for(let x=0;x<8;x++){const p=s.b[y*16+x];if(p==='.')empty++;else{if(empty)row+=empty;empty=0;row+=p;}}if(empty)row+=empty;rows.push(row);}
  let slot=s.n;for(let i=0;i<s.n;i++)if(turn(i)===turn(i+1))slot++;
  const square=i=>'abcdefgh'[i&7]+(8-(i>>4));
  return `${rows.join('/')} ${s.t===1?'w':'b'} ${[1,2,4,8].map((v,i)=>s.c&v?'KQkq'[i]:'').join('')||'-'} ${s.ep.map(square).join(',')||'-'} ${s.half} ${Math.floor(slot/2)+1}${s.turnReset?' tmreset':''}`;
}

// UCI mate values count alternating internal moves (including mandatory passes).
// A winning score reaches mate on an odd internal ply; a losing score on an even one.
// Convert the exact distance to the numbered White/Black turn pairs touched.
export function numberedMateDistance(n, mate){
  if(!Number.isSafeInteger(n)||n<0||!Number.isSafeInteger(mate)||Math.abs(mate)>1024)throw Error('Invalid mate distance');
  if(mate===0)return 0;
  let slots=2*Math.abs(mate)-(mate>0?1:0),number=1,pass=false;
  while(slots-->0){
    if(pass){pass=false;continue;}
    if(slots===0)break;
    const previous=turn(n);n++;
    if(previous===turn(n))pass=true;
    else if(turn(n)===1)number++;
  }
  return Math.sign(mate)*number;
}

// Keep PVs from the same UCI report batch and depth. A stopped search may
// emit a partially updated batch; prefer a complete, exact-score iteration.
function readPV(report,state){
  if(/\b(?:upperbound|lowerbound)\b/.test(report))return null;
  const score=report.match(/\bscore (cp|mate) (-?\d+)\b/),depth=report.match(/^info depth (\d+)\b/),tail=report.match(/\bpv (.+)$/);
  if(!score||!depth||!tail)return null;
  const pv=[];let probe=state,passPending=false;
  for(const text of tail[1].trim().split(/\s+/)){
    if(status(probe).done)break;
    if(text==='pass'){if(!passPending)break;passPending=false;continue;}
    if(passPending)break;
    const move=legal(probe).find(m=>uci(m)===text);if(!move)break;
    pv.push(text);const next=apply(probe,move,false);passPending=next.t===probe.t;probe=next;
  }
  if(!pv.length)return null;
  return {rank:Number(report.match(/\bmultipv (\d+)\b/)?.[1]??1),pv,score:{type:score[1],value:(score[1]==='mate'?numberedMateDistance(state.n,Number(score[2])):Number(score[2]))*state.t},depth:Number(depth[1]),nodes:Number(report.match(/\bnodes (\d+)/)?.[1])||null};
}
// Compare completed real turns by their resulting position, not by the order
// of their constituent moves. The original PV/history is never rewritten.
export function analysisTurnKey(state,pv){
  let probe=state;
  for(const text of pv){
    if(status(probe).done||probe.t!==state.t)break;
    const move=legal(probe).find(m=>uci(m)===text);
    if(!move)return null;
    probe=apply(probe,move,false);
    const end=status(probe);
    if(end.done||probe.t!==state.t){
      // Compare the completed-turn clock and repetition history as well.
      return turnKey(probe,end);
    }
  }
  return null;
}
function candidateCount(state,requested){
  const double=turn(state.n+1)===state.t;
  return Math.min(legal(state).length, double&&requested>1?requested*2:requested);
}
export function parseAnalysis(output,state,requested=1){
  const moves=parsePlan(output,state),target=Math.min(requested,legal(state).length);
  const candidates=candidateCount(state,requested);
  let batch=[],best=[],fallback=[];
  function finish(){
    const valid=[],seen=new Set();
    for(let i=0;i<batch.length;i++){
      const entry=batch[i];
      if(!entry||entry.rank!==i+1||(i&&entry.depth!==batch[0].depth))break;
      const key=analysisTurnKey(state,entry.pv);
      if(key===null){
        // Preserve a shallow first-move PV only when no complete turn is known.
        if(i===0&&(!fallback.length||entry.depth>=fallback[0].depth))fallback=[entry];
        continue;
      }
      if(seen.has(key))continue;
      seen.add(key);valid.push(entry);
      if(valid.length===target)break;
    }
    if(valid.length>best.length||(valid.length===best.length&&valid.length&&valid[0].depth>=best[0].depth))best=valid;
    batch=[];
  }
  for(const report of output.split(/\r?\n/)){
    if(!/^info depth \d+\b/.test(report)||!/\bscore (?:cp|mate) -?\d+\b/.test(report)||!/\bpv \S/.test(report))continue;
    const rank=Number(report.match(/\bmultipv (\d+)\b/)?.[1]??1);
    if(rank===1)finish();
    if(rank<=candidates)batch[rank-1]=readPV(report,state);
  }
  finish();
  if(!best.length)best=fallback;
  const first=best[0];
  return {moves,pv:first?.pv??[],score:first?.score??null,depth:first?.depth??null,nodes:first?.nodes??null,lines:best};
}
const analysisDepths = new Map([
  [32768, 20], [131072, 20], [1048576, 25], [4194304, 30],
  [16777216, 35], [33554432, 40], [0, 0]
]);

function searchMetrics(report) {
  return {
    nodes: Number(report.match(/\bnodes (\d+)/)?.[1]) || null,
    nps: Number(report.match(/\bnps (\d+)/)?.[1]) || null,
    elapsed: Number(report.match(/\btime (\d+)/)?.[1] ?? 0)
  };
}

// During an iteration Stockfish may mix old and new ranks. Only publish a
// completed iteration, and compare turns after both moves have been played.
function liveBatch(report, state, width, requested, previousDepth) {
  const rows = report.trim().split(/\r?\n/);
  const depth = Number(rows[0].match(/^info depth (\d+)\b/)?.[1]);
  if (!depth || depth <= previousDepth || rows.length !== width) return null;
  for (const [i, row] of rows.entries()) {
    if (!row.startsWith('info depth ' + depth + ' ') ||
        Number(row.match(/\bmultipv (\d+)/)?.[1] ?? 1) !== i + 1 ||
        /\b(?:upperbound|lowerbound)\b/.test(row)) return null;
  }
  const seen = new Set(), lines = [];
  for (const row of rows) {
    const line = readPV(row, state);
    if (!line) continue;
    const key = analysisTurnKey(state, line.pv);
    if (key === null || seen.has(key)) continue;
    seen.add(key);
    lines.push(line);
    if (lines.length === requested) break;
  }
  if (lines[0]?.rank !== 1) return null;
  const {pv, score} = lines[0];
  const first = legal(state).find(m => uci(m) === pv[0]);
  const next = apply(state, first, false);
  const moves = pv.slice(0, next.t === state.t && !status(next).done ? 2 : 1);
  return {moves, lines, pv, score, depth, ...searchMetrics(rows[0])};
}

export function analyzePosition(engine, moves, nodes, multiPV = 3, root, onProgress) {
  if (!analysisDepths.has(nodes)) throw Error('Invalid analysis budget');
  if (!Number.isInteger(multiPV) || multiPV < 1 || multiPV > 5) throw Error('Invalid line count');
  const {state, tokens} = replay(moves, root);
  if (status(state).done) throw Error('Game finished');
  const width = candidateCount(state, multiPV);
  const args = [root ? fen(root) : '', tokens.join(' '), nodes, analysisDepths.get(nodes), width];
  if (!engine.runLiveAnalysis) {
    if (!nodes || args[3] > 20 || width > 10) throw Error('Reload the site to update the analysis engine.');
    return parseAnalysis(engine.runAnalysis(...args), state, multiPV);
  }
  let latest;
  const output = engine.runLiveAnalysis(...args, report => {
    const batch = liveBatch(report, state, width, multiPV, latest?.depth ?? 0);
    if (!batch) return;
    latest = batch;
    onProgress?.(batch);
  });
  // The engine's tactical check can change the recommended turn after search.
  const movesVerified = parsePlan(output, state);
  const finalReport = output.split(/\r?\n/).findLast(line => line.startsWith('info depth '));
  const result = latest ?? parseAnalysis(output, state, multiPV);
  return {...result, moves: movesVerified, ...(finalReport ? searchMetrics(finalReport) : {})};
}
// Count up to two distinct safe outcomes. Two suffice to rule out an only defence.
export function defences(state, knownUnsafe = false) {
  let unsafe = knownUnsafe;
  const safe = new Map();
  const value = {p:1,n:3,b:3,r:5,q:9,k:100};
  function ordered(s) {
    const gain = m => (value[s.b[m[1]].toLowerCase()] ?? (m[3] === 'ep' ? 1 : 0)) + (value[m[2]] ?? 0);
    return legal(s).sort((a,b) => gain(b) - gain(a));
  }
  function inspect(next, plan) {
    if (kingCapturePlan(next)) unsafe = true;
    else if (safe.size < 2) safe.set(turnKey(next,status(next)),plan);
    return unsafe && safe.size === 2;
  }
  outer: for (const first of ordered(state)) {
    const next = apply(state, first, false);
    if (next.t !== state.t || status(next).done) {
      if (inspect(next,[uci(first)])) break;
    } else {
      for (const second of ordered(next)) {
        if (inspect(apply(next,second,false),[uci(first),uci(second)])) break outer;
      }
    }
  }
  return {safe:safe.size, fallback:safe.values().next().value, unsafe};
}

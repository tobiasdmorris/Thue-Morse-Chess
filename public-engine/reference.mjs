// Keep the rules in sync with the multiplayer rules block in index.html.

// RULES BEGIN
    const glyph = { K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘', P: '♙', k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '\u265F\uFE0E', '.': '' };
    const dirs = { n: [-33, -31, -18, -14, 14, 18, 31, 33], b: [-17, -15, 15, 17], r: [-16, -1, 1, 16], k: [-17, -16, -15, -1, 1, 15, 16, 17] };
    const on = i => i >= 0 && i < 128 && !(i & 0x88), side = p => !p || p === '.' ? 0 : p === p.toUpperCase() ? 1 : -1;
    const sq = i => 'abcdefgh'[i & 7] + (8 - (i >> 4)), idx = s => (8 - Number(s[1])) * 16 + 'abcdefgh'.indexOf(s[0]);
    const color = t => t === 1 ? 'White' : 'Black';
    function turn(n) { let parity = 0; while (n > 0) { parity ^= n % 2; n = Math.floor(n / 2); } return parity ? -1 : 1; }
    function attacks(s, target, by) {
      if (!on(target)) return false;
      const pawn = by === 1 ? 'P' : 'p', knight = by === 1 ? 'N' : 'n', king = by === 1 ? 'K' : 'k';
      for (const d of [-1, 1]) { const f = target + 16 * by + d; if (on(f) && s.b[f] === pawn) return true; }
      for (const d of dirs.n) { const f = target + d; if (on(f) && s.b[f] === knight) return true; }
      for (const d of dirs.k) {
        const f = target + d; if (on(f) && s.b[f] === king) return true;
        const diagonal = dirs.b.includes(d);
        for (let t = f; on(t); t += d) {
          const p = s.b[t]; if (p === '.') continue;
          if (side(p) === by && (p.toLowerCase() === 'q' || p.toLowerCase() === (diagonal ? 'b' : 'r'))) return true;
          break;
        }
      }
      return false;
    }
    function kingAttacked(s, color = s.t) { return attacks(s, s.b.indexOf(color === 1 ? 'K' : 'k'), -color); }
    // Each target belongs to the colour that can capture there: rank 6 for White,
    // rank 3 for Black. A target survives until that colour finishes its turn.
    function epColor(target) { return (target >> 4) === 2 ? 1 : -1; }
    function epTargets(s) { return (Array.isArray(s.ep) ? s.ep : []).filter(target => on(target) && ((target >> 4) === 2 || (target >> 4) === 5) && s.b[target + 16 * epColor(target)] === (epColor(target) === 1 ? 'p' : 'P')); }
    function enPassantMoves(s, targets = epTargets(s)) {
      const out = [];
      for (const t of targets) {
        if (epColor(t) !== s.t || s.b[t] !== '.') continue;
        for (const d of [-1, 1]) { const f = t + 16 * s.t + d; if (on(f) && s.b[f] === (s.t === 1 ? 'P' : 'p')) out.push([f, t, '', 'ep']); }
      }
      return out;
    }
    function repetitionKey(s) {
      const targets = epTargets(s), double = turn(s.n + 1) === s.t;
      // Pending rights created by the current player must survive until handover.
      const relevant = new Set(targets.filter(t => epColor(t) !== s.t));
      const active = targets.filter(t => epColor(t) === s.t);
      if (active.length) {
        const immediate = enPassantMoves(s, active);
        if (!double) { for (const m of immediate) if (validTurnFinish(s, m)) relevant.add(m[1]); }
        else {
          // A capture may be prepared by the first move or made on that move,
          // provided the complete turn can finish safely.
          for (const m of pseudo(s)) {
            if (s.b[m[1]].toLowerCase() === 'k') continue;
            const next = advance(s, m);
            if (m[3] === 'ep' && pseudo(next).some(reply => validTurnFinish(next, reply))) relevant.add(m[1]);
            for (const reply of enPassantMoves(next)) if (validTurnFinish(next, reply)) relevant.add(reply[1]);
            if (active.every(t => relevant.has(t))) break;
          }
        }
      }
      return s.b.join('') + ':' + s.t + ':' + (double ? 2 : 1) + ':' + s.c + ':' + [...relevant].sort((a, b) => a - b).join(',');
    }
    function drawReason(s) {
      // Automatic draws are evaluated only at completed-turn boundaries.
      if (s.n > 0 && turn(s.n - 1) === s.t) return '';
      if (s.half >= 100) return '50-move rule';
      const keys = s.repetitions ?? [];
      if (keys.length >= 3) { const key = keys[keys.length - 1]; let count = 0; for (const k of keys) if (k === key && ++count === 3) return 'threefold repetition'; }
      return '';
    }
    function castleSafe(s, f, t, attacksOnly) {
      const enemy = -s.t, step = t > f ? 1 : -1;
      const handover = s.n + (turn(s.n + 1) === s.t ? 2 : 1);
      const checkDouble = !attacksOnly && turn(handover + 1) === enemy;
      const unsafe = (b, square) => attacks({ b }, square, enemy) ||
        (checkDouble && !!captureRoute({ ...s, b, n: handover, t: enemy, ep: square === f ? [] : epTargets(s) }));
      if (unsafe(s.b, f)) return false;
      const b = s.b.slice(), king = b[f]; b[f] = '.'; b[f + step] = king;
      if (unsafe(b, f + step)) return false;
      b[f + step] = '.'; b[t] = king;
      const rf = step === 1 ? f + 3 : f - 4; b[f + step] = b[rf]; b[rf] = '.';
      return !unsafe(b, t);
    }
    function start() { const b = Array(128).fill('.');['rnbqkbnr', 'pppppppp', '........', '........', '........', '........', 'PPPPPPPP', 'RNBQKBNR'].forEach((r, y) => [...r].forEach((p, x) => b[y * 16 + x] = p)); const s = { b, t: 1, n: 0, c: 15, ep: [], last: null, label: '', half: 0, turnReset: false }; s.repetitions = [repetitionKey(s)]; return s; }
    function pseudo(s, attacksOnly = false) { if (!s.b.includes('K') || !s.b.includes('k')) return []; const out = enPassantMoves(s); for (let f = 0; f < 128; f++) { if (!on(f) || side(s.b[f]) !== s.t) continue; const p = s.b[f].toLowerCase(); const add = (t, flag = '') => { if (p === 'p' && ((t >> 4) === 0 || (t >> 4) === 7)) { for (const q of ['q', 'r', 'b', 'n']) out.push([f, t, q, flag]); } else out.push([f, t, '', flag]); }; if (p === 'p') { const t = f - 16 * s.t; if (on(t) && s.b[t] === '.') { add(t); const u = t - 16 * s.t; if ((f >> 4) === (s.t === 1 ? 6 : 1) && s.b[u] === '.') add(u); } for (const d of [-1, 1]) { const u = t + d; if (!on(u)) continue; if (side(s.b[u]) === -s.t) add(u); } } else { for (const d of (dirs[p] || dirs.k)) for (let t = f + d; on(t); t += d) { if (side(s.b[t]) === s.t) break; add(t); if (s.b[t] !== '.' || p === 'n' || p === 'k') break; } const home = s.t === 1 ? 116 : 4, rook = s.t === 1 ? 'R' : 'r', bits = s.t === 1 ? [1, 2] : [4, 8]; if (p === 'k' && f === home) { if ((s.c & bits[0]) && s.b[f + 3] === rook && s.b[f + 1] === '.' && s.b[f + 2] === '.' && castleSafe(s, f, f + 2, attacksOnly)) add(f + 2, 'castle'); if ((s.c & bits[1]) && s.b[f - 4] === rook && s.b[f - 1] === '.' && s.b[f - 2] === '.' && s.b[f - 3] === '.' && castleSafe(s, f, f - 2, attacksOnly)) add(f - 2, 'castle'); } } } return out; }
    function notation(s, m, options) { const [f, t, promo, flag] = m, p = s.b[f].toUpperCase(), cap = s.b[t] !== '.' || flag === 'ep'; if (flag === 'castle') return t > f ? 'O-O' : 'O-O-O'; let text = ''; if (p !== 'P') { text = p; const other = (options ?? legal(s)).filter(x => x[0] !== f && x[1] === t && s.b[x[0]] === s.b[f]); if (other.length) text += !other.some(x => (x[0] & 7) === (f & 7)) ? sq(f)[0] : !other.some(x => (x[0] >> 4) === (f >> 4)) ? sq(f)[1] : sq(f); } else if (cap) text = sq(f)[0]; return text + (cap ? 'x' : '') + sq(t) + (promo ? '=' + promo.toUpperCase() : ''); }
    function moveBoard(s, m) {
      const [f, t, promo, flag] = m, b = s.b.slice(), piece = b[f];
      b[f] = '.'; b[t] = promo ? (s.t === 1 ? promo.toUpperCase() : promo) : piece;
      if (flag === 'ep') b[t + 16 * s.t] = '.';
      if (flag === 'castle') { const rf = t > f ? f + 3 : f - 4, rt = t > f ? f + 1 : f - 1; b[rt] = b[rf]; b[rf] = '.'; }
      return b;
    }
    function captureRoute(s) {
      const target = s.b.indexOf(s.t === 1 ? 'k' : 'K');
      if (target < 0) return null;
      if (attacks(s,target,s.t)) {
        const direct = pseudo(s, true).find(m=>m[1]===target);
        if (direct) return [direct];
      }
      if (turn(s.n+1)!==s.t) return null;
      for (const first of pseudo(s, true)) {
        if (!attacks({b:moveBoard(s,first)},target,s.t)) continue;
        const next = advance(s,first);
        const second = pseudo(next, true).find(m=>m[1]===target);
        if (second) return [first,second];
      }
      return null;
    }
    function threat(s) {
      const handover=s.n+(turn(s.n+1)===s.t?2:1);
      return captureRoute({...s,n:handover,t:-s.t,ep:[],turnReset:false});
    }
    function inCheck(s) {return kingAttacked(s) || !!threat(s);}
    function validTurnFinish(s, m) {
      if (s.b[m[1]].toLowerCase() === 'k') return false;
      const next = advance(s, m);
      return !kingAttacked(next, s.t) && (turn(next.n + 1) !== next.t || !captureRoute(next));
    }
    function legal(s, firstOnly = false) {
      const moves = pseudo(s), out = [], double = turn(s.n + 1) === s.t;
      for (const m of moves) {
        const capturesKing = s.b[m[1]].toLowerCase() === 'k';
        if(capturesKing) continue;
        if (!double) { if (!validTurnFinish(s, m)) continue; }
        else {
          const next = advance(s, m);
          // An unfinished turn must have a legal completion.
          if (!pseudo(next).some(reply => validTurnFinish(next, reply))) continue;
        }
        out.push(m); if (firstOnly) break;
      }
      return out;
    }
    function advance(s, m) {
      const [f, t, promo, flag] = m, b = moveBoard(s, m), piece = s.b[f], captured = s.b[t]; let c = s.c;
      if (piece === 'K' || captured === 'K') c &= ~3; if (piece === 'k' || captured === 'k') c &= ~12;
      const rookBit = { 119: 1, 112: 2, 7: 4, 0: 8 };
      if (piece.toLowerCase() === 'r') c &= ~(rookBit[f] || 0); if (captured.toLowerCase() === 'r') c &= ~(rookBit[t] || 0);
      const n = s.n + 1, next = turn(n), irreversible = piece.toLowerCase() === 'p' || captured !== '.' || flag === 'ep';
      // Expire the capturing player's rights only at the end of their full turn.
      // Moving or capturing the eligible pawn invalidates its right immediately.
      const ep = epTargets(s).filter(target => {
        const owner = epColor(target), victim = target + 16 * owner;
        return !(owner === s.t && next !== s.t) && f !== victim && b[victim] === (owner === 1 ? 'p' : 'P');
      });
      if (piece.toLowerCase() === 'p' && Math.abs(t - f) === 32) ep.push((t + f) / 2);
      const finished = next !== s.t, reset = Boolean(s.turnReset) || irreversible;
      return { b, t: next, n, c, half: finished ? (reset ? 0 : (s.half ?? 0) + 1) : (s.half ?? 0), turnReset: !finished && reset, ep, last: [f, t], label: '' };
    }
    function checkSuffix(state) {
      const direct = kingAttacked(state);
      if (!direct && !threat(state)) return '';
      const mate = !legal(state, true).length;
      if (!mate && drawReason(state)) return '';
      return (direct ? '' : '"') + (mate ? '#' : '+');
    }
    function apply(s, m, withNotation = true) {
      const result = advance(s, m);
      const finished = result.t !== s.t;
      const irreversible = result.turnReset || (finished && result.half === 0) || result.c !== s.c;
      result.label = withNotation ? color(s.t) + ' · ' + notation(s, m) : '';
      result.repetitions = irreversible ? [] : [...(s.repetitions ?? [])];
      if (finished) result.repetitions.push(repetitionKey(result));
      if (withNotation && finished) result.label += checkSuffix(result);
      return result;
    }
    function status(s, moves) {
      if (!s.b.includes('K')) return { done: true, winner: -1, text: 'Black wins — king captured.' };
      if (!s.b.includes('k')) return { done: true, winner: 1, text: 'White wins — king captured.' };
      const options = moves ?? legal(s, true), direct = kingAttacked(s), checked = direct || !!threat(s);
      if (!options.length && checked) return { done: true, winner: -s.t, text: color(-s.t) + (direct ? ' wins — checkmate.' : ' wins — double-turn checkmate.') };
      const draw = drawReason(s); if (draw) return { done: true, winner: 0, text: 'Draw — ' + draw + '.' };
      if (!options.length) return { done: true, winner: 0, text: 'Draw — stalemate.' };
      return { done: false, text: color(s.t) + ' to move · Ply ' + (s.n + 1) + (direct ? ' · Check' : checked ? ' · Double-turn check' : '') };
    }

    // RULES END

// Capturing a king is a legal finish even if our own king is attacked.
// A first move that enables the capture therefore always has a legal completion.
export function kingCapturePlan(state) {
  const target = state.b.indexOf(state.t === 1 ? 'k' : 'K');
  if (target < 0 || drawReason(state)) return null;
  const double = turn(state.n + 1) === state.t;
  if (!double && !attacks(state, target, state.t)) return null;
  const firstMoves = pseudo(state);
  const direct = firstMoves.find(m => m[1] === target);
  if (direct) return [uci(direct)];
  if (!double) return null;
  for (const first of firstMoves) {
    const next = advance(state, first);
    if (!attacks(next, target, state.t)) continue;
    const capture = pseudo(next).find(m => m[1] === target);
    if (capture) return [uci(first), uci(capture)];
  }
  return null;
}

const LEVELS=[null,{depth:1,ms:90,noise:180,sf:1,sfms:80},{depth:2,ms:220,noise:90,sf:4,sfms:120},{depth:3,ms:650,noise:28,sf:10,sfms:180},{depth:5,ms:1700,noise:5,sf:16,sfms:300},{depth:8,ms:4000,noise:0,sf:20,sfms:500}];
const RATED=[null,{depth:12,nodes:32,noise:220},{depth:12,nodes:128,noise:100},{depth:12,nodes:512,noise:35},{depth:12,nodes:2048,noise:8},{depth:12,nodes:8192,noise:0}];
const VALUE={p:100,n:320,b:335,r:510,q:950,k:20000};
const MATE=1000000;
function evaluate(s){
  let total=0;
  for(let i=0;i<128;i++){
    if(!on(i)||s.b[i]==='.')continue;
    const p=s.b[i].toLowerCase(), c=side(s.b[i]), x=i&7,y=i>>4,advance=c===1?6-y:y-1;
    const center=7-Math.abs(x-3.5)-Math.abs(y-3.5);
    let v=VALUE[p];
    if(p==='p')v+=advance*8+center*4;
    if(p==='n'||p==='b')v+=center*(p==='n'?12:7)+(advance>0?9:0);
    if(p==='r')v+=advance*2;
    if(p==='q')v+=center*2;
    if(p==='k'){
      v-=center*9;
      if(attacks(s,i,-c))v-=s.t===-c?9000:250;
      for(const d of dirs.k){const t=i+d;if(on(t)&&attacks(s,t,-c))v-=12;}
      for(const d of [-1,0,1]){const t=i-16*c+d;if(on(t)&&s.b[t]===(c===1?'P':'p'))v+=22;}
    }
    total+=c*v;
  }
  return total;
}
const uci=m=>sq(m[0])+sq(m[1])+m[2];
function orderScore(s,m){const p=s.b[m[1]].toLowerCase();return (p==='k'?MATE:(VALUE[p]||0)*12-(p==='.'?0:VALUE[s.b[m[0]].toLowerCase()]))+(m[2]?VALUE[m[2]]*5:0)+(m[3]==='castle'?70:0);}
function searchVariant(root,level,hint='',rated=false,rng=Math.random){
  const cfg=typeof level==='object'?level:(rated?RATED:LEVELS)[level], deadline=rated?Infinity:Date.now()+cfg.ms, rootSide=root.t, TIMEOUT={}, table=new Map();let nodes=0;
  const moves=legal(root);
  if(status(root,moves).done)return null;
  if(cfg.blunder>0&&rng()<cfg.blunder)return {move:moves[Math.floor(rng()*moves.length)],depth:0,nodes:0};

  function search(s,depth,alpha,beta,ply){
    if(nodes>= (cfg.nodes??Infinity))throw TIMEOUT; if((++nodes&127)===0&&Date.now()>=deadline)throw TIMEOUT;
    const options=legal(s,depth<=0);
    const st=status(s,options);
    if(st.done)return st.winner*(MATE-ply);
    if(depth<=0)return evaluate(s);
    // Draws depend on the reversible history, not only on the board. Bound key size.
    const key=s.repetitions.length<=9?s.b.join('')+':'+s.n+':'+s.c+':'+[...s.ep].sort((a,b)=>a-b).join(',')+':'+s.half+':'+Number(Boolean(s.turnReset))+':'+[...s.repetitions].sort().join('|'):null;
    const a0=alpha,b0=beta,old=table.get(key);
    if(old&&old.depth>=depth){if(old.flag===0)return old.value;if(old.flag===1)alpha=Math.max(alpha,old.value);else beta=Math.min(beta,old.value);if(alpha>=beta)return old.value;}
    options.sort((a,b)=>(orderScore(s,b)+(old?.best===uci(b)?MATE*2:0))-(orderScore(s,a)+(old?.best===uci(a)?MATE*2:0)));
    let val=s.t===1?-Infinity:Infinity,best='';
    for(const m of options){const v=search(apply(s,m,false),depth-1,alpha,beta,ply+1);
      if(s.t===1){if(v>val){val=v;best=uci(m);}alpha=Math.max(alpha,val);}
      else{if(v<val){val=v;best=uci(m);}beta=Math.min(beta,val);}
      if(alpha>=beta)break;
    }
    if(key!==null&&table.size<100000)table.set(key,{depth,value:val,flag:val<=a0?-1:val>=b0?1:0,best});
    return val;
  }
  let ranked=moves.map(m=>{
    const next=apply(root,m,false),st=status(next);
    let value=st.done?st.winner*(MATE-1):evaluate(next);
    return {m,score:rootSide*value,noise:(rng()*2-1)*cfg.noise};
  });
  const score=x=>x.score+(Math.abs(x.score)>MATE/2?0:x.noise+(uci(x.m)===hint?8:0));
  ranked.sort((a,b)=>score(b)-score(a));let completed=0;
  for(let depth=1;depth<=cfg.depth;depth++){
    try{
      const fresh=[];
      for(const x of ranked){if((Date.now()>=deadline||nodes>=(cfg.nodes??Infinity))&&depth>1)throw TIMEOUT;const v=search(apply(root,x.m,false),depth-1,-Infinity,Infinity,1);fresh.push({...x,score:rootSide*v});}
      fresh.sort((a,b)=>score(b)-score(a));ranked=fresh;completed=depth;
      if(ranked[0].score>MATE/2)break;
    }catch(e){if(e!==TIMEOUT)throw e;break;}
  }
  return {move:ranked[0].m,depth:completed,nodes};
}

function seeded(seed){let a=seed>>>0;return ()=>{a=(a+0x6D2B79F5)>>>0;let t=a;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296;};}
function randomOpening(seed){const rng=seeded(seed);let s=start();for(let n=0;n<4;n++){const moves=legal(s);if(status(s,moves).done)break;s=apply(s,moves[Math.floor(rng()*moves.length)],false);}return s;}

export {inCheck,kingAttacked,captureRoute,threat,pseudo,start,turn,legal,apply,status,idx,sq,uci,repetitionKey,randomOpening,seeded,searchVariant};

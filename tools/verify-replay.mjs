import {spawnSync,spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import assert from 'node:assert/strict';
import {start,legal,apply,status,uci,turn,sq,seeded,idx} from './reference.mjs';
import {binary,replay} from './native.mjs';
const header=['setoption name UCI_Variant value thuemorse','setoption name Use NNUE value false'];
function expectedFen(s,slot){
  const rows=[];
  for(let r=0;r<8;r++){let row='',empty=0;for(let f=0;f<8;f++){const p=s.b[r*16+f];if(p==='.')empty++;else{if(empty)row+=empty;empty=0;row+=p;}}if(empty)row+=empty;rows.push(row);}
  const castling=[1,2,4,8].map((bit,i)=>s.c&bit?'KQkq'[i]:'').join('')||'-';
  const ep=s.ep.map(sq).sort().join(',')||'-';
  return [rows.join('/'),slot%2?'b':'w',castling,ep,String(s.half),String(Math.floor(slot/2)+1)];
}
const commands=[...header], expected=[];
for(let game=0;game<5;game++){
  let state=start(),moves=[],rng=seeded(917+game);
  for(let i=0;i<70&&!status(state).done;i++){
    const options=legal(state),move=options[Math.floor(rng()*options.length)];moves.push(uci(move));state=apply(state,move,false);
    const {tokens}=replay(moves);commands.push('position startpos moves '+tokens.join(' '),'d');expected.push(expectedFen(state,tokens.length));
  }
}
const r=spawnSync(binary,{input:[...commands,'quit',''].join('\n'),encoding:'utf8',timeout:60000,maxBuffer:24*1024*1024});if(r.error)throw r.error;assert.equal(r.status,0,r.stderr);
const actual=[...r.stdout.matchAll(/^Fen: (.*)$/gm)].map(m=>{const parts=m[1].trim().split(/\s+/);parts[3]=parts[3].split(',').sort().join(',');return parts;});assert.equal(actual.length,expected.length);
for(let i=0;i<actual.length;i++)assert.deepEqual(actual[i],expected[i],`Replay position ${i+1}`);
console.log(`PASS: ${actual.length} replayed successor states (board, side, castling, all EP rights, halfmove count and internal ply).`);
// Repeat a reversible knight cycle until the website declares a draw, then
// confirm that native search returns no move from the same full history.
let state=start(),moves=[];
while(!status(state).done&&state.n<100){const white=state.t===1,from=white?(state.b[idx('g1')]==='N'?'g1':'f3'):(state.b[idx('g8')]==='n'?'g8':'f6');const to=({g1:'f3',f3:'g1',g8:'f6',f6:'g8'})[from];const m=legal(state).find(x=>uci(x)===from+to);assert.ok(m);moves.push(uci(m));state=apply(state,m,false);}
assert.match(status(state).text,/threefold repetition/);
const p=spawn(binary,[],{stdio:['pipe','pipe','pipe']});const lines=createInterface({input:p.stdout});
const best=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>{p.kill();reject(Error('Search timeout'))},15000);p.on('error',reject);p.on('exit',code=>{clearTimeout(timer);reject(Error(`Engine exit ${code}`));});lines.on('line',line=>{if(line.startsWith('bestmove ')){clearTimeout(timer);resolve(line);p.kill();}});p.stdin.write([...header,'position startpos moves '+replay(moves).tokens.join(' '),'go depth 1',''].join('\n'));});
assert.match(best,/^bestmove \(none\)/);console.log(`PASS: threefold repetition from ${moves.length} real plies.`);

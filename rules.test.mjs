import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import assert from 'node:assert/strict';
import { test } from 'node:test';
const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
const js=html.split('<script>')[1].split('</script>')[0];
const ctx=createContext({});
runInContext(js.split('// UI')[0]+`
function position(pieces,n=0,c=0){const s=start();s.b.fill('.');for(const [square,piece] of Object.entries(pieces))s.b[idx(square)]=piece;s.n=n;s.t=turn(n);s.c=c;s.repetitions=[repetitionKey(s)];return s;}
function find(s,from,to){return legal(s).find(m=>m[0]===idx(from)&&m[1]===idx(to));}
function move(s,from,to){const m=find(s,from,to);if(!m)throw Error(from+to);return apply(s,m);}
`,ctx);
const run=code=>runInContext(code,ctx);
test('castling prohibits attack on starting, transit and destination squares for both colours and sides',()=>{
  for(const [n,king,rook,enemyKing,enemyRook,from,to,rookSquare,enemySquare,targets] of [
    [0,'K','R','k','r','e1','g1','h1','a8',['e8','f8','g8']],
    [0,'K','R','k','r','e1','c1','a1','h8',['e8','d8','c8']],
    [1,'k','r','K','R','e8','g8','h8','a1',['e1','f1','g1']],
    [1,'k','r','K','R','e8','c8','a8','h1',['e1','d1','c1']]
  ]){
    const pieces={[from]:king,[rookSquare]:rook,[enemySquare]:enemyKing};
    assert.equal(run(`find(position(${JSON.stringify(pieces)},${n},15),'${from}','${to}')[3]`),'castle');
    for(const attack of targets)assert.equal(run(`!!find(position(${JSON.stringify({...pieces,[attack]:enemyRook})},${n},15),'${from}','${to}')`),false);
  }
  assert.equal(run(`!!find(position({e1:'K',h1:'R',a8:'k',f2:'p'},0,1),'e1','g1')`),false); // pawn attacks e1
  assert.equal(run(`!!find(position({e1:'K',a8:'k',e8:'r'}),'e1','e2')`),true); // non-castling check is legal
});
test('position identity includes turn phase, castling rights and only usable en passant',()=>{
  assert.equal(run(`repetitionKey({...start(),n:0})===repetitionKey({...start(),n:5})`),false);
  assert.equal(run(`repetitionKey({...start(),n:0})===repetitionKey({...start(),n:3})`),true);
  assert.equal(run(`repetitionKey({...start(),c:0})===repetitionKey(start())`),false);
  assert.equal(run(`repetitionKey({...start(),ep:idx('d6')})===repetitionKey(start())`),true);
  assert.equal(run(`(()=>{const s=position({a1:'K',h8:'k',e5:'P',d5:'p'});return repetitionKey({...s,ep:idx('d6')})===repetitionKey(s)})()`),false);
});
test('threefold repetition is automatic and survives immutable history and worker serialization',()=>{
  run(`var h=[start()];while(!status(h.at(-1)).done&&h.length<40){const s=h.at(-1),white=s.t===1;const from=white?(s.b[idx('g1')]==='N'?'g1':'f3'):(s.b[idx('g8')]==='n'?'g8':'f6');const to=({g1:'f3',f3:'g1',g8:'f6',f6:'g8'})[from];h.push(move(s,from,to));}`);
  assert.match(run('status(h.at(-1)).text'),/threefold repetition/);
  assert.equal(run('status(h.at(-2)).done'),false);
  assert.equal(run(`searchVariant(h.at(-1),1,'',true)`),null);
  const worker=createContext({postMessage:message=>{worker.result=message;}});
  runInContext(run('variantSource'),worker);worker.msg={s:JSON.parse(run('JSON.stringify(h.at(-1))')),level:1,rated:true};runInContext('onmessage({data:msg})',worker);assert.equal(worker.result.result,null);
});
test('50-move rule counts 100 plies; pawn moves and captures reset it; king capture takes priority',()=>{
  assert.match(run(`status(move({...position({a1:'K',h8:'k',g1:'N'}),half:99},'g1','f3')).text`),/50-move rule/);
  assert.equal(run(`move({...start(),half:99},'e2','e4').half`),0);
  assert.equal(run(`move({...position({a1:'K',h8:'k',g1:'N',f3:'p'}),half:99},'g1','f3').half`),0);
  assert.equal(run(`move({...position({a1:'K',h8:'k',e5:'P',d5:'p'}),ep:idx('d6'),half:99},'e5','d6').half`),0);
  assert.match(run(`status(move({...position({a1:'K',h8:'k',h7:'Q'}),half:99},'h7','h8')).text`),/White wins/);
});
test('history styling and rules legend',()=>{
  assert.ok(!html.includes('King capture · 0 = White, 1 = Black'));
  assert.match(html,/b\.className=history\[i-1\]\.t===1\?'move-white':'move-black'/);
  assert.match(html,/\.history li button\.move-white\{background:#f8f4e9;color:#222/);
  assert.match(html,/\.history li button\.move-black\{background:#292929;color:#fff/);
});

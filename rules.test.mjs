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
  assert.equal(run(`!!find(position({e1:'K',a8:'k',e8:'r'}),'e1','e2')`),false); // final move into check is illegal
});
test('position identity includes turn phase, castling rights and only usable en passant',()=>{
  assert.equal(run(`repetitionKey({...start(),n:0})===repetitionKey({...start(),n:5})`),false);
  assert.equal(run(`repetitionKey({...start(),n:0})===repetitionKey({...start(),n:3})`),true);
  assert.equal(run(`repetitionKey({...start(),c:0})===repetitionKey(start())`),false);
  assert.equal(run(`repetitionKey({...start(),ep:[idx('d6')]})===repetitionKey(start())`),true);
  assert.equal(run(`(()=>{const s=position({a1:'K',h8:'k',e5:'P',d5:'p'});return repetitionKey({...s,ep:[idx('d6')]})===repetitionKey(s)})()`),false);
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
  assert.equal(run(`move({...position({a1:'K',h8:'k',e5:'P',d5:'p'}),ep:[idx('d6')],half:99},'e5','d6').half`),0);
  assert.match(run(`status(move({...position({a1:'K',h8:'k',h7:'Q'}),half:99},'h7','h8')).text`),/White wins/);
});
test('history styling and rules legend',()=>{
  assert.ok(!html.includes('King capture · 0 = White, 1 = Black'));
  assert.match(html,/b\.className=history\[i-1\]\.t===1\?'move-white':'move-black'/);
  assert.match(html,/\.history li button\.move-white\{background:#f8f4e9;color:#222/);
  assert.match(html,/\.history li button\.move-black\{background:#292929;color:#fff/);
});

test('temporary check allowed on first ply only, with a safe continuation',()=>{
  assert.equal(run(`!!find(position({e1:'K',a8:'k',e8:'r'},0),'e1','e2')`),false);
  assert.equal(run(`!!find(position({e1:'K',a8:'k',e8:'r'},5),'e1','e2')`),true);
  run(`var exposed=move(position({d1:'K',a8:'k',e8:'r',h1:'R'},5),'d1','e1')`);
  assert.equal(run('kingAttacked(exposed)'),true);
  assert.equal(run(`!!find(exposed,'h1','h2')`),false);
  assert.equal(run(`!!find(exposed,'e1','f1')`),true);
  assert.equal(run(`kingAttacked(move(exposed,'e1','f1'),1)`),false);
  // An exposed king cannot remain in check with no escape on the second move.
  assert.equal(run(`!!find(position({a1:'K',h8:'k',a8:'r',b8:'r',h2:'P'},5),'h2','h3')`),false);
  // Same restriction applies to exposing a king with a non-king move.
  assert.equal(run(`!!find(position({e1:'K',a8:'k',e8:'r',e2:'R'},0),'e2','f2')`),false);
  assert.equal(run(`!!find(position({e1:'K',a8:'k',e8:'r',e2:'R'},5),'e2','f2')`),true);
});
test('checkmate and stalemate use remaining plies; king capture overrides safety',()=>{
  assert.match(run(`status(position({a1:'K',c2:'k',b2:'q'},0)).text`),/Black wins — checkmate/);
  assert.match(run(`status(position({a1:'K',c2:'k',b3:'q'},0)).text`),/stalemate/);
  assert.equal(run(`status(position({a1:'K',c2:'k',b3:'q'},5)).done`),false); // temporary exposure allows escape
  assert.equal(run(`status(position({a1:'K',c2:'k',b2:'q'},0)).winner`),-1);
  assert.match(run(`status(move(position({a1:'K',h8:'k',h7:'Q'},6),'h7','h8')).text`),/king captured/);
  assert.match(run(`status(move(position({a1:'K',h8:'k',h7:'Q',a8:'r'},6),'h7','h8')).text`),/White wins — king captured/);
});
test('draw at an exposed intermediate position is deferred until king is safe',()=>{
  const expr=`move({...position({d1:'K',a8:'k',e8:'r'},5),half:99},'d1','e1')`;
  assert.equal(run(`status(${expr}).done`),false);
  assert.match(run(`status(move(${expr},'e1','f1')).text`),/50-move rule/);
});
test('search scores checkmate and selects king capture even in check',()=>{
  assert.equal(run(`searchVariant(position({a1:'K',c2:'k',b2:'q'}),1,'',true)`),null);
  assert.equal(run(`(()=>{const s=position({a1:'K',h8:'k',h7:'Q',a8:'r'},6);return uci(searchVariant(s,1,'',true).move)})()`),'h7h8');
});
test('castling is still restricted during the first ply of a double turn',()=>{
  for(const file of ['e','f','g'])assert.equal(run(`!!find(position({e1:'K',h1:'R',a8:'k',${file}8:'r'},5,1),'e1','g1')`),false);
  assert.equal(run(`find(position({e1:'K',h1:'R',a8:'k'},5,1),'e1','g1')[3]`),'castle');
});
test('en passant exposing the king is illegal on a final move and excluded from repetition identity',()=>{
  run(`var epPosition={...position({e1:'K',a8:'k',e8:'r',e5:'P',d5:'p'},0),ep:[idx('d6')]}`);
  assert.equal(run(`!!find(epPosition,'e5','d6')`),false);
  assert.equal(run(`repetitionKey(epPosition)===repetitionKey({...epPosition,ep:[]})`),true);
  assert.equal(run(`!!find({...epPosition,n:5},'e5','d6')`),true);
});
test('self-play scores terminal checkmate as a win for the correct side',()=>{
  runInContext(js.slice(js.indexOf('function seeded('),js.indexOf('// Published ratings only.')),ctx);
  assert.equal(run(`benchmarkGame(position({a1:'K',c2:'k',b2:'q'}),1,1,-1,7).score`),1);
  assert.equal(run(`benchmarkGame(position({a1:'K',c2:'k',b2:'q'}),1,1,1,7).score`),0);
});

test('two pawn double pushes retain both en passant targets through the next turn',()=>{
  run(`var epDouble=move(move(position({a1:'K',h8:'k',e5:'P',d7:'p',f7:'p'},1),'d7','d5'),'f7','f5')`);
  for(const dest of ['d6','f6'])assert.equal(run(`find(epDouble,'e5','${dest}')[3]`),'ep');
  assert.equal(run(`move(epDouble,'e5','d6').b[idx('d5')]`),'.');
  assert.equal(run(`move(epDouble,'e5','f6').b[idx('f5')]`),'.');
  assert.equal(run(`move(epDouble,'a1','b1').ep.length`),0);
});
test('en passant remains available on the second ply; two captures are possible',()=>{
  run(`var epTwo=move(position({a1:'K',h8:'k',e5:'P',d7:'p'},4),'d7','d5')`);
  assert.equal(run(`find(move(epTwo,'a1','b1'),'e5','d6')[3]`),'ep');
  run(`var epBoth={...position({a1:'K',h8:'k',b5:'P',e5:'P',c5:'p',d5:'p'},5),ep:[idx('c6'),idx('d6')]}`);
  assert.equal(run(`move(move(epBoth,'b5','c6'),'e5','d6').b[idx('d5')]`),'.');
  assert.equal(run(`move(move(epBoth,'a1','b1'),'b1','a1').ep.length`),0);
});
test('moving the eligible pawn again invalidates the right; black captures symmetrically',()=>{
  assert.equal(run(`move(move(position({a1:'K',h8:'k',e5:'P',d7:'p'},1),'d7','d5'),'d5','d4').ep.length`),0);
  run(`var blackEp=move(move(position({a1:'K',h8:'k',d2:'P',f2:'P',e4:'p'},5),'d2','d4'),'f2','f4')`);
  for(const dest of ['d3','f3'])assert.equal(run(`find(blackEp,'e4','${dest}')[3]`),'ep');
});

test('king capture overrides king safety on either ply and for either side',()=>{
  for(const n of [0,5,6]){
    const expr=`move(position({a1:'K',h8:'k',h7:'Q',a8:'r'},${n}),'h7','h8')`;
    assert.equal(run(`kingAttacked(${expr},1)`),true);
    assert.equal(run(`status(${expr}).winner`),1);
    assert.equal(run(`legal(${expr}).length`),0);
  }
  for(const n of [1,2,4]){
    const expr=`move(position({h8:'k',a1:'K',a2:'q',h1:'R'},${n}),'a2','a1')`;
    assert.equal(run(`kingAttacked(${expr},-1)`),true);
    assert.equal(run(`status(${expr}).winner`),-1);
  }
  assert.equal(run(`status(move(position({e1:'K',e2:'k',e8:'r'}),'e1','e2')).winner`),1);
});
test('a double turn may have king capture as its only legal completion',()=>{
  run(`var forcedCapture=move(position({a1:'K',h8:'k',a8:'r',b8:'r',h6:'N'},5),'h6','f7')`);
  assert.equal(run(`kingAttacked(forcedCapture,1)`),true);
  assert.equal(run(`legal(forcedCapture).length`),1);
  assert.equal(run(`uci(legal(forcedCapture)[0])`),'f7h8');
  assert.equal(run(`status(move(forcedCapture,'f7','h8')).winner`),1);
  const worker=createContext({postMessage:message=>{worker.result=message;}});
  runInContext(run('variantSource'),worker);
  worker.msg={s:JSON.parse(run('JSON.stringify(forcedCapture)')),level:1,rated:true};
  runInContext('onmessage({data:msg})',worker);
  assert.equal(worker.result.result.move[1],run(`idx('h8')`));
});

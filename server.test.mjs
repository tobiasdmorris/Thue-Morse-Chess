import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from './server.mjs';
import { randomBytes } from 'node:crypto';
const token=()=>randomBytes(16).toString('hex');

function sourceBetween(html, begin, end) {
  const first = html.search(begin);
  assert.ok(first >= 0, 'Missing start marker ' + begin);
  const source = html.slice(first);
  const last = source.search(end);
  assert.ok(last > 0, 'Missing end marker ' + end);
  return source.slice(0, last);
}

function styleText(html) {
  return [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)]
    .map(match => match[1]).join('\n')
    .replace(/\s+/g, ' ')
    .replace(/\s*([{}:;,()>])\s*/g, '$1')
    .replace(/;}/g, '}');
}

const ix=s=>(8-Number(s[1]))*16+'abcdefgh'.indexOf(s[0]);
const move=(a,b)=>[ix(a),ix(b),'',''];
test('private room, synchronized Thue–Morse turns, auth, refresh, resignation and mate',async t=>{
 const server=createApp();await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>server.close());
 const base=`http://127.0.0.1:${server.address().port}/api/rooms`,w=token(),b=token(),outsider=token();
 async function call(path,who,data){const r=await fetch(base+path,{method:data===undefined?'GET':'POST',headers:{Authorization:'Bearer '+who,'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data)});return [r.status,await r.json()];}
 const [code,created]=await call('',w,{color:1});assert.equal(code,201);const path='/'+created.id;assert.equal(created.color,1);assert.equal(created.joined,false);
 assert.equal((await call(path+'/move',w,{ply:0,move:move('e2','e4')}))[0],409);
 const [joined,guest]=await call(path+'/join',b,{});assert.equal(joined,200);assert.equal(guest.color,-1);
 assert.equal((await call(path+'/join',outsider,{}))[0],409);assert.equal((await call(path,outsider))[0],403);
 assert.equal((await call(path+'/move',b,{ply:0,move:move('e7','e5')}))[0],403);
 assert.equal((await call(path+'/move',w,{ply:0,move:move('e2','e5')}))[0],400);
 const sequence=[[w,'b1','c3'],[b,'g8','f6'],[b,'b8','c6'],[w,'c3','b5']];
 for(let n=0;n<sequence.length;n++){
   const [who,a,z]=sequence[n];
   if(n===2){assert.equal((await call(path+'/move',b,{ply:2,move:move('h4','e1')}))[0],400);assert.equal((await call(path+'/move',b,{ply:1,move:move('h4','f2')}))[0],409);}
   const [c,s]=await call(path+'/move',who,{ply:n,move:move(a,z)});assert.equal(c,200);assert.equal(s.moves.length,n+1);
 }
 const [,reconnected]=await call(path+'/join',w,{});assert.equal(reconnected.moves.length,4);assert.equal(reconnected.color,1);
 assert.equal((await call(path+'/move',b,{ply:4,move:move('a7','a6')}))[0],409);
 // A check at the start of a double turn can be ignored temporarily, not at its end.
 const w2=token(),b2=token(),[,room2]=await call('',w2,{color:1}),path2='/'+room2.id;await call(path2+'/join',b2,{});
 const checkSeq=[[w2,'e2','e4'],[b2,'e7','e5'],[b2,'d8','h4'],[w2,'a2','a3'],[b2,'h4','f2'],[w2,'g1','h3']];
 for(let n=0;n<checkSeq.length;n++){const [who,a,z]=checkSeq[n];assert.equal((await call(path2+'/move',who,{ply:n,move:move(a,z)}))[0],200);}
 assert.equal((await call(path2+'/move',w2,{ply:6,move:move('a3','a4')}))[0],400);
 assert.equal((await call(path2+'/move',w2,{ply:6,move:move('h3','f2')}))[0],200);
 const [,other]=await call('',w,{color:1});assert.equal(other.id,created.id); // create retry
 const [,fresh]=await call('',token(),{color:-1});const newPath='/'+fresh.id;
 await call(newPath+'/join',outsider,{});const [,resigned]=await call(newPath+'/resign',outsider,{});assert.equal(resigned.result.winner,-1);
 assert.equal((await call(newPath+'/move',outsider,{ply:0,move:move('e2','e4')}))[0],409);
});

test('online threefold repetition ends the room and prevents further moves',async t=>{
 const server=createApp();await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>server.close());
 const base=`http://127.0.0.1:${server.address().port}/api/rooms`,w=token(),b=token();
 async function call(path,who,data){const r=await fetch(base+path,{method:data===undefined?'GET':'POST',headers:{Authorization:'Bearer '+who,'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data)});return [r.status,await r.json()];}
 const [,created]=await call('',w,{color:1});const path='/'+created.id;await call(path+'/join',b,{});
 const {readFileSync}=await import('node:fs');const {createContext,runInContext}=await import('node:vm');
 const html=readFileSync(new URL('./index.html',import.meta.url),'utf8'),ctx=createContext({});
 runInContext(html.split('// RULES BEGIN')[1].split('// RULES END')[0]+'\nthis.rules={start,legal,apply,status};',ctx);
 const rules=ctx.rules;let s=rules.start();
 while(!rules.status(s).done&&s.n<40){const white=s.t===1,from=white?(s.b[ix('g1')]==='N'?'g1':'f3'):(s.b[ix('g8')]==='n'?'g8':'f6'),to=({g1:'f3',f3:'g1',g8:'f6',f6:'g8'})[from];const m=move(from,to);const [code]=await call(path+'/move',white?w:b,{ply:s.n,move:m});assert.equal(code,200);s=rules.apply(s,m);}
 assert.match(rules.status(s).text,/threefold repetition/);
 const [rejected]=await call(path+'/move',s.t===1?w:b,{ply:s.n,move:rules.legal(s)[0]});assert.equal(rejected,409);
 const [,snapshot]=await call(path,s.t===1?w:b);assert.equal(snapshot.moves.length,s.n);
 assert.equal((await call(path+'/resign',w,{}))[0],409);
});

test('draw offers are authenticated, decline on opponent move, and end by agreement only on acceptance',async t=>{
 const server=createApp();await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>server.close());
 const base=`http://127.0.0.1:${server.address().port}/api/rooms`,w=token(),b=token();
 async function call(path,who,data){const r=await fetch(base+path,{method:data===undefined?'GET':'POST',headers:{Authorization:'Bearer '+who,'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data)});return [r.status,await r.json()];}
 const [,created]=await call('',w,{color:1}),path='/'+created.id;
 assert.equal((await call(path+'/offer-draw',w,{}))[0],409);
 await call(path+'/join',b,{});
 assert.equal((await call(path+'/offer-draw',token(),{}))[0],403);
 const [,offered]=await call(path+'/offer-draw',w,{}),id=offered.drawOffer.id;
 assert.equal(offered.drawOffer.by,1);assert.equal(offered.result,null);
 assert.equal((await call(path+'/accept-draw',w,{offerId:id}))[0],403);
 assert.equal((await call(path+'/offer-draw',b,{}))[0],409);
 assert.equal((await call(path,b))[1].drawOffer.id,id);
 assert.equal((await call(path+'/decline-draw',b,{offerId:id}))[1].drawOffer,null);
 const [,second]=await call(path+'/offer-draw',w,{});
 assert.equal((await call(path+'/accept-draw',b,{offerId:id}))[0],409);
 assert.equal((await call(path+'/move',w,{ply:0,move:move('e2','e4')}))[1].drawOffer.id,second.drawOffer.id);
 assert.equal((await call(path+'/move',b,{ply:1,move:move('e7','e5')}))[1].drawOffer,null);
 const [,third]=await call(path+'/offer-draw',b,{});
 const [,accepted]=await call(path+'/accept-draw',w,{offerId:third.drawOffer.id});
 assert.deepEqual(accepted.result,{winner:0,reason:'agreement'});assert.equal(accepted.drawOffer,null);
 assert.deepEqual((await call(path,b))[1].result,accepted.result);
 assert.equal((await call(path+'/move',b,{ply:2,move:move('d7','d5')}))[0],409);
});


test('online double-turn checkmate ends the game with both kings present',async t=>{
 const server=createApp();await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>server.close());
 const base=`http://127.0.0.1:${server.address().port}/api/rooms`,w=token(),b=token();
 async function call(path,who,data){const r=await fetch(base+path,{method:data===undefined?'GET':'POST',headers:{Authorization:'Bearer '+who,'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data)});return [r.status,await r.json()];}
 const [,created]=await call('',w,{color:1}),path='/'+created.id;await call(path+'/join',b,{});
 const seq=[[w,'e2','e4'],[b,'g8','f6'],[b,'f6','e4'],[w,'d1','g4']];
 for(const [n,[who,a,z]] of seq.entries()){
   const [code,snapshot]=await call(path+'/move',who,{ply:n,move:move(a,z)});
   assert.equal(code,200,JSON.stringify(snapshot));
   assert.equal(snapshot.moves.length,n+1);
 }
 // Board-derived results are reconstructed from the synchronized move list;
 // the separate result field is reserved for resignation and draw agreement.
 const [,result]=await call(path,b);
 const {readFileSync}=await import('node:fs'),{createContext,runInContext}=await import('node:vm');
 const html=readFileSync(new URL('./index.html',import.meta.url),'utf8'),ctx=createContext({moves:result.moves});
 runInContext(html.split('// RULES BEGIN')[1].split('// RULES END')[0],ctx);
 assert.equal(runInContext('status(moves.reduce((s,m)=>apply(s,m),start())).winner',ctx),1);
 assert.match(runInContext('status(moves.reduce((s,m)=>apply(s,m),start())).text',ctx),/double-turn checkmate/);
 assert.equal((await call(path+'/move',b,{ply:4,move:move('f7','f5')}))[0],409);
});

test('computer profiles and slider expose Levels 1–14 with approximate Elo', async () => {
  const {readFileSync}=await import('node:fs');
  const {runInNewContext}=await import('node:vm');
  const {profiles}=await import('./public-engine/profiles.mjs');
  assert.deepEqual(Object.keys(profiles).map(Number),Array.from({length:14},(_,i)=>i+1));
  const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
 const source=sourceBetween(html,/let\s+ratingsLoading\b/,/\/\/ Server-authoritative online play/);
  const elements=Object.fromEntries(['strength','strengthValue','strengthMin','strengthMax'].map(id=>[id,{value:0,setAttribute(){}}]));
  const context={profiles,$:id=>elements[id]};
  runInNewContext(source+';publishedProfiles=profiles;updateStrengthOptions(profiles);',context);
  assert.equal(elements.strength.max,'13');
  assert.equal(elements.strengthMin.textContent,'Level 1');
  assert.equal(elements.strengthMax.textContent,'Level 14');
  for(let i=0;i<14;i++){
    elements.strength.value=String(i);
    assert.equal(runInNewContext('updateStrengthLabel();profileForLevel(selectedStrength())',context),profiles[i+1].profile);
    assert.equal(elements.strengthValue.textContent,'Level '+(i+1)+' (~'+((i+1)*200)+' Elo)');
    assert.equal(profiles[i+1].estimatedElo,undefined);
  }
});

test('move sounds distinguish captures, castling, end-of-turn check and mate', async () => {
 const {readFileSync}=await import('node:fs');
 const {runInNewContext}=await import('node:vm');
 const {position}=await import('./tools/fixtures.mjs');
 const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
 const rules=html.split('// RULES BEGIN')[1].split('// RULES END')[0];
 const sounds=html.split('// MOVE SOUNDS START')[1].split('// MOVE SOUNDS END')[0];
 runInNewContext(rules+sounds+`
 function expectSound(s,from,to,expected){
   const m=legal(s).find(m=>m[0]===idx(from)&&m[1]===idx(to));
   assert.ok(m,from+to);assert.equal(moveSoundKind(s,m,apply(s,m,false)),expected);
 }
 expectSound(start(),'e2','e4','move');
 expectSound(position({a1:'K',h8:'k',a2:'R',a3:'p'}),'a2','a3','capture');
 expectSound(position({e1:'K',h1:'R',a8:'k'},0,1),'e1','g1','castle');
 expectSound(position({a1:'K',h8:'k',g2:'R'}),'g2','h2','check');
 expectSound(position({a1:'K',h8:'k',g2:'R'},5),'g2','h2','move');
 expectSound(position({a1:'K',h8:'k',g2:'R'},6),'g2','h2','win');
 expectSound(position({a1:'K',h8:'k',e5:'P',d5:'p'},3,0,['d6']),'e5','d6','capture');
 expectSound(position({a1:'K',e8:'k',c3:'N'},3),'c3','b5','check');
 `,{assert,position});
});

test('right mouse chord cancels a held piece without a move or annotation', async () => {
 const {readFileSync}=await import('node:fs');
 const {runInNewContext}=await import('node:vm');
 const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
 const source=sourceBetween(html,/let\s+drag\s*=\s*null\s*,/,/function\s+renderOutsideCoordinates\b/);
 runInNewContext(`
 const trial=null,events=new Map();
 const target=name=>({addEventListener(type,fn,options){const key=name+':'+type;const entries=events.get(key)||[];entries.push({fn,capture:options===true});events.set(key,entries);}});
 const window=target('window'),board=target('board');
 let captured=null,renders=0,commits=0,removed=0,sourceRestored=0;
 Object.assign(board,{append(){},hasPointerCapture:id=>captured===id,setPointerCapture:id=>captured=id,releasePointerCapture(){captured=null;}});
 const from={dataset:{square:'100'},classList:{remove(){sourceRestored++;}},getBoundingClientRect:()=>({width:50}),closest(){return this;}};
 const to={dataset:{square:'68'},closest(){return this;}};
 const ghost={style:{},remove(){removed++;}};
 const document={body:{append(){}},elementFromPoint:()=>to,createElementNS:()=>({setAttribute(){},append(){},replaceChildren(){},getBoundingClientRect:()=>({left:0,top:0,right:400,bottom:400,width:400,height:400})})};
 const position={b:{100:'P'},t:1},history=[position],cursor=0,boardOrientation=1,config={},pending=null;
 let selected=-1;
 const $=()=>board,allowsDrag=()=>true,allowsClick=()=>true,viewingHistory=()=>false,isBotTurn=()=>false,onlineBlocked=()=>false,finished=()=>({done:false}),side=()=>1,pieceImage=()=>ghost,render=()=>renders++,legal=()=>[[100,68]],choose=()=>commits++,resetSelection=()=>{selected=-1;};
 function fire(name,type,props={}){
  const event={button:0,buttons:1,pointerId:1,isPrimary:true,target:from,clientX:10,clientY:10,detail:1,preventDefault(){this.prevented=true;},stopImmediatePropagation(){this.stopped=true;},...props};
  for(const {fn} of (events.get(name+':'+type)||[]).slice().sort((a,b)=>Number(b.capture)-Number(a.capture))){fn(event);if(event.stopped)break;}
  return event;
 }
 `+source+`
 // Browser chord: no second pointerdown, only mousedown for right button.
 fire('window','pointerdown');fire('board','pointerdown');
 fire('window','pointermove',{clientX:30});
 assert.equal(drag.active,true);assert.equal(selected,100);assert.equal(captured,1);
 const right=fire('window','mousedown',{button:2,buttons:3});
 assert.ok(right.prevented&&right.stopped);assert.equal(drag,null);assert.equal(selected,-1);assert.equal(captured,null);
 assert.equal(removed,1);assert.equal(sourceRestored,1);assert.ok(renders>=2);
 assert.ok(fire('window','contextmenu',{button:2}).prevented);
 fire('window','pointermove',{clientX:80,buttons:1});fire('window','pointerup',{clientX:80,buttons:0});
 assert.equal(commits,0);assert.equal(markedSquares.size,0);assert.equal(markedArrows.size,0);
 assert.ok(fire('board','click').stopped);
 // A fresh normal right click still toggles a square annotation.
 fire('window','pointerdown',{button:2,buttons:2});fire('board','pointerdown',{button:2,buttons:2});
 fire('window','pointerup',{button:2,buttons:0});assert.equal(markedSquares.size,1);
 // A fresh left drag still completes a legal move.
 fire('window','pointerdown');fire('board','pointerdown');fire('window','pointermove',{clientX:40});
 fire('window','pointerup',{clientX:80,buttons:0});assert.equal(commits,1);
 // Cancellation also works before the drag threshold is reached.
 fire('window','pointerdown');fire('board','pointerdown');assert.equal(drag.active,false);
 fire('window','mousedown',{button:2,buttons:3});fire('window','pointerup',{buttons:0});
 assert.equal(drag,null);assert.equal(commits,1);assert.equal(selected,-1);
 `,{assert});
});

test('analysis history replay preserves original moves and branches only on divergence',async()=>{
 const {readFileSync}=await import('node:fs'),{runInNewContext}=await import('node:vm');
 const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
 const rules=html.split('// RULES BEGIN')[1].split('// RULES END')[0];
 const analysis=html.split('// ANALYSIS MODE START')[1].split(/let\s+originalAnalysis\s*=/)[0];
 runInNewContext(rules+"\nconst uci=m=>sq(m[0])+sq(m[1])+m[2];\n"+analysis+`
 const moves=['b1c3','g8f6','a7a5','c3b5'];
 const original=replayAnalysisMoves(moves);
 assert.equal(historyMoves(original).join(' '),moves.join(' '));
 const same=extendAnalysisLine(original,1,['g8f6']);
 assert.equal(same.at,2);assert.equal(same.line.length,5);
 const variation=extendAnalysisLine(original,1,['d7d5','c7c6']);
 assert.equal(variation.at,3);assert.equal(historyMoves(variation.line).join(' '),'b1c3 d7d5 c7c6');
 assert.equal(historyMoves(original).join(' '),moves.join(' '));assert.equal(original.length,5);
 assert.equal(variation.line.at(-1).t,1);
 assert.throws(()=>extendAnalysisLine(original,1,['e2e4']),/Illegal analysis continuation/);
 assert.throws(()=>replayAnalysisMoves(['b1c3','e2e4']),/Illegal move at ply 2/);
 assert.throws(()=>replayAnalysisMoves(['pass']),/Invalid move at ply 1/);
 assert.equal(historyMoves(replayAnalysisMoves(historyMoves(variation.line))).join(' '),historyMoves(variation.line).join(' '));
 `,{assert});
});

test('analysis transport reports White-relative score, legal PV without virtual passes, and full recommended turn',async()=>{
 const {parseAnalysis,replay,analyzePosition}=await import('./public-engine/transport.mjs');
 const {state}=replay(['b1c3']);
 const output=[
  'info depth 5 multipv 1 score cp 150 nodes 2345 pv d7d5 pass c7c6',
  'info depth 6 multipv 1 score cp 999 lowerbound nodes 3000 pv d7d5 pass c7c6',
  'info string bestturn g8f6 a7a6','bestmove g8f6'
 ].join('\n');
 const data=parseAnalysis(output,state);
 assert.deepEqual(data,{moves:['g8f6','a7a6'],pv:['d7d5','c7c6'],score:{type:'cp',value:-150},depth:5,nodes:2345,lines:[{rank:1,pv:['d7d5','c7c6'],score:{type:'cp',value:-150},depth:5,nodes:2345}]});
 const mate=parseAnalysis(output.replace('cp 150','mate -2'),state);
 assert.deepEqual(mate.score,{type:'mate',value:2});
 const truncated=parseAnalysis(output.replace('d7d5 pass c7c6','d7d5 c7c6'),state);
 assert.deepEqual(truncated.pv,['d7d5']);
 const fallback=parseAnalysis('info string bestturn g8f6 a7a6\nbestmove g8f6',state);
 assert.equal(fallback.score,null);assert.deepEqual(fallback.moves,data.moves);
 const engine={runAnalysis(...args){assert.deepEqual(args,['','b1c3',131072,20,1]);return output;}};
 assert.deepEqual(analyzePosition(engine,['b1c3'],131072,1),data);
 assert.throws(()=>analyzePosition(engine,['b1c3'],1),/Invalid analysis budget/);
 assert.throws(()=>parseAnalysis('info string bestturn g8f6\nbestmove g8f6',state));
});


test('turn-pair notation groups real plies, including mid-turn variations',async()=>{
 const {readFileSync}=await import('node:fs'),{runInNewContext}=await import('node:vm');
 const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
 const rules=html.split('// RULES BEGIN')[1].split('// RULES END')[0];
 const notation=sourceBetween(html,/const\s+moveNumbers\b/,/function\s+renderMoveLabel\b/);
 const replay=html.split('// ANALYSIS MODE START')[1].split(/let\s+originalAnalysis\s*=/)[0];
 const labels=html.slice(html.indexOf('function lineLabels('),html.indexOf('function formatEvaluation('));
 runInNewContext(rules+"\nconst uci=m=>sq(m[0])+sq(m[1])+m[2];\n"+notation+replay+labels+`
 const states=replayAnalysisMoves(['e2e4','e7e5','d7d5','g1f3','b8c6','b1c3','f1b5','g8f6','c8d7']);
 const entries=historyEntries(states);
 assert.equal(groupedNotation(entries),'1. e4; e5, d5 2. Nf3"+; Nc6 3. Nc3, Bb5"+; Nf6, Bd7');
 assert.equal(groupedNotation(entries.slice(1,4)),'1... e5, d5 2. Nf3"+');
 assert.equal(groupedNotation(entries.slice(2,4)),'1... …, d5 2. Nf3"+');
 assert.equal(groupedNotation(entries.slice(6,9)),'3. …, Bb5"+; Nf6, Bd7');
 assert.equal(groupedNotation(lineLabels(states[1],['e7e5','d7d5','g1f3'])), '1... e5, d5 2. Nf3"+');
 assert.equal(historyMoves(states).length,9);
 `,{assert});
});

test('MultiPV selects the latest complete common-depth batch, not mixed or bound scores',async()=>{
 const {parseAnalysis,replay,analyzePosition}=await import('./public-engine/transport.mjs');
 const {state}=replay(['b1c3']);
 const reports=[
  'info depth 4 multipv 1 score cp 150 nodes 500 pv d7d5 pass c7c6',
  'info depth 4 multipv 2 score cp 100 nodes 500 pv e7e6 pass d7d5',
  'info depth 4 multipv 3 score cp 50 nodes 500 pv g8f6 pass a7a6',
  'info depth 5 multipv 1 score cp 200 nodes 600 pv d7d5 pass c7c6',
  'info depth 5 multipv 2 score cp 110 upperbound nodes 600 pv e7e6 pass d7d5',
  'info depth 4 multipv 3 score cp 50 nodes 600 pv g8f6 pass a7a6',
  'info string bestturn d7d5 c7c6','bestmove d7d5'
 ].join('\n');
 const result=parseAnalysis(reports,state,3);
 assert.equal(result.lines.length,3);assert.equal(result.depth,4);
 assert.deepEqual(result.lines.map(x=>x.score.value),[-150,-100,-50]);
 assert.deepEqual(result.lines.map(x=>x.pv),[['d7d5','c7c6'],['e7e6','d7d5'],['g8f6','a7a6']]);
 assert.equal(parseAnalysis(reports,state,1).depth,5);
 assert.throws(()=>analyzePosition({},['b1c3'],131072,6),/Invalid line count/);
});

test('TPGN exports and imports grouped SAN, headers, partial turns, and completed games',async()=>{
 const {readFileSync}=await import('node:fs'),{runInNewContext}=await import('node:vm');
 const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
 const rules=html.split('// RULES BEGIN')[1].split('// RULES END')[0];
 const notation=sourceBetween(html,/const\s+moveNumbers\b/,/function\s+renderMoveLabel\b/);
 const replay=html.split('// ANALYSIS MODE START')[1].split(/let\s+analysisRecord\s*=/)[0];
 runInNewContext(rules+"\nconst uci=m=>sq(m[0])+sq(m[1])+m[2];\n"+notation+replay+`
 const moves=['e2e4','e7e5','d7d5','g1f3','b8c6','b1c3','f1b5','g8f6','c8d7'];
 const tags={White:'White "quoted"',Black:'Black '+String.fromCharCode(92)+' name',Date:'2026.12.17'};
 for(let n=0;n<=moves.length;n++){
   const part=moves.slice(0,n),states=replayAnalysisMoves(part),text=encodeTpgn(states,tags);
   const parsed=decodeTpgn(text);assert.equal(parsed.moves.join(' '),part.join(' '));
   assert.equal(parsed.tags.White,tags.White);assert.equal(parsed.tags.Black,tags.Black);assert.equal(parsed.result,'*');
 }
 const text=encodeTpgn(replayAnalysisMoves(moves),tags);
 assert.ok(text.includes('1. e4; e5, d5 2. Nf3"+; Nc6 3. Nc3, Bb5"+; Nf6, Bd7 *'));
 assert.equal(decodeTpgn('1. e4 {comment}; e5 $1, d5 *').moves.join(' '),'e2e4 e7e5 d7d5');
 const mate=['b1c3','g8f6','b8c6','c3b5'];
 const won=encodeTpgn(replayAnalysisMoves(mate));assert.match(won,/Nb5"# 1-0/);
 assert.equal(decodeTpgn(won).moves.join(' '),mate.join(' '));assert.equal(decodeTpgn(won).result,'1-0');
 for (const [record,marker] of [['1. e4; Nf6, c5 2. Qg4"+ *','"+'],['1. Nc3; f6, c5 2. Nb5"# 1-0','"#']]) {
   const parsed=decodeTpgn(record);
   assert.ok(encodeTpgn(replayAnalysisMoves(parsed.moves)).endsWith(record+'\\n'));
   assert.throws(()=>decodeTpgn(record.replace(marker,marker[1])),/Illegal/);
   assert.throws(()=>decodeTpgn(record.replace(marker,marker[1]+'"')),/Illegal/);
   assert.throws(()=>decodeTpgn(record.replace(marker,marker==='"+'?'"#':'"+')),/Illegal/);
 }
 assert.throws(()=>decodeTpgn('1. e4"+ *'),/Illegal/);
 assert.throws(()=>decodeTpgn('1. e4; Nf6"+, c5 *'),/Illegal/);
 const direct='1. f3; e5, Qh4+ *';
 assert.ok(encodeTpgn(replayAnalysisMoves(decodeTpgn(direct).moves)).includes(direct));
 assert.throws(()=>decodeTpgn(direct.replace('Qh4+','Qh4"+')),/Illegal/);
 const root=start();
 root.b.fill('.');root.c=0;root.n=3;
 for(const [square,piece] of [['a8','k'],['c7','K'],['h1','R']])root.b[idx(square)]=piece;
 const rook=legal(root).find(m=>uci(m)==='h1a1');
 const final=apply(root,rook);
 assert.equal(final.label,'White · Ra1#');
 assert.equal(tpgnSan(root,rook,final),'Ra1#');
 const resignation=encodeTpgn(replayAnalysisMoves(moves),{Termination:'resignation'},'1-0');
 assert.equal(decodeTpgn(resignation).result,'1-0');assert.equal(decodeTpgn(resignation).tags.Termination,'resignation');
 assert.throws(()=>decodeTpgn('1. e4; e5; d5 *'),/Expected/);
 assert.throws(()=>decodeTpgn('1. e5 *'),/Illegal/);
 assert.throws(()=>decodeTpgn('1. e4+ *'),/Illegal/);
 assert.throws(()=>decodeTpgn('1. e4'),/Missing TPGN result/);
 assert.throws(()=>decodeTpgn('[Variant "Standard"]\\n1. e4 *'),/Unsupported variant/);
 assert.throws(()=>decodeTpgn('[Result "0-1"]\\n1. e4 *'),/does not match/);
 assert.throws(()=>decodeTpgn(won.replaceAll('1-0','0-1')),/contradicts/);
 assert.throws(()=>decodeTpgn('1. e4 (1. d4) *'),/variation trees/);
 // Randomly sample complete legal histories, including unusual captures and checks.
 let random=7293;const rng=()=>{random=(random*1664525+1013904223)>>>0;return random/4294967296;};
 for(let i=0;i<8;i++){
   const states=[start()];while(states.length<65&&!status(states.at(-1)).done){const state=states.at(-1),options=legal(state);states.push(apply(state,options[Math.floor(rng()*options.length)]));}
   const record=decodeTpgn(encodeTpgn(states));assert.equal(record.moves.join(' '),historyMoves(states).join(' '));
 }
 `,{assert});
});

test('mate scores count numbered turn pairs instead of engine passes and plies',async()=>{
 const {numberedMateDistance,parseAnalysis,replay}=await import('./public-engine/transport.mjs');
 // Black's two real moves (plus one internal pass) are in numbered move 1.
 assert.equal(numberedMateDistance(1,2),1);
 // White's initial move, Black's double turn, then White's next move: numbered moves 1–2.
 assert.equal(numberedMateDistance(0,3),2);
 // Both moves of White's double turn and both moves of Black's double turn share move 3.
 assert.equal(numberedMateDistance(5,2),1);
 assert.equal(numberedMateDistance(5,-3),-1);
 // Mid-turn positions are counted starting at their current numbered move.
 assert.equal(numberedMateDistance(6,1),1);
 assert.equal(numberedMateDistance(6,-2),-1);
 assert.equal(numberedMateDistance(0,0),0);
 const {state}=replay(['b1c3']);
 const output='info depth 5 multipv 1 score mate 2 nodes 2345 pv d7d5 pass c7c6\ninfo string bestturn d7d5 c7c6\nbestmove d7d5';
 assert.deepEqual(parseAnalysis(output,state).score,{type:'mate',value:-1});
});

test('analysis groups equivalent completed double turns and fills from extra candidates',async()=>{
 const {parseAnalysis,replay,analysisTurnKey,analyzePosition}=await import('./public-engine/transport.mjs');
 const {state}=replay(['b1c3']);
 assert.equal(analysisTurnKey(state,['g8f6','a7a6']),analysisTurnKey(state,['a7a6','g8f6']));
 assert.equal(analysisTurnKey(state,['d7d5','e7e5']),analysisTurnKey(state,['e7e5','d7d5']));
 assert.notEqual(analysisTurnKey(state,['g8f6','a7a6']),analysisTurnKey(state,['g8f6','c7c6']));
 const {position}=await import('./tools/fixtures.mjs');
 const pieces={a1:'K',h8:'k',e5:'p',d4:'P'};
 const capturePosition=position(pieces,1);
 assert.equal(analysisTurnKey(capturePosition,['h8g7','e5d4']),analysisTurnKey(capturePosition,['e5d4','h8g7']));
 // Neither order can trigger a draw before the turn finishes.
 const drawBoundary=position(pieces,1,0,[],99);
 assert.equal(analysisTurnKey(drawBoundary,['h8g7']),null);
 assert.equal(analysisTurnKey(drawBoundary,['h8g7','e5d4']),analysisTurnKey(drawBoundary,['e5d4','h8g7']));
 assert.equal(analysisTurnKey(state,['g8f6']),null);
 const reports=[
  'info depth 6 multipv 1 score cp 100 nodes 500 pv g8f6 pass a7a6',
  'info depth 6 multipv 2 score cp 99 nodes 500 pv a7a6 pass g8f6',
  'info depth 6 multipv 3 score cp 80 nodes 500 pv d7d5 pass c7c6',
  'info depth 6 multipv 4 score cp 79 nodes 500 pv c7c6 pass d7d5',
  'info depth 6 multipv 5 score cp 70 nodes 500 pv e7e6 pass d7d5',
  'info string bestturn g8f6 a7a6','bestmove g8f6'
 ].join('\n');
 const result=parseAnalysis(reports,state,3);
 assert.deepEqual(result.lines.map(x=>x.rank),[1,3,5]);
 assert.deepEqual(result.lines.map(x=>x.pv),[['g8f6','a7a6'],['d7d5','c7c6'],['e7e6','d7d5']]);
 assert.deepEqual(result.moves,['g8f6','a7a6']);
 const engine={runAnalysis(...args){assert.deepEqual(args,['','b1c3',131072,20,6]);return reports;}};
 assert.deepEqual(analyzePosition(engine,['b1c3'],131072,3),result);
});

test('home mode order, analysis note removal and coordinate sizes',async()=>{
 const {readFileSync}=await import('node:fs');
 const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
 const tabs=html.match(/<div class="mode-tabs"[^>]*>(.*?)<\/div>/s)[1];
 assert.deepEqual([...tabs.matchAll(/id="tab-([^"]+)"/g)].map(x=>x[1]),['online','rated','local','analysis']);
 assert.doesNotMatch(html,/setupImportGame|setupTpgnFile|Scores are from White’s perspective/);
 assert.match(html,/id="analysisTpgnFile"/);
 assert.match(styleText(html),/\.coord\{[^}]*font:600 20px/);
 assert.match(styleText(html),/\.outside-ranks,\.outside-files\{[^}]*font:600 24px/);
});

test('50-move clock counts completed turns and either submove resets it',async()=>{
 const {position}=await import('./tools/fixtures.mjs');
 const {legal,apply,status,uci}=await import('./public-engine/reference.mjs');
 const play=(s,u)=>{const m=legal(s).find(m=>uci(m)===u);assert.ok(m,u);return apply(s,m,false);};
 const pieces={a1:'K',h8:'k',e5:'p',d4:'P'};
 for(const half of [0,15,99]){
   const s=position(pieces,1,0,[],half);
   const quiet=play(s,'h8g7'),capture=play(s,'e5d4');
   assert.equal(quiet.half,half);assert.equal(capture.half,half);
   assert.equal(quiet.turnReset,false);assert.equal(capture.turnReset,true);
   assert.equal(status(quiet).done,false);assert.equal(status(capture).done,false);
   const a=play(quiet,'e5d4'),b=play(capture,'h8g7');
   assert.equal(a.half,0);assert.equal(b.half,0);
   assert.equal(a.turnReset,false);assert.equal(b.turnReset,false);
   assert.deepEqual(a.repetitions,b.repetitions);assert.deepEqual(a.b,b.b);
   assert.equal(status(a).done,false);assert.equal(status(b).done,false);
   const q=play(quiet,'g7h8');assert.equal(q.half,half+1);
   assert.equal(status(q).done,half===99);
 }
 const single=position({a1:'K',h8:'k'},0,0,[],99);
 assert.match(status(play(single,'a1b1')).text,/50-move rule/);
});

test('repetition history records completed turns only',async()=>{
 const {position}=await import('./tools/fixtures.mjs');
 const {legal,apply,status,uci,repetitionKey}=await import('./public-engine/reference.mjs');
 const play=(s,u)=>{const m=legal(s).find(m=>uci(m)===u);assert.ok(m,u);return apply(s,m,false);};
 const s=position({a1:'K',h8:'k',g8:'n'},1,0,[],10);
 const a=play(s,'h8g7'),b=play(s,'g8f6');
 assert.deepEqual(a.repetitions,s.repetitions);assert.deepEqual(b.repetitions,s.repetitions);
 const x=play(a,'g8f6'),y=play(b,'h8g7');
 assert.deepEqual(x.repetitions,y.repetitions);assert.equal(x.repetitions.length,2);
 const key=repetitionKey(x);
 const repeated={...s,repetitions:[key,key,repetitionKey(s)]};
 const middle=play(repeated,'h8g7');assert.equal(status(middle).done,false);
 assert.match(status(play(middle,'g8f6')).text,/threefold repetition/);
});

test('history rows group White and Black turns while keeping every ply selectable',async()=>{
 const {readFileSync}=await import('node:fs'),{runInNewContext}=await import('node:vm');
 const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
 const rules=html.split('// RULES BEGIN')[1].split('// RULES END')[0];
 const source=sourceBetween(html,/const\s+moveNumbers\b/,/function\s+render\s*\(/);
 runInNewContext(rules+`
 class Element {
   constructor(){this.childNodes=[];this.attributes={};this.value='';this.scrollTop=0;this.scrollHeight=100;this.clientHeight=50;}
   append(...nodes){this.childNodes.push(...nodes);}
   replaceChildren(...nodes){this.childNodes=nodes;this.value='';}
   set textContent(text){this.value=text;this.childNodes=[];}
   get textContent(){return this.value+this.childNodes.map(node=>node.textContent).join('');}
   setAttribute(key,value){this.attributes[key]=value;}
   querySelector(){if(this.attributes['aria-current']==='step')return this;for(const node of this.childNodes){const result=node.querySelector?.();if(result)return result;}return null;}
   getBoundingClientRect(){return {top:0};}
 }
 const panel=new Element(),document={createElement:()=>new Element(),createTextNode:text=>({textContent:text})};
 const $=()=>panel,preferences={notation:'algebraic'},analysisMode=()=>false;
 let selectedAt=null;const navigateHistory=at=>{selectedAt=at;};
 const history=[start()];
 for(const text of ['e2e4','e7e5','d7d5','g1f3','b8c6','b1c3','f1b5','g8f6','c8d7']){
   const s=history.at(-1),move=legal(s).find(m=>sq(m[0])+sq(m[1])+m[2]===text);assert.ok(move);history.push(apply(s,move));
 }
 `+source+`
 renderHistory(2,9,true);
 assert.deepEqual(panel.childNodes.map(row=>row.childNodes.map(cell=>cell.textContent)),[['1.','e4','e5, d5'],['2.','Nf3"+','Nc6'],['3.','Nc3, Bb5"+','Nf6, Bd7']]);
 const black=panel.childNodes[0].childNodes[2];
 assert.equal(black.childNodes[0].attributes['aria-current'],'step');
 black.childNodes[2].onclick();assert.equal(selectedAt,3);
 panel.childNodes[2].childNodes[1].childNodes[2].onclick();assert.equal(selectedAt,7);
 renderHistory(2,2,false);assert.equal(panel.childNodes.length,1);assert.equal(panel.childNodes[0].childNodes[2].textContent,'e5');
 renderHistory(0,0,false);assert.equal(panel.textContent,'No moves yet.');
 `,{assert});
});

test('local play flips on turn handover only, including undo; review tools are hidden during play',async()=>{
 const {readFileSync}=await import('node:fs'),{runInNewContext}=await import('node:vm');
 const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
 const rules=html.split('// RULES BEGIN')[1].split('// RULES END')[0];
 const play=html.slice(html.indexOf('function orientLocalTurn('),html.indexOf('function choose('));
 const undo=sourceBetween(html,/\$\('undo'\)\.onclick\s*=/,/\$\('resume'\)\.onclick\s*=/);
 const reviewTools=sourceBetween(html,/const\s+showReviewTools\b/,/if\s*\(\s*analysisMode\(\)\s*\)\s*refreshAnalysis/);
 assert.match(html,/<button id="openAnalysis" hidden>/);assert.match(html,/<button id="exportGame" type="button" hidden>/);
 runInNewContext(rules+`
 let config={mode:'local'},history=[start()],cursor=0,paused=false,orientation=1;
 const flips=[],buttons=new Map(),$=id=>{if(!buttons.has(id))buttons.set(id,{});return buttons.get(id);};
 const analysisMode=()=>config.mode==='analysis',online=()=>false,viewingHistory=()=>false;
 const orientBoard=t=>{orientation=t;flips.push(t);};
 const finished=s=>status(s),playMoveSound=()=>{},resetSelection=()=>{},render=()=>{},scheduleBot=()=>{},cancelBot=()=>{};
 `+play+undo+`
 function controls(){${reviewTools}}
 function move(text){const s=history[cursor],m=legal(s).find(m=>sq(m[0])+sq(m[1])+m[2]===text);assert.ok(m,text);play(m);}
 controls();assert.equal($('openAnalysis').hidden,true);assert.equal($('exportGame').hidden,true);
 move('e2e4');assert.equal(orientation,-1);
 move('e7e5');assert.equal(orientation,-1);
 move('d7d5');assert.equal(orientation,1);
 move('g1f3');assert.equal(orientation,-1);
 move('b8c6');assert.equal(orientation,1);
 move('b1c3');assert.equal(orientation,1);
 move('f1b5');assert.equal(orientation,-1);
 assert.deepEqual(flips,[-1,1,-1,1,-1]);
 $('undo').onclick();assert.equal(orientation,1);$('undo').onclick();assert.equal(orientation,1);
 move('b1c3');assert.equal(orientation,1);move('f1b5');assert.equal(orientation,-1);
 config.mode='rated';orientLocalTurn({t:-1},{t:1});assert.equal(orientation,-1);
 config.mode='analysis';orientLocalTurn({t:-1},{t:1});assert.equal(orientation,-1);
 config.mode='local';history=[{...start(),b:start().b.map(p=>p==='k'?'.':p)}];cursor=0;
 controls();assert.equal($('openAnalysis').hidden,false);assert.equal($('exportGame').hidden,false);
 config.mode='analysis';controls();assert.equal($('openAnalysis').hidden,true);assert.equal($('exportGame').hidden,true);
 `,{assert});
});


test('rules panel defaults to collapsed, documents completed-turn draws, and retains history navigation',async()=>{
 const {readFileSync}=await import('node:fs');
 const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
 const rules=html.match(/<details class="rules">[\s\S]*?<\/details>/)?.[0]?.replace(/\s+/g,' ');
 assert.ok(rules);
 assert.match(rules,/no legal turn/);
 assert.match(rules,/checkmate/i);
 assert.match(rules,/stalemate/);
 assert.ok(rules.includes('Orange (<code>"+</code>) means the opponent'));
 assert.ok(rules.includes('<code>"#</code> for double-turn mate'));
 assert.match(rules,/Finish safe from every attack/);
 assert.match(rules,/cannot castle out of, through or into regular or double-turn check/);
 assert.match(rules,/en passant on either move of your next turn/);
 assert.ok(rules.includes('50 numbered moves (100 player turns) without a pawn move or capture'));
 assert.match(rules,/double turn counts as one turn/);
 assert.match(rules,/same position occurs three times at the start of a turn/);
 assert.match(rules,/turn length, castling rights and available en passant captures/);
 assert.match(rules,/no automatic draw for insufficient material/);
 assert.ok(rules.includes('href="/rules" target="_blank"'));
 assert.doesNotMatch(rules,/100 consecutive plies/);
 assert.doesNotMatch(html,/id="redo"|\$\('redo'\)/);
 for(const id of ['undo','historyFirst','historyPrev','historyNext','historyLive']){
   assert.ok(html.includes('id="'+id+'"'),id);
   assert.ok(html.replace(/\.onclick\s*=/g,'.onclick=').includes("$('"+id+"').onclick="),id);
 }
});

test('home tabs switch mode-specific controls, preserve selection and handle invitations',async()=>{
 const {readFileSync}=await import('node:fs'),{runInNewContext}=await import('node:vm');
 const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
 const source=sourceBetween(html,/const\s+GAME_MODES\b/,/\$\('strength'\)\.oninput/);
 const invite=sourceBetween(html,/function\s+loadInvite\b/,/initSettings\(\)\s*;\s*initBoardResize\(/);
 assert.match(html,/<input type="hidden" id="mode" value="online">/);
 runInNewContext(`
 class Element {
   constructor(){this.attributes={};this.events={};}
   setAttribute(key,value){this.attributes[key]=value;}
   addEventListener(key,fn){this.events[key]=fn;}
   append(child){child.parentElement=this;}
   focus(){focused=this;}
 }
 const elements=new Map(),$=id=>{if(!elements.has(id))elements.set(id,new Element());return elements.get(id);};
 let setupBusy=false,ratingsLoading=false,ratings={},focused,joined;
 const getRatings=()=>ratings,updateStrengthOptions=()=>{$('strength').disabled=false;};
 const inviteId=()=> 'a'.repeat(32),storedToken=()=>null,enterRoom=id=>{joined=id;};
 $('mode').value='online';$('human').value='-1';
 `+source+invite+`
 setupFields();
 function check(mode,colour,strength,join,label){
   assert.equal($('mode').value,mode);assert.equal($('modeControls').parentElement,$('panel-'+mode));
   for(const m of GAME_MODES){assert.equal($('panel-'+m).hidden,m!==mode);assert.equal($('tab-'+m).attributes['aria-selected'],String(m===mode));assert.equal($('tab-'+m).tabIndex,m===mode?0:-1);}
   assert.equal($('colorField').hidden,!colour);assert.equal($('strengthField').hidden,!strength);assert.equal($('joinPanel').hidden,!join);assert.equal($('begin').textContent,label);
 }
 check('online',true,false,true,'Create private game');
 $('tab-rated').events.click();check('rated',true,true,false,'Start game');assert.equal($('human').value,'-1');
 $('tab-rated').events.keydown({key:'ArrowRight',preventDefault(){}});check('local',false,false,false,'Start game');assert.equal(focused,$('tab-local'));
 $('tab-analysis').events.click();check('analysis',false,false,false,'Open analysis board');
 loadInvite();check('online',true,false,true,'Create private game');assert.equal($('joinId').value,'a'.repeat(32));assert.match($('setupError').textContent,/Invitation detected/);
 setupBusy=true;setupFields();$('tab-rated').events.click();assert.equal($('mode').value,'online');assert.equal($('joinRoom').disabled,true);assert.equal($('tab-rated').disabled,true);
 setupBusy=false;setupFields();$('tab-rated').events.click();assert.equal($('setupError').textContent,'');
 ratings=null;setupFields();assert.equal($('begin').disabled,true);
 `,{assert});
});

test('settings has no board-size slider but the resize handle retains persisted width and keyboard controls',async()=>{
 const {readFileSync}=await import('node:fs');
 const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
 assert.doesNotMatch(html,/id="boardSize(?:Value)?"|\$\('boardSize(?:Value)?'\)/);
 assert.match(html,/id="boardResize"/);
 assert.match(html,/function\s+setBoardSize\s*\(\s*value\s*,\s*save\s*=\s*true\s*\)/);
 assert.match(html,/localStorage\.setItem\(\s*SETTINGS_KEY\s*,\s*JSON\.stringify\(preferences\)\s*\)/);
 assert.match(html,/handle.addEventListener\('pointermove'/);
 assert.match(html,/handle.addEventListener\('dblclick'/);
 assert.match(html,/handle.addEventListener\('keydown'/);
});

test('homepage serves descriptive search metadata and visible game description without JavaScript',async t=>{
 const server=createApp();await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>server.close());
 const response=await fetch(`http://127.0.0.1:${server.address().port}/`);
 assert.equal(response.status,200);
 assert.match(response.headers.get('content-type'),/text\/html/);
 const html=await response.text();
 assert.match(html,/<title>Thue-Morse Chess – Play Online &amp; Analysis Board<\/title>/);
 const meta=markupTags(html,'meta');
 assert.match(meta.find(m=>m.name==='description')?.content,/^Play Thue-Morse chess online.+/);
 assert.equal(meta.find(m=>m.name==='robots')?.content,'index, follow');
 assert.ok(meta.some(m=>m.property==='og:title'&&m.content));
 assert.ok(meta.some(m=>m.name==='twitter:description'&&m.content));
 const data=JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
 assert.equal(data['@type'],'WebApplication');assert.equal(data.isAccessibleForFree,true);assert.equal(data.offers.price,0);
 const description=html.match(/<p class="setup-description">([^<]+)<\/p>/);
 assert.ok(description);description[1]=description[1].replace(/\s+/g,' ');assert.match(description[1],/single or double turns/);assert.match(description[1],/14 difficulty levels/);
 assert.ok(description.index>html.indexOf('</header>')&&description.index<html.indexOf('id="setup"'));
 assert.match(styleText(html),/main:has\(>#setup\[hidden\]\)>\.setup-description\{display:none\}/);
});


test('board coordinates shrink on mobile while retaining desktop sizes',async()=>{
 const {readFileSync}=await import('node:fs');
 const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
 assert.match(styleText(html),/\.coord\{position:absolute;font:600 20px system-ui/);
 assert.match(styleText(html),/\.outside-ranks,\.outside-files\{[^}]*font:600 24px system-ui/);
 assert.match(styleText(html),/@media\(max-width:700px\)\{\s*\.board-area\{--coord-gutter:clamp\(20px,5vw,28px\)\}\s*\.coord\{font-size:clamp\(10px,3vw,16px\)\}\s*\.outside-ranks,\.outside-files\{font-size:clamp\(12px,3\.5vw,18px\)\}/);
});

test('public information pages, canonical metadata, navigation and sitemap are served without JavaScript',async t=>{
 const server=createApp();await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>server.close());
 const base=`http://127.0.0.1:${server.address().port}`,canonical='https://thue-morse-chess.onrender.com';
 const paths=['/','/rules','/strategy','/engine','/notation','/sequence'];const titles=new Set();
 for(const path of paths){
   const response=await fetch(base+path);assert.equal(response.status,200);assert.match(response.headers.get('content-type'),/^text\/html/);
   const html=await response.text();
   const links=markupTags(html,'link'),meta=markupTags(html,'meta');
   assert.equal(links.find(a=>a.rel==='canonical')?.href,canonical+path);
   assert.equal(meta.find(a=>a.property==='og:url')?.content,canonical+path);
   assert.ok(meta.find(a=>a.name==='description')?.content?.trim());
   const title=html.match(/<title\b[^>]*>([^<]+)<\/title\s*>/i)?.[1]?.trim();assert.ok(title);titles.add(title);
   const nav=[...html.matchAll(/<nav\b([^>]*)>([\s\S]*?)<\/nav\s*>/gi)].find(m=>markupAttributes(m[1]).class?.split(/\s+/).includes('site-navigation'));
   assert.ok(nav,`Missing website navigation: ${path}`);
   const targets=markupTags(nav[2],'a').map(a=>a.href);for(const target of paths)assert.ok(targets.includes(target),target);
   if(path!=='/')assert.doesNotMatch(html,/<script\b/);
   const head=await fetch(base+path,{method:'HEAD'});assert.equal(head.status,200);assert.equal(await head.text(),'');
 }
 assert.equal(titles.size,paths.length);
 const sitemap=await fetch(base+'/sitemap.xml');assert.equal(sitemap.status,200);assert.match(sitemap.headers.get('content-type'),/^application\/xml/);
 assert.deepEqual([...((await sitemap.text()).matchAll(/<loc>([^<]+)<\/loc>/g))].map(x=>x[1]),paths.map(x=>canonical+x));
 const robots=await fetch(base+'/robots.txt');assert.equal(robots.status,200);assert.match(robots.headers.get('content-type'),/^text\/plain/);assert.match(await robots.text(),/Sitemap: https:\/\/thue-morse-chess\.onrender\.com\/sitemap\.xml/);
 for(const [from,to] of [['/index.html?room=example','/?room=example'],['/rules/','/rules'],['/engine/','/engine']]){const res=await fetch(base+from,{redirect:'manual'});assert.equal(res.status,308);assert.equal(res.headers.get('location'),to);}
 for(const path of ['/pages/rules.html','/server.mjs','/unknown','/googleMissingVerification123.html'])assert.equal((await fetch(base+path)).status,404);
 assert.equal((await fetch(base+'/health')).status,200);
});

test('Google verification HTML remains available at its exact filename',async t=>{
 const {writeFileSync,unlinkSync}=await import('node:fs');
 const filename='google'+randomBytes(8).toString('hex')+'.html',file=new URL('./'+filename,import.meta.url),body='google-site-verification: '+filename;
 writeFileSync(file,body,{flag:'wx'});t.after(()=>unlinkSync(file));
 const server=createApp();await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>server.close());
 const res=await fetch(`http://127.0.0.1:${server.address().port}/${filename}`);assert.equal(res.status,200);assert.equal(await res.text(),body);
});

// These helpers inspect the static HTML/SVG emitted by the diagram editor.
// Attribute order, whitespace and quoted attribute styles are not significant.
function markupAttributes(source){
 return Object.fromEntries([...source.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map(m=>[m[1],m[2]??m[3]]));
}
function markupTags(html,name){
 return [...html.matchAll(new RegExp(`<${name}\\b([^>]*?)>`, 'gi'))].map(m=>markupAttributes(m[1]));
}
function diagramBoards(html){
 return [...html.matchAll(/<svg\b([^>]*)>([\s\S]*?)<\/svg\s*>/gi)]
   .map(([,a,body])=>({attrs:markupAttributes(a),body}))
   .filter(({attrs})=>attrs.class?.split(/\s+/).includes('chess-diagram'));
}
function svgLabel(body,tag){
 const m=body.match(new RegExp(`<${tag}\\b([^>]*)>([\\s\\S]*?)<\\/${tag}\\s*>`,'i'));
 return m?{id:markupAttributes(m[1]).id,text:m[2].trim()}:null;
}

test('illustrated rules and strategy use labelled, correctly oriented 64-square boards without scripts',async()=>{
 const {readFileSync}=await import('node:fs');
 const home=readFileSync(new URL('./index.html',import.meta.url),'utf8');
 const icon=markupTags(home,'link').find(a=>a.rel==='icon')?.href;
 assert.ok(icon?.startsWith('data:image/svg+xml,'));
 for(const page of ['rules','strategy']){
   const html=readFileSync(new URL(`./pages/${page}.html`,import.meta.url),'utf8');
   const boards=diagramBoards(html);
   assert.ok(boards.length>0,`No chess diagrams on ${page}`);
   for(const {attrs,body} of boards){
     const title=svgLabel(body,'title'),desc=svgLabel(body,'desc');
     assert.ok(title?.id&&title.text,`Missing SVG title on ${page}`);
     assert.ok(desc?.id&&desc.text,`Missing SVG description: ${title.text}`);
     const labels=(attrs['aria-labelledby']||'').split(/\s+/);
     assert.ok(labels.includes(title.id)&&labels.includes(desc.id),title.text);
     const squares=markupTags(body,'rect').filter(a=>Number(a.width)===48&&Number(a.height)===48);
     assert.equal(squares.length,64,title.text);
     const coordinates=new Map(squares.map(a=>[`${Number(a.x)},${Number(a.y)}`,a.fill?.toLowerCase()]));
     assert.equal(coordinates.size,64,title.text);
     for(let i=0;i<64;i++){
       const x=24+48*(i%8),y=12+48*Math.floor(i/8);
       assert.equal(coordinates.get(`${x},${y}`),(Math.floor(i/8)+i%8)%2?'#b58863':'#f0d9b5',`${title.text}: square ${i}`);
     }
   }
   assert.equal(markupTags(html,'link').find(a=>a.rel==='icon')?.href,icon);
   assert.equal(markupTags(html,'img').find(a=>a.class?.split(/\s+/).includes('site-icon'))?.src,icon);
   assert.doesNotMatch(html,/Blue: setup or idea|Green: legal move|Red: danger, mate or capture|These arrows are alternatives/);
   assert.doesNotMatch(html,/Animate the numbered arrows|route-toggle|animated-route|<input\b[^>]*type="checkbox"/i);
   assert.doesNotMatch(html,/<script\b/i);
 }
});

test('illustrations contain the correct pieces, legal move sequences and terminal results',async()=>{
 const {readFileSync}=await import('node:fs');
 const {start,turn,idx,legal,apply,status,uci,repetitionKey,pseudo,threat}=await import('./public-engine/reference.mjs');
 const files='abcdefgh';
 function setup(pieces,n,c=0,ep=[]){const s=start();s.b.fill('.');for(const [q,p] of Object.entries(pieces))s.b[idx(q)]=p;Object.assign(s,{n,t:turn(n),c,ep:ep.map(idx),half:0,turnReset:false});s.repetitions=[repetitionKey(s)];return s;}
 function parsePlacement(position){
   const tokens=position.trim().split(/\s+/);
   for(const token of tokens)assert.match(token,/^[a-h][1-8]:[KQBNRPkqbnrp]$/);
   const pieces=Object.fromEntries(tokens.map(x=>x.split(':')));
   assert.equal(Object.keys(pieces).length,tokens.length,'Duplicate piece squares in metadata');
   return pieces;
 }
 function fromPlacement(position,n,c=0,ep=''){return setup(parsePlacement(position),n,c,ep.trim().split(/\s+/).filter(Boolean));}
 function play(s,u){assert.equal(status(s).done,false,`Terminal before ${u}`);const m=legal(s).find(m=>uci(m)===u);assert.ok(m,`Illegal illustrated move ${u}`);return apply(s,m);}
 function squareAt(x,y,offsetX,offsetY){
   const f=(Number(x)-offsetX)/48,r=(Number(y)-offsetY)/48;
   assert.ok(Number.isInteger(f)&&Number.isInteger(r)&&f>=0&&f<8&&r>=0&&r<8,`Off-board SVG coordinate: ${x}, ${y}`);
   return files[f]+(8-r);
 }
 function marked(body,color){return new Set(markupTags(body,'rect').filter(a=>Number(a.width)===44&&Number(a.height)===44&&a.fill?.toLowerCase()===color).map(a=>squareAt(a.x,a.y,26,14)));}
 for(const page of ['rules','strategy']){
   const html=readFileSync(new URL(`./pages/${page}.html`,import.meta.url),'utf8');
   for(const {attrs,body} of diagramBoards(html)){
     const attr=name=>attrs[`data-${name}`];
     const title=svgLabel(body,'title')?.text||page;
     const pieces={};
     for(const a of markupTags(body,'image')){
       const match=a.href?.match(/^\/pieces\/cburnett\/([wb])([KQBNRP])\.svg$/);
       assert.ok(match,`Invalid piece image: ${title}`);
       assert.equal(Number(a.width),48,title);assert.equal(Number(a.height),48,title);
       const q=squareAt(a.x,a.y,24,12);
       assert.ok(!(q in pieces),`Duplicate rendered piece: ${q} (${title})`);
       pieces[q]=match[1]==='w'?match[2]:match[2].toLowerCase();
     }
     // Geometric knight maps depict just the target king, not a game state.
     if(attr('position')===undefined&&Object.keys(pieces).length===1&&Object.values(pieces)[0]==='k'){
       const king=Object.keys(pieces)[0],red=marked(body,'#b53a3a'),blue=marked(body,'#4285d4');
       for(const f of files)for(let rank=1;rank<=8;rank++){
         const q=f+rank;
         if(q===king){assert.ok(!red.has(q)&&!blue.has(q),title);continue;}
         const whiteKing=['a1','h1','a8','h8'].find(square=>square!==q&&square!==king);
         const s=setup({[whiteKing]:'K',[king]:'k',[q]:'N'},5),moves=pseudo(s);
         const direct=moves.some(m=>s.b[m[1]]==='k');
         const two=moves.some(m=>{const next=apply(s,m,false);return pseudo(next).some(reply=>next.b[reply[1]]==='k');});
         assert.equal(red.has(q),direct,`${title}: ${q}`);assert.equal(blue.has(q),two&&!direct,`${title}: ${q}`);
       }
       continue;
     }
     assert.ok(attr('position'),`Missing position metadata: ${title}`);
     assert.deepEqual(pieces,parsePlacement(attr('position')),title);
     if(attr('diagram')==='static'){
       assert.ok(!Object.values(pieces).some(p=>p==='K'||p==='k'),title);
       assert.equal(attr('castling'),'0',title);
       assert.equal(attr('ep'),'',title);
       assert.equal(attr('line'),'',title);
       assert.equal(attr('alternatives'),undefined,title);
       assert.equal(attr('result'),undefined,title);
       continue;
     }
     assert.equal(Object.values(pieces).filter(p=>p==='K').length,1,title);
     assert.equal(Object.values(pieces).filter(p=>p==='k').length,1,title);
     assert.match(attr('ply')??'',/^\d+$/,title);assert.ok(Number.isSafeInteger(Number(attr('ply'))),title);
     assert.match(attr('castling')??'',/^(?:[0-9]|1[0-5])$/,title);
     assert.ok(attr('ep')!==undefined&&attr('line')!==undefined,`Missing move metadata: ${title}`);
     const s=fromPlacement(attr('position'),Number(attr('ply')),Number(attr('castling')),attr('ep'));
     if(attr('threat')){
       const attacker=s.t===-1 ? {...s,t:1,n:5,ep:[]} : s;
       if(s.t===-1)assert.ok(threat(s),title);
       for(const line of attr('threat').split(';')){
         let step=attacker;
         for(const token of line.split(' ')){
           const move=pseudo(step).find(m=>uci(m)===token);
           assert.ok(move && step.t===1,title+' '+token);
           step=apply(step,move,false);
         }
         assert.ok(!step.b.includes('k'),title);
       }
     }
     const final=attr('line').trim().split(/\s+/).filter(Boolean).reduce(play,s);
     if(attr('result')!==undefined){assert.match(attr('result'),/^(?:-1|0|1)$/,title);assert.equal(status(final).done,true,title);assert.equal(status(final).winner,Number(attr('result')),title);}
     else if (!attr('threat')) assert.equal(status(final).done,false,title);
   }
 }
 // Fixed rule regressions: these must remain true even if illustrations are edited or removed.
   const enPassant=fromPlacement("a8:r c8:b g8:k f8:r a7:p b7:p g7:p h7:p c6:n e5:P c4:B a3:P b2:P c2:P f2:P g2:P h2:P a1:R d1:Q f1:R g1:K d8:q d5:p f5:p", 15, 0, "d6 f6");
   const illegalCastling=fromPlacement("a8:r g8:k d7:q a7:p b7:p c6:p e5:p g7:p h7:p c4:B c3:N e4:P d3:P h3:N a2:P b2:P c2:P g2:P h2:P a1:R d2:Q e1:K h1:R f8:r", 5, 1, "");
   const defence=fromPlacement("a8:r b8:n c8:b d8:q e8:k f8:b h8:r a7:p b7:p d7:p e7:p f7:p g7:p h7:p c6:p f6:n c3:N a2:P b2:P c2:P d2:P e2:P f2:P g2:P h2:P a1:R c1:B d1:Q e1:K f1:B g1:N h1:R", 3, 15, "");
   const knightTrap=fromPlacement("a8:r c8:b d8:q e8:k f8:b h8:r a7:p b7:p c7:p d7:p e7:p f7:p g7:p h7:p c6:n f6:n c3:N a2:P b2:P c2:P d2:P e2:P f2:P g2:P h2:P a1:R c1:B d1:Q e1:K f1:B g1:N h1:R", 3, 15, "");
   const doubleMate=fromPlacement("a8:r b7:r h8:k a1:K c6:q", 5, 0, "");
   const stalemateEscape=fromPlacement("c8:r h8:k c2:q a1:K", 5, 0, "");
   const beforeEnPassant=fromPlacement("a8:r c8:b g8:k f8:r a7:p b7:p d7:p f7:p g7:p h7:p c6:n e5:P c4:B a3:P b2:P c2:P f2:P g2:P h2:P a1:R d1:Q f1:R g1:K d8:q", 13, 0, "");
 for(const u of ['e5d6','e5f6'])assert.ok(legal(enPassant).some(m=>uci(m)===u&&m[3]==='ep'));
 assert.ok(!legal(illegalCastling).some(m=>uci(m)==='e1g1'));
 play(play(defence,'c3b5'),'c6b5');play(play(defence,'c3d5'),'c6d5');
 const nb=play(knightTrap,'c3b5'),nd=play(knightTrap,'c3d5');
 assert.match(status(nb).text,/double-turn checkmate/);
 assert.deepEqual(legal(nd).map(uci),['f6d5']);
 assert.equal(turn(doubleMate.n+1),doubleMate.t);assert.equal(legal(doubleMate).length,0);assert.match(status(doubleMate).text,/checkmate/i);
 assert.match(status(stalemateEscape).text,/double-turn checkmate/);
 assert.equal(status({...stalemateEscape,n:3}).winner,0);
 assert.ok(legal({...stalemateEscape,n:9}).length>0);
 const afterEnPassant=['d7d5','f7f5'].reduce(play,beforeEnPassant);
 assert.deepEqual(afterEnPassant.ep.map(i=>files[i&7]+(8-(i>>4))).sort(),['d6','f6']);
});

import './tools/ladder.test.mjs';

test('analysis forwards all budgets and keeps the verified turn after live updates',async()=>{
 const {analyzePosition}=await import('./public-engine/transport.mjs');
 for(const [nodes,depth] of [[32768,20],[131072,20],[1048576,25],[4194304,30],[16777216,35],[33554432,40],[0,0]]){
  const updates=[];
  const engine={runLiveAnalysis(fen,moves,budget,limit,width,emit){
   assert.deepEqual([fen,moves,budget,limit,width],['','b1c3',nodes,depth,10]);
   const rows=Array.from({length:width},(_,i)=>
    'info depth 5 multipv '+(i+1)+' score cp 150 nodes 2345 pv d7d5 pass c7c6');
   emit(rows.slice(0,-1).join('\n'));
   emit(rows.join('\n'));
   rows[0]=rows[0].replace('depth 5','depth 6');
   emit(rows.join('\n'));
   return [...rows,'info string bestturn g8f6 a7a6','bestmove g8f6'].join('\n');
  }};
  const result=analyzePosition(engine,['b1c3'],nodes,5,undefined,batch=>updates.push(batch));
  assert.deepEqual(updates.map(b=>b.depth),[5]);
  assert.equal(updates[0].lines.length,1);
  assert.deepEqual(updates[0].moves,['d7d5','c7c6']);
  assert.deepEqual(result.moves,['g8f6','a7a6']);
  assert.equal(result.depth,5);
 }
});

test('analysis offers five line counts and defaults to eight seconds',async()=>{
 const {readFileSync}=await import('node:fs');
 const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
 const options=id=>html.split('<select id="'+id+'">')[1].split('</select>')[0];
 assert.deepEqual([...options('analysisLines').matchAll(/<option[^>]*>(\d+)</g)].map(m=>Number(m[1])),[1,2,3,4,5]);
 assert.match(options('analysisTime'),/value="8" selected/);
 assert.doesNotMatch(html,/analysisBudget|Search cap/i);
 assert.match(html,/analysisWorker\.postMessage\(\{ type: 'analysis', moves, nodes: 0, multiPV, millis/);
});

test('opening previews contain legal full turns for the initial position and every first move',async()=>{
 const {readFileSync}=await import('node:fs');
 const {replay,analysisTurnKey}=await import('./public-engine/transport.mjs');
 const {validatePlan}=await import('./public-engine/turn-plan.mjs');
 const {start,legal,uci}=await import('./public-engine/reference.mjs');
 const entries=JSON.parse(readFileSync(new URL('./public-engine/openings.json',import.meta.url),'utf8'));
 for(const key of ['',...legal(start()).map(uci)]) assert.ok(entries[key]);
 for(const [key,entry] of Object.entries(entries)){
   const {state}=replay(key?key.split(' '):[]);
   validatePlan(state,entry.moves);
   assert.ok(entry.lines.length>=1 && entry.lines.length<=5);
   const keys=entry.lines.map(line=>analysisTurnKey(state,line.pv));
   assert.ok(keys.every(Boolean),key);
   assert.equal(new Set(keys).size,keys.length);
 }
});

test('defense review shows the refutation without modifying the game or analysis',async()=>{
 const {readFileSync}=await import('node:fs'),{runInNewContext}=await import('node:vm');
 const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
 const rules=html.split('// RULES BEGIN')[1].split('// RULES END')[0];
 const review=html.slice(html.indexOf('function canExplain('),html.indexOf('let shownResult'));
 assert.match(html,/id="hints" checked/);
 assert.match(html,/Why is this checkmate\? Try a defense for /);
 assert.doesNotMatch(html,/Try another defen[sc]e|allUnsafeLose/);
 runInNewContext(rules+"\n"+review+`
 const uci=m=>sq(m[0])+sq(m[1])+m[2];
 const root='e2e4 d7d6 b8c6 g1f3 e7e6 b1c3 c3b5 d8h4 e8e7 f3h4 d1g4 c8d7 g4g3 c6d4 d4b5 h4f5'.split(' ').reduce((s,t)=>apply(s,legal(s).find(m=>uci(m)===t)),start());
 const saved=JSON.stringify(root);
 assert.ok(canExplain(root));startTrial(root);
 for(const [move,reply] of [['e7d8','Qh4, Qxd8'],['e7e8','Nxd6, Nxe8'],['e7f6','Qh4, Qxf6'],['e6f5','Qh4, Qxe7']]){
   tryMove(trial.moves.find(m=>uci(m)===move));
   assert.equal(labelLine(trial.end,trial.replies[0]),reply);
   resetTry();assert.equal(trial.position,root);assert.equal(JSON.stringify(root),saved);
 }
 `,{assert,$:()=>({}),resetSelection(){},render(){}});
});

test('the frontend, server and engine adapters use identical turn rules',async()=>{
 const {readFileSync}=await import('node:fs');
 const rules=file=>readFileSync(new URL(file,import.meta.url),'utf8')
   .split('// RULES BEGIN')[1].split('// RULES END')[0].replaceAll('\r','').trim();
 for(const file of ['./public-engine/reference.mjs','./tools/reference.mjs'])
   assert.equal(rules(file),rules('./index.html'));
});

test('4...exf3 is double-turn mate even with White castling rights',async()=>{
 const {replay}=await import('./public-engine/transport.mjs');
 const {status,legal,threat,uci}=await import('./public-engine/reference.mjs');
 const {state}=replay('e2e4 e7e5 b8c6 f1c4 d7d5 e4d5 g1f3 e5e4 f7f5 d5c6 b1c3 e4f3'.split(' '));
 assert.ok(state.c & 1);
 assert.deepEqual(threat(state).map(uci),['d8d2','d2e1']);
 assert.deepEqual(legal(state),[]);
 assert.deepEqual(status(state),{done:true,winner:-1,text:'Black wins — double-turn checkmate.'});
});

test('castling tests all three squares against the next scheduled enemy turn',async()=>{
 const {position}=await import('./tools/fixtures.mjs');
 const {legal,uci}=await import('./public-engine/reference.mjs');
 const canCastle=(s,move)=>legal(s).some(m=>uci(m)===move);
 for(const n of [0,3,5,6]){
   const pieces={e1:'K',h1:'R',a8:'k'};
   assert.ok(canCastle(position(pieces,n,1),'e1g1'));
   for(const file of ['e','f','g']){
     assert.equal(canCastle(position({...pieces,[file+'5']:'n'},n,1),'e1g1'),n===3,file+'5 phase '+n);
     assert.equal(canCastle(position({...pieces,[file+'8']:'r'},n,1),'e1g1'),false);
   }
 }
 assert.equal(canCastle(position({e1:'K',a1:'R',h8:'k',d5:'n'},0,2),'e1c1'),false);
 assert.equal(canCastle(position({e8:'k',h8:'r',a1:'K',f4:'N'},4,4),'e8g8'),false);
});

test('same-room rematches require two players, swap sides and isolate games',async t=>{
 const server=createApp();
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 t.after(()=>server.close());
 const base='http://127.0.0.1:'+server.address().port+'/api/rooms';
 const w=token(), b=token(), outsider=token();
 let path='';
 async function request(who,action,data,expected=200){
   const response=await fetch(base+path+action,{method:data?'POST':'GET',
     headers:{Authorization:'Bearer '+who,'Content-Type':'application/json'},body:JSON.stringify(data)});
   const state=await response.json();
   assert.equal(response.status,expected,JSON.stringify(state));
   return state;
 }
 const {id}=await request(w,'',{color:1},201);
 path='/'+id;
 await request(b,'/join',{});
 await request(w,'/rematch',{},409);
 for(const [ply,[who,a,z]] of [[w,'b1','c3'],[b,'g8','f6'],[b,'b8','c6'],[w,'c3','b5']].entries())
   await request(who,'/move',{ply,move:move(a,z)});
 await request(outsider,'/rematch',{},403);
 const first=await request(w,'/rematch',{game:1});
 assert.equal(first.rematch.by,1);
 assert.equal((await request(w,'/rematch',{})).game,1);
 await request(b,'/dismiss-rematch',{offerId:first.rematch.id});
 await request(w,'/rematch',{});
 await request(b,'/rematch',{offerId:first.rematch.id},409);
 const current=await request(b,'/join',{});
 const fresh=await request(b,'/rematch',{game:1,offerId:current.rematch.id});
 assert.equal(fresh.id,id);
 assert.equal(fresh.game,2);
 assert.equal(fresh.color,1);
 assert.equal(fresh.rematch,null);
 assert.deepEqual(fresh.moves,[]);
 assert.equal((await request(w,'')).color,-1);
 await request(b,'/resign',{game:1},409);
 await request(b,'/move',{ply:0,move:move('e2','e4')},409);
 await request(b,'/move',{game:2,ply:0,move:move('e2','e4')});
 await request(w,'/resign',{game:2});
 await Promise.all([w,b].map(who=>request(who,'/rematch',{game:2})));
 const third=await request(w,'');
 assert.equal(third.game,3);
 assert.equal(third.result,null);
 assert.equal(third.color,1);
 const {drawOffer}=await request(w,'/offer-draw',{game:3});
 await request(b,'/accept-draw',{game:3,offerId:drawOffer.id});
 const offer=await request(b,'/rematch',{game:3});
 await request(b,'/dismiss-rematch',{game:3,offerId:offer.rematch.id});
 assert.equal((await request(w,'')).rematch,null);
});

test('online undo restores the first ply only while its owner still has the move',async t=>{
 const server=createApp();
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 t.after(()=>server.close());
 let url='http://127.0.0.1:'+server.address().port+'/api/rooms';
 const white=token(),black=token();
 async function post(who,action,body,expected=200){
   const r=await fetch(url+action,{method:'POST',headers:{Authorization:'Bearer '+who,'Content-Type':'application/json'},body:JSON.stringify(body)});
   const state=await r.json();
   assert.equal(r.status,expected,JSON.stringify(state));
   return state;
 }
 url+='/'+(await post(white,'',{color:1},201)).id;
 await post(black,'/join',{});
 await post(white,'/undo',{ply:0},409);
 await post(white,'/move',{ply:0,move:move('e2','e4')});
 await post(black,'/undo',{ply:1},409);
 await post(black,'/move',{ply:1,move:move('d7','d5')});
 await post(white,'/undo',{ply:2},403);
 await post(token(),'/undo',{ply:2},403);
 const restored=await post(black,'/undo',{ply:2,undoVersion:0});
 assert.deepEqual(restored.moves,[move('e2','e4')]);
 assert.equal(restored.undoVersion,1);
 await post(black,'/undo',{ply:1,undoVersion:1},409);
 await post(black,'/move',{ply:1,undoVersion:1,move:move('e7','e5')});
 await post(black,'/undo',{ply:2,undoVersion:0},409);
 await post(black,'/move',{ply:2,undoVersion:0,move:move('g8','f6')},409);
 await post(black,'/move',{ply:2,undoVersion:1,move:move('g8','f6')});
 await post(white,'/undo',{ply:3,undoVersion:1},409);
 await post(black,'/undo',{ply:3,undoVersion:1},403);
 await post(white,'/move',{ply:3,undoVersion:1,move:move('b1','c3')});
 await post(black,'/move',{ply:4,undoVersion:1,move:move('b8','c6')});
 await post(white,'/move',{ply:5,undoVersion:1,move:move('g1','f3')});
 const again=await post(white,'/undo',{ply:6,undoVersion:1});
 assert.equal(again.moves.length,5);
 await post(white,'/move',{ply:5,undoVersion:2,move:move('g1','f3')});
 await post(black,'/resign',{});
 await post(white,'/undo',{ply:6,undoVersion:2},409);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from './server.mjs';
import { randomBytes } from 'node:crypto';
const token=()=>randomBytes(16).toString('hex');
const ix=s=>(8-Number(s[1]))*16+'abcdefgh'.indexOf(s[0]);
const move=(a,b)=>[ix(a),ix(b),'',''];
test('private room, synchronized Thue–Morse turns, auth, refresh, resignation and capture',async t=>{
 const server=createApp();await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>server.close());
 const base=`http://127.0.0.1:${server.address().port}/api/rooms`,w=token(),b=token(),outsider=token();
 async function call(path,who,data){const r=await fetch(base+path,{method:data===undefined?'GET':'POST',headers:{Authorization:'Bearer '+who,'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data)});return [r.status,await r.json()];}
 const [code,created]=await call('',w,{color:1});assert.equal(code,201);const path='/'+created.id;assert.equal(created.color,1);assert.equal(created.joined,false);
 assert.equal((await call(path+'/move',w,{ply:0,move:move('e2','e4')}))[0],409);
 const [joined,guest]=await call(path+'/join',b,{});assert.equal(joined,200);assert.equal(guest.color,-1);
 assert.equal((await call(path+'/join',outsider,{}))[0],409);assert.equal((await call(path,outsider))[0],403);
 assert.equal((await call(path+'/move',b,{ply:0,move:move('e7','e5')}))[0],403);
 assert.equal((await call(path+'/move',w,{ply:0,move:move('e2','e5')}))[0],400);
 const sequence=[[w,'e2','e4'],[b,'e7','e5'],[b,'d8','h4'],[w,'a2','a3'],[b,'b8','c6'],[w,'a3','a4'],[w,'a4','a5'],[b,'h4','f2'],[b,'f2','e1']];
 // Black cannot capture e1 through f2; the two-ply capture is valid later.
 for(let n=0;n<sequence.length;n++){
   const [who,a,z]=sequence[n];
   if(n===4){assert.equal((await call(path+'/move',b,{ply:4,move:move('h4','e1')}))[0],400);assert.equal((await call(path+'/move',b,{ply:3,move:move('h4','f2')}))[0],409);}
   const [c,s]=await call(path+'/move',who,{ply:n,move:move(a,z)});assert.equal(c,200);assert.equal(s.moves.length,n+1);
 }
 const [,reconnected]=await call(path+'/join',w,{});assert.equal(reconnected.moves.length,9);assert.equal(reconnected.color,1);
 assert.equal((await call(path+'/move',w,{ply:9,move:move('a5','a6')}))[0],409);
 // A check at the start of a double turn can be ignored temporarily, not at its end.
 const w2=token(),b2=token(),[,room2]=await call('',w2,{color:1}),path2='/'+room2.id;await call(path2+'/join',b2,{});
 const checkSeq=[[w2,'e2','e4'],[b2,'e7','e5'],[b2,'d8','h4'],[w2,'a2','a3'],[b2,'h4','f2'],[w2,'a3','a4']];
 for(let n=0;n<checkSeq.length;n++){const [who,a,z]=checkSeq[n];assert.equal((await call(path2+'/move',who,{ply:n,move:move(a,z)}))[0],200);}
 assert.equal((await call(path2+'/move',w2,{ply:6,move:move('a4','a5')}))[0],400);
 assert.equal((await call(path2+'/move',w2,{ply:6,move:move('e1','f2')}))[0],200);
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


test('online king capture wins even while the capturing king is attacked',async t=>{
 const server=createApp();await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>server.close());
 const base=`http://127.0.0.1:${server.address().port}/api/rooms`,w=token(),b=token();
 async function call(path,who,data){const r=await fetch(base+path,{method:data===undefined?'GET':'POST',headers:{Authorization:'Bearer '+who,'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data)});return [r.status,await r.json()];}
 const [,created]=await call('',w,{color:1}),path='/'+created.id;await call(path+'/join',b,{});
 const seq=[[w,'e2','e4'],[b,'e7','e5'],[b,'d8','h4'],[w,'f1','c4'],[b,'h4','f2'],[w,'c4','f7'],[w,'f7','e8']];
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
 assert.equal(runInContext('kingAttacked(moves.reduce((s,m)=>apply(s,m),start()),1)',ctx),true);
 assert.equal((await call(path+'/move',b,{ply:7,move:move('f2','e1')}))[0],409);
});

test('native skill presets and website slider expose exactly Levels 1–20', async () => {
 const {readFileSync}=await import('node:fs');
 const {runInNewContext}=await import('node:vm');
 const {profiles,skills,estimatedElos}=await import('./public-engine/profiles.mjs');
 assert.deepEqual(skills,[-20,-11,-6,-4,-3,-2,-1,0,1,3,4,6,7,9,11,12,14,16,18,20]);
 assert.deepEqual(Object.keys(profiles).map(Number),Array.from({length:20},(_,i)=>i+1));
 const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
 const source=html.split('// Native Fairy-Stockfish skill presets')[1].split('// Server-authoritative online play.')[0];
 const elements=Object.fromEntries(['strength','strengthValue','strengthMin','strengthMax'].map(id=>[id,{value:0,setAttribute(){}}]));
 runInNewContext('//'+source+`
 publishedProfiles=profiles;updateStrengthOptions(profiles);
 assert.equal($('strength').max,'19');assert.equal($('strengthMin').textContent,'Level 1');assert.equal($('strengthMax').textContent,'Level 20');
 for(let i=0;i<20;i++){
   $('strength').value=String(i);updateStrengthLabel();assert.equal(selectedStrength(),i+1);
   assert.equal($('strengthValue').textContent,'Level '+(i+1)+' (~'+Math.round(estimatedElos[i]/100)*100+' Elo)');
   assert.equal(profileForLevel(i+1),profiles[i+1].profile);
 }
 `,{profiles,estimatedElos,assert,$:id=>elements[id]});
});

test('move sounds distinguish captures, castling, end-of-turn check and king capture', async () => {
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
 expectSound(position({a1:'K',h8:'k',g2:'R'},6),'g2','h2','check');
 expectSound(position({a1:'K',h8:'k',e5:'P',d5:'p'},3,0,['d6']),'e5','d6','capture');
 expectSound(position({a1:'K',h8:'k',h2:'R'}),'h2','h8','win');
 `,{assert,position});
});

test('right mouse chord cancels a held piece without a move or annotation', async () => {
 const {readFileSync}=await import('node:fs');
 const {runInNewContext}=await import('node:vm');
 const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
 const source=html.slice(html.indexOf('let drag=null,'),html.indexOf('function renderOutsideCoordinates()'));
 runInNewContext(`
 const events=new Map();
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

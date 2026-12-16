import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const js = readFileSync(new URL('./index.html', import.meta.url), 'utf8').split('<script>')[1].split('</script>')[0];
const section = (a,b) => js.slice(js.indexOf(a),js.indexOf(b));
const context = createContext({});
runInContext(js.split('// UI')[0]+section('function moveHighlights(', 'function render()'),context);
const run = code => JSON.parse(runInContext(`JSON.stringify(${code})`,context));

test('highlights follow the sequence, including overlapping moves and undo',()=>{
  runInContext(`const h=[start()];
    for(const move of ['d2d4','e7e5','e5e4','g1f3']){
      const s=h.at(-1);const m=legal(s).find(m=>uci(m)===move);
      if(!m)throw Error(move);h.push(apply(s,m));
    }`,context);
  assert.deepEqual(run('moveHighlights(h,0)'),{first:[],last:[]});
  assert.deepEqual(run('moveHighlights(h,1)'),{first:[],last:run('h[1].last')});
  assert.deepEqual(run('moveHighlights(h,2)'),{first:run('h[2].last'),last:[]});
  assert.deepEqual(run('moveHighlights(h,3)'),{first:run('h[2].last'),last:run('h[3].last')});
  assert.deepEqual(run('moveHighlights(h,4)'),{first:[],last:run('h[4].last')});
  assert.deepEqual(run('moveHighlights(h,2)'),{first:run('h[2].last'),last:[]});
  assert.deepEqual(run(`moveHighlights([{t:1},{t:-1,last:[100,68]},{t:-1,last:[20,52]},{t:1,last:[52,68]}],3)`),{first:[20,52],last:[52,68]});
});

test('board order and shortcut preserve selection and ignore editable inputs',()=>{
  const c=createContext({});
  runInContext(`let boardOrientation=1,config={human:-1},selected=52,renders=0;
    const squares=Array.from({length:64},(_,j)=>[(j>>3)*16+(j&7),j]);
    const board={children:[],append(el){this.children=this.children.filter(x=>x!==el);this.children.push(el);}};
    const $=()=>board;const render=()=>renders++;
    ${section('function orientBoard(',"$('flip').onclick")}`,c);
  runInContext('orientBoard(-1)',c);
  assert.equal(runInContext('board.children[0]',c),63);
  assert.equal(runInContext('board.children[63]',c),0);
  runInContext(`handleBoardShortcut({key:'x',preventDefault(){}})`,c);
  assert.equal(runInContext('boardOrientation',c),1);
  assert.equal(runInContext('board.children[0]',c),0);
  assert.equal(runInContext('selected',c),52);
  runInContext(`handleBoardShortcut({key:'X',target:{closest:()=>true},preventDefault(){throw Error('editable')}})`,c);
  assert.equal(runInContext('boardOrientation',c),1);
  runInContext(`handleBoardShortcut({key:'x',repeat:true,preventDefault(){throw Error('repeat')}})`,c);
  assert.equal(runInContext('renders',c),1);
});

test('overlapping highlights use the second move yellow',()=>{
  const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
  assert.match(html,/\.square\.first\.last:before\{background:#e8bc19;opacity:\.42\}/);
});

test('computer pacing delays fast results, not slow results, and cancels pending moves',()=>{
  const c=createContext({});
  runInContext(`let clock=0,job=0,thinking=false,paused=false,variantWorker=null,engineDetail='',botTimer=null;
    const MIN_BOT_MOVE_MS=900,history=[{}],cursor=0,config={profile:1},variantSource='';
    let timerId=0,scheduled=null,delay=-1,played=0,worker;
    const performance={now:()=>clock},isBotTurn=()=>true,status=()=>({done:false}),render=()=>{};
    const URL={createObjectURL:()=>'',revokeObjectURL:()=>{}},Blob=class{};
    class Worker{constructor(){worker=this;}postMessage(){}terminate(){}}
    const setTimeout=(fn,ms)=>{scheduled=fn;delay=ms;return ++timerId;};
    const clearTimeout=()=>{scheduled=null;};
    const play=()=>played++;
    ${section('function cancelBot()', 'function setupFields()')}`,c);
  const exec=code=>runInContext(code,c);
  exec('scheduleBot();clock=100;worker.onmessage({data:{result:{move:[1,2],depth:1,nodes:20}}})');
  assert.equal(exec('delay'),800);
  assert.equal(exec('thinking'),true);
  assert.equal(exec('played'),0);
  exec('scheduleBot();scheduled()');
  assert.equal(exec('played'),1);
  assert.equal(exec('thinking'),false);
  exec('scheduleBot();clock=1100;worker.onmessage({data:{result:{move:[1,2],depth:1,nodes:20}}})');
  assert.equal(exec('delay'),0);
  exec('const stale=scheduled;cancelBot();stale()');
  assert.equal(exec('played'),1);
  assert.equal(exec('thinking'),false);
});


test('material totals track captures, promotions and historical positions',()=>{
  const c=createContext({});
  runInContext(js.split('// UI')[0]+section('function materialTotals(', 'function renderMaterial('),c);
  const result=code=>JSON.parse(runInContext(`JSON.stringify(${code})`,c));
  assert.deepEqual(result('materialTotals(start())'),{'1':39,'-1':39});
  runInContext(`const original=start(), changed={...original,b:original.b.slice()};changed.b[0]='.';changed.b[96]='Q';`,c);
  assert.deepEqual(result('materialTotals(changed)'),{'1':47,'-1':34});
  assert.deepEqual(result('materialTotals(original)'),{'1':39,'-1':39});
});

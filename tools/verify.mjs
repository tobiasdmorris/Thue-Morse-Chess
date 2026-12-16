import {spawnSync} from 'node:child_process';
import {fixtures} from './fixtures.mjs';
import {legal,status,uci,turn,apply,sq} from './reference.mjs';
import {binary as exe} from './native.mjs';
function fen(s){let board=[];for(let y=0;y<8;y++){let row='',empty=0;for(let x=0;x<8;x++){let p=s.b[y*16+x];if(p=='.')empty++;else{if(empty)row+=empty;empty=0;row+=p;}}if(empty)row+=empty;board.push(row);}let slot=s.n;for(let i=0;i<s.n;i++)if(turn(i)==turn(i+1))slot++;return `${board.join('/')} ${s.t==1?'w':'b'} ${[1,2,4,8].map((v,i)=>s.c&v?'KQkq'[i]:'').join('')||'-'} ${s.ep.map(sq).join(',')||'-'} ${s.half} ${Math.floor(slot/2)+1}${s.turnReset?' tmreset':''}`;}
const cases=fixtures().filter(c=>!status(c.state).done);let tests=cases.map(c=>({...c,expected:legal(c.state).map(uci).sort()}));
const r=spawnSync(exe,{input:['setoption name UCI_Variant value thuemorse','setoption name Use NNUE value false',...tests.flatMap(c=>['position fen '+fen(c.state),'go perft 1']),'quit'].join('\n')+'\n',encoding:'utf8',maxBuffer:32*1024*1024,timeout:30000});if(r.error)throw r.error;const blocks=r.stdout.split(/Nodes searched: \d+\r?\n/);let errors=0;for(let i=0;i<tests.length;i++){const c=tests[i];const actual=[...blocks[i].matchAll(/^([a-h][1-8][a-h][1-8][qrbn]?): 1\r?$/gm)].map(m=>m[1]).sort();if(JSON.stringify(actual)!==JSON.stringify(c.expected)){errors++;if(errors<=20)console.log(c.name,fen(c.state),'missing',c.expected.filter(x=>!actual.includes(x)),'extra',actual.filter(x=>!c.expected.includes(x)));}}console.log({positions:tests.length,errors,edges:tests.reduce((a,b)=>a+b.expected.length,0),status:r.status,stderr:r.stderr});

if(errors||r.status!==0)process.exitCode=1;

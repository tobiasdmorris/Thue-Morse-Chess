import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {tacticalCases,verifyTactical} from './tactical-tests.mjs';
import {turn,sq} from './reference.mjs';
function fen(s){let board=[];for(let y=0;y<8;y++){let row='',empty=0;for(let x=0;x<8;x++){let p=s.b[y*16+x];if(p=='.')empty++;else{if(empty)row+=empty;empty=0;row+=p;}}if(empty)row+=empty;board.push(row);}let slot=s.n;for(let i=0;i<s.n;i++)if(turn(i)==turn(i+1))slot++;return `${board.join('/')} ${s.t==1?'w':'b'} ${[1,2,4,8].map((v,i)=>s.c&v?'KQkq'[i]:'').join('')||'-'} ${s.ep.map(sq).join(',')||'-'} ${s.half} ${Math.floor(slot/2)+1}${s.turnReset?' tmreset':''}`;}
import {binary as exe} from './native.mjs';
for(const c of tacticalCases()){
 const t=Date.now(),p=spawn(exe),rl=createInterface({input:p.stdout});let plan,last;
 const result=await new Promise(resolve=>{const timer=setTimeout(()=>{p.kill();resolve('timeout')},25000);p.on('exit',code=>{clearTimeout(timer);resolve('exit '+code)});rl.on('line',line=>{if(line.startsWith('info depth'))last=line;if(line.startsWith('info string bestturn '))plan=line.slice(21).trim().split(/\s+/);if(line.startsWith('bestmove ')){clearTimeout(timer);p.stdin.write('quit\n');resolve('ok');}});p.stdin.write(`setoption name UCI_Variant value thuemorse\nsetoption name Use NNUE value false\nsetoption name Threads value 1\nposition fen ${fen(c.state)}\ngo nodes ${c.profile.nodes} depth ${c.profile.depth}\n`);});try{if(result!=='ok')throw Error(result);verifyTactical(c,plan);console.log('PASS',c.name,plan,Date.now()-t,last);}catch(e){process.exitCode=1;console.log('FAIL',c.name,plan,Date.now()-t,e.message,last);}
}

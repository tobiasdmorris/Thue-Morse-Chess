import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {fileURLToPath} from 'node:url';
import {start,turn,legal,apply,status,uci,seeded} from './reference.mjs';
import {validatePlan} from './turn-plan.mjs';
export const binary=fileURLToPath(new URL(`../../Fairy-Stockfish-multimove/src/stockfish${process.platform==='win32'?'.exe':''}`,import.meta.url));
export function replay(moves){
  if(!Array.isArray(moves)||moves.length>4096)throw Error('Invalid game history');
  let state=start();const tokens=[];
  for(const text of moves){
    if(typeof text!=='string'||!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(text)||status(state).done)throw Error('Invalid move history');
    const move=legal(state).find(m=>uci(m)===text);if(!move)throw Error('Illegal move in history');
    const next=apply(state,move,false);tokens.push(text);
    if(next.t===state.t&&!status(next).done)tokens.push('pass');
    state=next;
  }
  return {state,tokens};
}
export function randomPlan(state,rng){
  const side=state.t,plan=[];
  while(state.t===side&&!status(state).done){const moves=legal(state),move=moves[Math.floor(rng()*moves.length)];plan.push(uci(move));state=apply(state,move,false);}
  return plan;
}
export function chooseTurn(moves,profile,{seed=0,signal,timeoutMs=170000,executable=binary}={}){
  const {state,tokens}=replay(moves);
  if(status(state).done)throw Error('Game finished');
  const rng=seeded(seed);
  if(profile.blunder&&rng()<profile.blunder)return Promise.resolve(randomPlan(state,rng));
  if(signal?.aborted)return Promise.reject(Error('Search cancelled'));
  return new Promise((resolve,reject)=>{
    const child=spawn(executable,[],{stdio:['pipe','pipe','pipe'],windowsHide:true});
    const lines=createInterface({input:child.stdout});let done=false,plan=null,first=null,errors='';
    const finish=(error,result)=>{if(done)return;done=true;clearTimeout(timer);signal?.removeEventListener('abort',abort);lines.close();child.kill();if(error)reject(error);else resolve(result);};
    const abort=()=>finish(Error('Search cancelled'));
    const timer=setTimeout(()=>finish(Error('Search timed out')),timeoutMs);
    signal?.addEventListener('abort',abort,{once:true});
    child.stderr.on('data',c=>{errors=(errors+c).slice(-4096);});
    child.on('error',e=>finish(e));child.stdin.on('error',e=>finish(e));
    child.on('exit',(code,signal)=>finish(Error(`Native engine exited (${code??signal}): ${errors}`)));
    lines.on('line',line=>{
      if(line.startsWith('info string bestturn '))plan=line.slice(21).trim().split(/\s+/);
      if(!line.startsWith('bestmove '))return;
      first=line.split(/\s+/)[1];
      try{if(!plan||plan[0]!==first)throw Error('Engine did not return a complete turn');validatePlan(state,plan);finish(null,plan);}catch(e){finish(e);}
    });
    child.stdin.write([
      'setoption name UCI_Variant value thuemorse','setoption name Use NNUE value false',
      'setoption name Threads value 1','setoption name Hash value 16',
      `setoption name Skill Level value ${profile.skill}`,`position startpos${tokens.length?' moves '+tokens.join(' '):''}`,
      `go nodes ${profile.nodes} depth ${profile.depth}`,''].join('\n'));
  });
}

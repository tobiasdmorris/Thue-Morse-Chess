import {start,turn,legal,apply,status,uci,seeded} from './reference.mjs';
import {validatePlan} from './turn-plan.mjs';
export function replay(moves) {
  if(!Array.isArray(moves)||moves.length>4096)throw Error('Invalid game history');
  let state=start();const tokens=[];
  for(const text of moves){
    if(typeof text!=='string'||!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(text)||status(state).done)throw Error('Invalid move history');
    const move=legal(state).find(m=>uci(m)===text);if(!move)throw Error('Illegal move in history');
    const next=apply(state,move,false);tokens.push(text);
    if(next.t===state.t&&!status(next).done)tokens.push('pass');state=next;
  }
  return {state,tokens};
}
export function parsePlan(output,state){
  const lines=output.split(/\r?\n/), plan=lines.findLast(line=>line.startsWith('info string bestturn '))?.slice(21).trim().split(/\s+/);
  const first=lines.findLast(line=>line.startsWith('bestmove '))?.split(/\s+/)[1];
  if(!plan||plan[0]!==first)throw Error('Engine did not return a complete turn: '+output.slice(-2000).trim());
  validatePlan(state,plan);return plan;
}
export function chooseTurn(engine,moves,profile,seed){
  const {state,tokens}=replay(moves);
  if(status(state).done)throw Error('Game finished');
  const rng=seeded(seed);
  if(profile.blunder&&rng()<profile.blunder){let s=state;const plan=[];while(s.t===state.t&&!status(s).done){const options=legal(s),m=options[Math.floor(rng()*options.length)];plan.push(uci(m));s=apply(s,m,false);}validatePlan(state,plan);return plan;}
  return parsePlan(engine.runSearch('',tokens.join(' '),profile.nodes,profile.depth,profile.skill,false),state);
}
export function fen(s){
  const rows=[];for(let y=0;y<8;y++){let row='',empty=0;for(let x=0;x<8;x++){const p=s.b[y*16+x];if(p==='.')empty++;else{if(empty)row+=empty;empty=0;row+=p;}}if(empty)row+=empty;rows.push(row);}
  let slot=s.n;for(let i=0;i<s.n;i++)if(turn(i)===turn(i+1))slot++;
  const square=i=>'abcdefgh'[i&7]+(8-(i>>4));
  return `${rows.join('/')} ${s.t===1?'w':'b'} ${[1,2,4,8].map((v,i)=>s.c&v?'KQkq'[i]:'').join('')||'-'} ${s.ep.map(square).join(',')||'-'} ${s.half} ${Math.floor(slot/2)+1}`;
}

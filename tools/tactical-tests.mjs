import {start,legal,apply,uci,status,turn} from './reference.mjs';
import {position} from './fixtures.mjs';
export function playLine(line){let s=start();for(const u of line)s=play(s,u);return s;}
export function play(s,u){const m=legal(s).find(m=>uci(m)===u);if(!m)throw Error('Illegal fixture move '+u);return apply(s,m,false);}
export function afterPlan(s,plan){for(const u of plan)s=play(s,u);return s;}
// Independent JS rule oracle for a direct capture in the current complete turn.
export function captureThisTurn(s){
 if(status(s).done)return false;
 const attacker=s.t,king=attacker===1?'k':'K';
 for(const m of legal(s)){
  if(s.b[m[1]]===king)return true;
  if(turn(s.n+1)!==attacker)continue;
  const next=apply(s,m,false);
  if(status(next).done)continue;
  if(legal(next).some(r=>next.b[r[1]]===king))return true;
 }
 return false;
}
export function forcedCaptureInFour(s){
 if(status(s).done)return false;
 if(captureThisTurn(s))return true;
 const attacker=s.t;
 if(turn(s.n+1)!==-attacker||turn(s.n+2)!==attacker||turn(s.n+3)!==attacker)return false;
 return legal(s).some(m=>{
  const d=apply(s,m,false),end=status(d);
  if(end.done)return end.winner===attacker;
  return legal(d).every(r=>captureThisTurn(apply(d,r,false)));
 });
}
export const tacticalCases=()=>[
 ...[32768,131072,1048576].map(nodes=>({name:`Nc3 defense / ${nodes}`,state:playLine(['b1c3']),profile:{nodes,depth:20,noise:0,blunder:0},seed:42,expect:'avoid-four'})),
 {name:'quiet Nb5 setup',state:playLine(['b1c3','g8f6','a7a5']),profile:{nodes:131072,depth:20,noise:0,blunder:0},seed:42,expect:'force-three'},
 {name:'knight double capture',state:playLine(['b1c3','g8f6','a7a5','c3b5','b8c6']),profile:{nodes:32768,depth:12,noise:0,blunder:0},seed:42,expect:'capture'},
 {name:'quiet slider double capture',state:position({a1:'K',h8:'k',d2:'Q'},5),profile:{nodes:512,depth:4,noise:0,blunder:0},seed:42,expect:'capture'},
 {name:'quiet knight double capture',state:position({a1:'K',e8:'k',b5:'N',c7:'p',d6:'p'},5),profile:{nodes:512,depth:4,noise:0,blunder:0},seed:42,expect:'capture'},
 {name:'quiet discovered rook capture',state:position({h1:'K',a8:'k',a1:'R',a3:'B'},5),profile:{nodes:512,depth:4,noise:0,blunder:0},seed:42,expect:'capture'},
 {name:'black knight double capture',state:position({e1:'K',a8:'k',b4:'n',c2:'P',d3:'P'},1),profile:{nodes:512,depth:4,noise:0,blunder:0},seed:42,expect:'capture'},
 {name:'king capture overrides draw boundary',state:position({a1:'K',h8:'k',d2:'Q'},5,0,[],99),profile:{nodes:512,depth:4,noise:0,blunder:0},seed:42,expect:'capture'},
 {name:'capture overrides self-check',state:position({e1:'K',a8:'k',e8:'r',a7:'Q'},5),profile:{nodes:512,depth:4,noise:0,blunder:0},seed:42,expect:'capture'}
];
export function verifyTactical(c,plan){
 const after=afterPlan(c.state,plan);
 if(c.expect==='avoid-four'&&forcedCaptureInFour(after))throw Error(`${c.name}: opponent has a forced capture`);
 if(c.expect==='force-three'&&(status(after).done?status(after).winner!==c.state.t:!legal(after).every(r=>captureThisTurn(apply(after,r,false)))))throw Error(`${c.name}: missed forcing setup`);
 if(c.expect==='draw'&&(plan.length!==1||!status(after).done||status(after).winner!==0))throw Error(`${c.name}: failed to stop at draw`);
 if(c.expect==='capture'&&(after.b.includes(c.state.t===1?'k':'K')||status(after).winner!==c.state.t))throw Error(`${c.name}: failed to capture king`);
}

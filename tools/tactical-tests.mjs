import {start,legal,apply,uci,status} from './reference.mjs';
import {position} from './fixtures.mjs';
export function playLine(line){return afterPlan(start(),line)}
export function play(s,u){const m=legal(s).find(m=>uci(m)===u);if(!m)throw Error('Illegal fixture move '+u);return apply(s,m,false);}
export function afterPlan(s,plan){return plan.reduce(play,s);}
export function tacticalCases(){
 const cases = [32768,131072,1048576].map(nodes=>({name:'Nc3 defense / '+nodes,state:playLine(['b1c3']),profile:{nodes,depth:20},expect:'defend'}));
 for(const [name,line] of [
  ['Nb5 double-turn mate','b1c3 g8f6 b8c6'],
  ['Qg4 double-turn mate','e2e4 g8f6 f6e4'],
  ['Nf5 double-turn mate','e2e4 d7d6 b8c6 g1f3 e7e6 b1c3 c3b5 d8h4 e8e7 f3h4 d1g4 c8d7 g4g3 c6d4 d4b5']
 ])cases.push({name,state:playLine(line.split(' ')),profile:{nodes:32768,depth:12},expect:'mate'});
 cases.push({name:'defend against two-move threat',state:playLine(['e2e4','d7d5','c7c6','f1b5']),profile:{nodes:4096,depth:8},expect:'legal'});
 cases.push({name:'escape the ladder',state:position({a8:'r',b7:'r',h8:'k',a1:'K'},9),profile:{nodes:4096,depth:6},expect:'legal'});
 return cases;
}
export function verifyTactical(c,plan){
 const after=afterPlan(c.state,plan);
 if(!after.b.includes('k')||!after.b.includes('K')||after.t===c.state.t)throw Error(c.name+': incomplete turn');
 if(c.expect==='defend' && legal(after).some(m=>status(apply(after,m,false)).winner===after.t))throw Error(c.name+': allowed mate in one');
 if(c.expect==='mate' && status(after).winner!==c.state.t)throw Error(c.name+': missed mate');
}

import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {performance} from 'node:perf_hooks';
import {appendFileSync,writeFileSync} from 'node:fs';
import {parseArgs} from 'node:util';
import {start,legal,apply,status,uci} from './reference.mjs';
import {parsePlan} from '../public-engine/transport.mjs';
const {values:o}=parseArgs({options:{binary:{type:'string'},nodes:{type:'string',default:'32768'},workers:{type:'string',default:'4'},plies:{type:'string',default:'100'},output:{type:'string',default:'quick-results.jsonl'},pairs:{type:'string',default:'1'},offset:{type:'string',default:'0'}}});
if(!o.binary)throw Error('Supply --binary path to synchronous native bridge');
import {skills} from '../public-engine/profiles.mjs';
const nodes=Number(o.nodes),maxPlies=Number(o.plies),workers=Number(o.workers),repeats=Number(o.pairs);
const openings=[['e2e4'],['d2d4'],['b1c3'],['g1f3']];
const jobs=[];const add=(lo,hi)=>{for(let r=0;r<repeats;r++)for(const whiteHigh of [false,true])jobs.push({lo,hi,whiteHigh,opening:openings[(lo+hi+r+Number(o.offset))%openings.length]});};
for(const lo of [0,4,9,14,17])add(lo,19);
for(let i=0;i<19;i++)add(i,i+1);
class Engine{
 constructor(){this.child=spawn(o.binary,[],{stdio:['pipe','pipe','inherit'],windowsHide:true});this.lines=createInterface({input:this.child.stdout});this.out=[];this.pending=null;this.lines.on('line',line=>{if(line==='END_REQUEST'){const p=this.pending;this.pending=null;p?.resolve(this.out.join('\n'));this.out=[];}else this.out.push(line);});this.child.on('error',err=>this.pending?.reject(err));this.child.on('exit',c=>this.pending?.reject(Error(`Engine exited ${c}`)));}
 search(tokens,skill){return new Promise((resolve,reject)=>{this.pending={resolve,reject};this.child.stdin.write(`${nodes} 20 ${skill} 0\t\t${tokens.join(' ')}\n`);});}
 close(){this.child.stdin.end();}
}
function play(s,text,tokens){const move=legal(s).find(m=>uci(m)===text);if(!move)throw Error(`Illegal move ${text}`);const n=apply(s,move,false);tokens.push(text);if(n.t===s.t&&!status(n).done)tokens.push('pass');return n;}
async function game(engine,j){let s=start(),tokens=[],moves=[],searches=0;const begin=performance.now();for(const m of j.opening){s=play(s,m,tokens);moves.push(m);}let outcome=status(s);while(!outcome.done&&s.n<maxPlies){const high=(s.t===1)===j.whiteHigh;const skill=skills[high?j.hi:j.lo];const plan=parsePlan(await engine.search(tokens,skill),s);searches++;for(const m of plan){s=play(s,m,tokens);moves.push(m);}outcome=status(s);}
const highColor=j.whiteHigh?1:-1;return {...j,lowSkill:skills[j.lo],highSkill:skills[j.hi],nodes,plies:s.n,searches,seconds:(performance.now()-begin)/1000,capped:!outcome.done,score:outcome.done?(outcome.winner===0?.5:outcome.winner===highColor?1:0):null,reason:outcome.done?outcome.text:'Ply cap',moves};}
writeFileSync(o.output,'');let index=0,complete=0;async function worker(){const engine=new Engine();try{while(index<jobs.length){const job=jobs[index++];const result=await game(engine,job);appendFileSync(o.output,JSON.stringify(result)+'\n');console.log(`${++complete}/${jobs.length}: ${result.lowSkill} vs ${result.highSkill}, high=${result.score}, ${result.plies} plies, ${result.seconds.toFixed(1)}s`);}}finally{engine.close();}}
await Promise.all(Array.from({length:workers},worker));

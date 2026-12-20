import {parentPort} from 'node:worker_threads';
import createEngine from '../public-engine/fairy-engine.mjs';
import {replay,prepareTurn,guardDraw} from '../public-engine/transport.mjs';
import {profiles} from '../public-engine/profiles.mjs';
import {kingCapturePlan,status} from '../public-engine/reference.mjs';
import {afterPlan} from './tactical-tests.mjs';
import {validatePlan} from '../public-engine/turn-plan.mjs';
const engine=await createEngine();
const off={offensiveGuard:0,defensiveGuard:0,criticalDefensiveGuard:0};
parentPort.on('message',({row,levels,seeds,verify})=>{
  const {moves,id,fold,kind}=row;
  const {state,tokens}=replay(moves);
  const result=[];
  for(const level of levels){
    const p=profiles[level].profile;
    const outputs=new Map();
    const errors=[];
    for(let i=0;i<seeds;i++){
      const seed=(id+Math.imul(0x9e3779b9,i+1))>>>0;
      const d=prepareTurn(state,p,seed,verify?undefined:off);
      if(!d.moves&&!outputs.has(d.width)){
        const args=['',tokens.join(' '),p.nodes,p.depth];
        outputs.set(d.width,d.width===1?engine.runSearch(...args,p.skill,false):engine.runAnalysis(...args,d.width));
      }
      const plan=d.moves??d.finish(outputs.get(d.width));
      validatePlan(state,plan);
      const end=afterPlan(state,plan);
      const outcome=status(end);
      const failed=kind==='win'?outcome.winner!==state.t:!outcome.done&&!!kingCapturePlan(end);
      if(failed)errors.push(guardDraw(seed,kind==='win'));
    }
    result.push({id,fold,kind,level,errors});
  }
  parentPort.postMessage(result);
});

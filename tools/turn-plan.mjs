import {legal,status,apply,uci} from './reference.mjs';

// Check the complete plan against the authoritative rules before executing any ply.
export function validatePlan(state,plan){
  if(!Array.isArray(plan)||plan.length<1||plan.length>2)throw Error('Invalid turn plan length');
  const side=state.t, moves=[];
  for(const notation of plan){
    const options=legal(state);
    if(state.t!==side||status(state,options).done)throw Error('Plan extends beyond the turn or game');
    const move=options.find(m=>uci(m)===notation);
    if(!move)throw Error(`Illegal planned move: ${notation}`);
    moves.push(move);state=apply(state,move,false);
  }
  if(state.t===side&&!status(state,legal(state)).done)throw Error('Incomplete turn plan');
  return moves;
}

import createEngine from './fairy-engine.mjs';
import {pack,decode} from './protocol.mjs';
const ready=createEngine();
self.onmessage=async({data:{state,profile,seed}})=>{
  try{const engine=await ready;self.postMessage({moves:decode(engine.chooseTurn(pack(state,profile,seed)))});}
  catch(error){self.postMessage({error:String(error)});}
};

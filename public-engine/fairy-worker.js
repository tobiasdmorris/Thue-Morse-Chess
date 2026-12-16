import createEngine from './fairy-engine.mjs';
import {profiles} from './profiles.mjs';
import {chooseTurn} from './transport.mjs';
let engine;
self.onmessage=async ({data})=>{
  try {
    const profile=profiles[data.level]?.profile;
    if(!profile||!Number.isInteger(data.seed)||data.seed<0||data.seed>0xffffffff)throw Error('Invalid level or seed');
    engine??=createEngine();
    const moves=chooseTurn(await engine,data.moves,profile,data.seed);
    self.postMessage({moves});
  }catch(error){engine=null;self.postMessage({error:String(error)});}
};

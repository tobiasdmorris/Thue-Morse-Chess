import createEngine from './fairy-engine.mjs';
import {profiles} from './profiles.mjs';
import {chooseTurn,analyzePosition} from './transport.mjs';
let engine;
self.onmessage=async ({data})=>{
  try {
    if(data.type==='analysis'){
      const {threads=1, hash=32, millis=8000} = data;
      if (!Number.isInteger(threads) || threads < 1 || threads > Math.min(8,navigator.hardwareConcurrency || 1)
          || ![16,32,64,128].includes(hash) || !Number.isInteger(millis) || millis<0 || millis>300000)
        throw Error('Invalid engine settings');
      if (threads>1 && !self.crossOriginIsolated) throw Error('Select one thread and retry.');
      const factory = threads>1 ? (await import('./fairy-mt.mjs')).default : createEngine;
      engine ??= factory({tmHelpers:threads-1});
      if (!(await engine).configureAnalysis(threads,hash,millis)) throw Error('Unsupported engine settings');
      const analysis=analyzePosition(await engine,data.moves,data.nodes,data.multiPV??3,data.root, analysis => self.postMessage({analysis, progress:true}));
      self.postMessage({analysis});return;
    }
    const profile=profiles[data.level]?.profile;
    if(!profile||!Number.isInteger(data.seed)||data.seed<0||data.seed>0xffffffff)throw Error('Invalid level or seed');
    engine??=createEngine();
    const moves=chooseTurn(await engine,data.moves,profile,data.seed);
    self.postMessage({moves});
  }catch(error){engine=null;self.postMessage({error:String(error)});}
};

import { parentPort } from 'node:worker_threads';
import { playPair } from './calibration-core.mjs';
parentPort.on('message',({index,reference,candidate,seed})=>{
  try{parentPort.postMessage({index,pair:playPair(reference,candidate,seed)});}
  catch(error){parentPort.postMessage({index,error:String(error)});}
});

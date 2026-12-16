// Uncalibrated profiles. The nominal labels exist only for UI compatibility.
// No old calibration result is compatible with this different search engine.
const settings=[
  [64,0,1],[128,0,.85],[256,0,.60],[512,1,.35],
  [1024,3,.18],[2048,5,.08],[4096,7,0],[8192,9,0],
  [16384,11,0],[32768,13,0],[65536,15,0],[131072,17,0],
  [262144,19,0],[1048576,20,0]
];
export const profiles=Object.fromEntries(settings.map(([nodes,skill,blunder],i)=>[200*(i+1),{profile:{nodes,skill,blunder,depth:i===13?20:12},provisional:true}]));

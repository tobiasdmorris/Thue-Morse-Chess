export const anchor=2800;
export const spacing=200;
export const targets=Array.from({length:anchor/spacing},(_,i)=>spacing*(i+1));
const p=(nodes,noise=0,blunder=0)=>({nodes,depth:12,noise,blunder});
export const candidates=[...([1,.99,.97,.94,.9,.85,.78,.7,.6,.5,.4,.3,.2,.1].map(b=>p(1,650,b))),p(1,650),p(1,450),p(1,300),p(1,200),p(8,150),p(32,100),p(64,65),p(128,50),p(256,40),p(512,35),p(768,20),p(1024,12),p(2048,8),p(4096),p(8192),p(16384),p(32768),p(65536),p(131072),p(262144),p(524288),{...p(1048576),depth:20}];
// Playable presets only: these indices are not a measured Elo scale.
export const anchorIndex=candidates.length-1;
const presetIndices=[0,3,6,9,12,15,18,21,23,25,27,30,33,anchorIndex];
export const presets=Object.fromEntries(targets.map((key,i)=>[key,{profile:candidates[presetIndices[i]]}]));

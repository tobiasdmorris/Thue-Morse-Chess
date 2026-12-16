import {anchor,anchorIndex,spacing,targets,presets,candidates} from './profiles.mjs';
const same=(a,b)=>a&&b&&['nodes','depth','noise','blunder'].every(k=>a[k]===b[k]);
export function deploymentProfiles(data,proof,vectorHash){
  const result=structuredClone(presets);
  for(const t of targets)result[t].provisional=t!==anchor;
  result[anchor].anchored=true;
  if(!data||!proof||proof.version!==1||proof.vectorsSha256!==vectorHash||!/^[a-f0-9]{64}$/.test(proof.binarySha256??'')||data.binarySha256!==proof.binarySha256||data.version!==3||data.turnPlanning!==true||data.anchor!==anchor||data.anchorIndex!==anchorIndex||data.spacing!==spacing)return {profiles:result,provisional:true,accepted:0};
  const top=data.profiles?.[anchor];if(!top?.anchored||top.index!==anchorIndex||!same(top.profile,candidates[anchorIndex]))return {profiles:result,provisional:true,accepted:0};
  let previous=anchorIndex,last=anchor,accepted=0;
  for(let t=anchor-spacing;t>=spacing;t-=spacing){const p=data.profiles[t];if(!p?.validated||p.referenceTarget!==t+spacing||!Number.isInteger(p.index)||p.index<0||p.index>=previous||!same(p.profile,candidates[p.index])||!Number.isFinite(p.measuredDelta)||Math.abs(p.measuredDelta+spacing)>50)break;result[t]={profile:{...p.profile},provisional:false};previous=p.index;last=t;accepted++;}
  // Preserve monotone candidate ordering below the validated prefix. If too few distinct
  // candidates remain, omit surplus provisional slots rather than duplicate them.
  if(!accepted)return {profiles:result,provisional:true,accepted:0};
  const lower=targets.filter(t=>t<last);const slots=Math.min(lower.length,previous);
  for(const t of lower)delete result[t];
  for(let i=0;i<slots;i++){const t=lower[lower.length-slots+i],idx=Math.min(previous-1,Math.floor(i*previous/slots));result[t]={profile:{...candidates[idx]},provisional:true};}
  return {profiles:result,provisional:slots>0,accepted};
}

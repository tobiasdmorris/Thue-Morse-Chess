import {readFileSync, writeFileSync, renameSync,copyFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {profiles} from '../public-engine/profiles.mjs';
import {profileKey} from '../public-engine/transport.mjs';

if(process.argv.length<3)throw Error('Supply one or more completed run directories');
const filename='public-engine/transport.mjs';
const marker=/\/\* tactical-fit \*\/([\s\S]*?)\/\* end-fit \*\//;
const original=readFileSync(filename,'utf8');
const clean=s=>s.replaceAll('\r\n','\n').replace(marker,'');
const table=JSON.parse(original.match(marker)[1]);
const valid=new Set(Object.values(profiles).slice(0,13).map(x=>profileKey(x.profile)));
for(const dir of process.argv.slice(2)){
  const source=readFileSync(join(dir,'transport.mjs'),'utf8');
  if(clean(source)!==clean(original))throw Error('Transport source changed. Re-run the fit.');
  const next=JSON.parse(source.match(marker)[1]);
  for(const [key,row] of Object.entries(next)){
    if(!valid.has(key)||!Array.isArray(row)||row.length!==3||row.some(x=>!Number.isFinite(x)||x<0||x>1))
      throw Error('Unknown profile or invalid probabilities');
    table[key]=row;
  }
}
const text=original.replace(marker,'/* tactical-fit */ '+JSON.stringify(table,null,2)+' /* end-fit */');
if(text===original){console.log('Already applied');process.exit(0);}
mkdirSync('fairy-tuning-backups',{recursive:true});
const backup='fairy-tuning-backups/transport-'+Date.now()+'.mjs';
copyFileSync(filename,backup);
writeFileSync(filename+'.tmp',text);
renameSync(filename+'.tmp',filename);
console.log('Previous transport saved in',backup);

import {readFileSync,writeFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
const quota={win:3457,other:3000,threat:2000,only:543,quiet:1000};
const pool=process.argv.slice(2).flatMap(file=>readFileSync(file,'utf8').trim().split('\n').map(JSON.parse));
const rows=pool.sort((a,b)=>a.id-b.id).filter(r=>quota[r.kind]-->0);
if(rows.length!==10000)throw Error('Insufficient cases for this sample');
writeFileSync('tools/tactical-cases.json.gz',gzipSync(JSON.stringify(rows)));

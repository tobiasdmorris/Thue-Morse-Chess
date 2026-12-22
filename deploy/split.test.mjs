import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {cpSync,mkdirSync,mkdtempSync,writeFileSync,readFileSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Script} from 'node:vm';
import {createApp} from '../server.mjs';
import {build} from './static.mjs';
import {profiles} from '../public-engine/profiles.mjs';
const frontend='https://play.example.org';
test('Multiplayer accepts the configured site, retains authentication and redirects public pages',async t=>{
  const server=createApp({frontend,redirect:true});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const base='http://127.0.0.1:'+server.address().port;
  const headers={Origin:frontend};
  const allow='access-control-allow-origin';
  const rooms=base+'/api/rooms';
  const preflight=await fetch(rooms,{method:'OPTIONS',headers:{...headers,'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'authorization,content-type'}});
  assert.equal(preflight.status,204);
  assert.equal(preflight.headers.get(allow),frontend);
  assert.match(preflight.headers.get('access-control-allow-headers'),/Authorization/);
  assert.equal((await fetch(rooms,{method:'OPTIONS',headers:{Origin:'https://other.example.org'}})).status,403);
  const health=await fetch(base+'/health',{headers});
  assert.equal(health.headers.get(allow),frontend);
  assert.ok((await health.json()).ok);
  const token=()=>randomBytes(16).toString('hex');
  async function post(path,who,body,status){
    const r=await fetch(rooms+path,{method:'POST',headers:{...headers,Authorization:'Bearer '+who,'Content-Type':'application/json'},body:JSON.stringify(body)});
    assert.equal(r.status,status);
    assert.equal(r.headers.get(allow),frontend);
    return r.json();
  }
  const white=token();
  const path='/'+(await post('',white,{color:1},201)).id;
  await post(path+'/join',token(),{},200);
  const move={ply:0,move:[100,68,'','']};
  await post(path+'/move',token(),move,403);
  assert.equal((await post(path+'/move',white,move,200)).moves.length,1);
  for(const path of ['/','/rules','/strategy','/engine','/notation','/sequence','/sitemap.xml']){
    const r=await fetch(base+path+'?x=1',{redirect:'manual'});
    assert.equal(r.status,301);
    assert.equal(r.headers.get('location'),frontend+path+(['/','/sitemap.xml'].includes(path)?'':'/')+'?x=1');
  }
});
test('Static build keeps levels, diagrams, verification and browser engine on the new origin',t=>{
  const root=mkdtempSync(join(tmpdir(),'chess-test-'));
  t.after(()=>rmSync(root,{force:true,recursive:true}));
  for(const file of ['index.html','pages','sitemap.xml','robots.txt','public-engine'])cpSync(file,join(root,file),{recursive:true});
  mkdirSync(join(root,'pieces/cburnett'),{recursive:true});
  for(const colour of 'wb')for(const piece of 'KQBNRP')writeFileSync(join(root,'pieces/cburnett',colour+piece+'.svg'),'<svg/>');
  for(const file of ['google123.html','public-engine/fairy-mt.mjs','public-engine/fairy-mt.wasm','public-engine/fairy-engine.mjs','public-engine/fairy-engine.wasm','public-engine/source.tar.gz'])writeFileSync(join(root,file),'fixture');
  build(root,frontend);
  const dist=join(root,'dist-chess');
  const read=file=>readFileSync(join(dist,file),'utf8');
  const html=read('index.html');
  const schemas=[...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m=>JSON.parse(m[1]));
  assert.ok(schemas.some(item=>item['@type']==='WebApplication'));
  const sites=schemas.filter(item=>item['@type']==='WebSite');
  assert.equal(sites.length,1);
  assert.equal(sites[0].name,'Play Thue-Morse Chess');
  assert.equal(sites[0].url,frontend+'/');
  assert.ok(html.includes('rel="icon" type="image/png" sizes="192x192" href="/favicon.png"'));
  const png=readFileSync(join(dist,'favicon.png'));
  assert.equal(png.toString('hex',0,8),'89504e470d0a1a0a');
  assert.equal(png.readUInt32BE(16),192);
  assert.equal(png.readUInt32BE(20),192);
  new Script(html.split('<script>').at(-1).split('</script>')[0]);
  assert.ok(html.includes("fetch('/engine/levels.json'"));
  assert.ok(html.includes("fetch('https://thue-morse-chess.onrender.com/api/rooms'+path"));
  assert.ok(html.includes('await wakeMultiplayer();'));
  assert.deepEqual(JSON.parse(read('engine/levels.json')).profiles,JSON.parse(JSON.stringify(profiles)));
  assert.equal(read('google123.html'),'fixture');
  assert.ok(read('robots.txt').includes(frontend+'/sitemap.xml'));
  for(const page of ['','rules/','strategy/','notation/','engine/','sequence/']){
    assert.ok(read(page+'index.html').includes('rel="canonical" href="'+frontend+'/'+page+'"'));
    assert.ok(read('sitemap.xml').includes('<loc>'+frontend+'/'+page+'</loc>'));
  }
  assert.ok(!existsSync(join(dist,'server.mjs')));
});

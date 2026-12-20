import {mkdirSync,readFileSync,writeFileSync,copyFileSync,readdirSync,existsSync,statSync,rmSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {profiles} from '../public-engine/profiles.mjs';
import {originOf} from './routing.mjs';

const old='https://thue-morse-chess.onrender.com';
export function build(root,site,backend=old) {
  site=originOf(site);
  backend=originOf(backend);
  if(site===backend) throw Error('Use a different origin for the static site');
  const out=join(root,'dist-chess');
  if(existsSync(out)&&!existsSync(join(out,'engine/levels.json')))throw Error('Move existing dist-chess folder before building');
  rmSync(out,{force:true,recursive:true});
  function dest(file){
    const target=join(out,file);
    mkdirSync(dirname(target),{recursive:true});
    return target;
  }
  const read=file=>readFileSync(join(root,file),'utf8');
  const write=(file,text)=>writeFileSync(dest(file),text);
  const copy=(file,target=file)=>copyFileSync(join(root,file),dest(target));
  const pageLinks=text=>text.replaceAll(old,site).replace(/(\/(?:rules|notation|strategy|engine|sequence))(?=["'<])/g,'$1/');
  const home=read('index.html');
  if(!home.includes("fetch('/api/rooms'+path") || !home.includes("fetch('/api/fairy-levels'") ||
     !home.includes('async function enterRoom(')) throw Error('Unrecognised multiplayer client');
  const wake=`async function wakeMultiplayer(){
    $('setupError').textContent='Connecting to multiplayer. The server may take a minute to start.';
    const deadline=Date.now()+95000;
    while(Date.now()<deadline){
      try {
        const r=await fetch('${backend}/health',{cache:'no-store',signal:AbortSignal.timeout(12000)});
        if(r.ok && (await r.json()).ok)return;
      } catch {}
      await new Promise(resolve=>setTimeout(resolve,2500));
    }
    throw Error('Multiplayer did not respond. Please retry or select another game mode.');
  }
  `;
  const html=pageLinks(home)
    .replace("fetch('/api/fairy-levels'", "fetch('/engine/levels.json'")
    .replace("fetch('/api/rooms'+path", "fetch('"+backend+"/api/rooms'+path")
    .replace('async function enterRoom(',wake+'async function enterRoom(')
    .replace('const token=joinId?', 'await wakeMultiplayer();\n    const token=joinId?')
    .replace('Multiplayer server unavailable. Use the Node-hosted site.', 'Multiplayer server unavailable. Please try again.');
  if (!html.includes('await wakeMultiplayer();') || html.includes("fetch('/api/")) throw Error('Incomplete room split');
  const siteIdentity={
    '@context':'https://schema.org',
    '@type':'WebSite',
    name:'Thue–Morse Chess',
    alternateName:'Thue-Morse Chess',
    url:site+'/'
  };
  const iconLink='<link rel="icon" type="image/png" sizes="192x192" href="/favicon.png">';
  const homepage=html.replace(/<link\b[^>]*\brel=["']icon["'][^>]*>/gi,'')
    .replace('</head>',iconLink+'\n<script type="application/ld+json">'+JSON.stringify(siteIdentity)+'</script>\n</head>');
  copyFileSync(new URL('./favicon.png',import.meta.url),dest('favicon.png'));
  write('index.html',homepage);
  for(const page of ['rules','strategy','engine','notation','sequence'])
    write(page+'/index.html',pageLinks(read('pages/'+page+'.html')));
  write('robots.txt',read('robots.txt').replaceAll(old,site));
  write('sitemap.xml',pageLinks(read('sitemap.xml')));
  for(const file of readdirSync(root))if(/^google[a-zA-Z0-9]+\.html$/.test(file))copy(file);
  const pieces=join(root,'pieces');
  if(!existsSync(pieces))throw Error('Missing pieces. Run node download-pieces.mjs before building.');
  for(const item of readdirSync(pieces,{withFileTypes:true})){
    if(item.isDirectory() && /^[a-z0-9]+$/.test(item.name)){
      for(const svg of readdirSync(join(pieces,item.name)))if(/^[wb][KQBNRP]\.svg$/.test(svg))copy('pieces/'+item.name+'/'+svg);
    }else if(item.isFile() && ['manifest.json','COPYING.md'].includes(item.name))copy('pieces/'+item.name);
  }
  for(const colour of 'wb')for(const piece of 'KQBNRP')
    if(!existsSync(join(out,'pieces/cburnett',colour+piece+'.svg')))throw Error('Default chess artwork incomplete');
  for(const name of ['fairy-worker.js','fairy-engine.mjs','fairy-engine.wasm','profiles.mjs','turn-plan.mjs','transport.mjs','reference.mjs','source.tar.gz']){
    const file='public-engine/'+name;
    if(!statSync(join(root,file)).size)throw Error('Empty '+file);
    copy(file,'engine/'+name);
  }
  write('engine/levels.json',JSON.stringify({profiles,provisional:true}));
  console.log('Static site',site,'Multiplayer',backend);
}
if(process.argv[1]===fileURLToPath(import.meta.url))
  build(process.cwd(),process.env.SITE_ORIGIN||process.env.RENDER_EXTERNAL_URL,process.env.MULTIPLAYER_ORIGIN);

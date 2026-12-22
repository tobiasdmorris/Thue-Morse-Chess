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
  function rewriteOnce(source, pattern, replacement) {
    const matches = [...source.matchAll(pattern)];
    if (matches.length !== 1) throw Error('Expected one multiplayer client match for ' + pattern + ', found ' + matches.length);
    return source.replace(pattern, replacement);
  }
  const wake=`async function wakeMultiplayer() {
    // A simple GET can wake a sleeping host before the authenticated POST preflight.
    // If health is unavailable, let the actual room request determine readiness.
    try {
      await fetch('${backend}/health', {cache:'no-store', signal:AbortSignal.timeout(12000)});
    } catch (error) {
      console.debug('Multiplayer warm-up unavailable', error.name);
    }
  }
  async function connectRoom(path, token, data) {
    // The server recognises repeated create/join requests by their original token.
    const deadline = Date.now() + 90000;
    let delay = 1500;
    const label = $('connectionStatus').querySelector('.loading-dots');
    const original = label.textContent;
    try {
      for (let attempt = 1; ; attempt++) {
        try {
          return await api(path, token, data);
        } catch (error) {
          const transient = error.status
            ? [408, 500, 502, 503, 504].includes(error.status) && error.message !== 'Room capacity reached.'
            : ['TypeError', 'TimeoutError', 'AbortError'].includes(error.name) ||
              error.message.startsWith('Multiplayer server unavailable.');
          if (!transient) throw error;
          if (Date.now() + delay >= deadline) {
            const reason = error.status ? 'HTTP ' + error.status :
              error.name === 'TimeoutError' ? 'request timed out' :
              error.name === 'TypeError' ? 'network or browser access error' : 'unexpected server response';
            throw new Error('Could not ' + (path ? 'join' : 'create') + ' the room (' + reason + '). Please retry.');
          }
          label.textContent = 'Retrying multiplayer (' + attempt + ')';
          await new Promise(resolve => setTimeout(resolve, delay));
          delay = Math.min(6000, delay * 2);
        }
      }
    } finally {
      label.textContent = original;
    }
  }
  `;
  let html=pageLinks(home);
  html=rewriteOnce(html,/\bfetch\s*\(\s*(['"])\/api\/fairy-levels\1/g, "fetch('/engine/levels.json'");
  html=rewriteOnce(html,/\bfetch\s*\(\s*(['"])\/api\/rooms\1\s*\+\s*path\b/g, ()=>"fetch('"+backend+"/api/rooms'+path");
  html=rewriteOnce(html,/async\s+function\s+enterRoom\s*\(/g, match=>wake+match);
  html=rewriteOnce(html,/const\s+token\s*=\s*joinId\s*\?/g, match=>'await wakeMultiplayer();\n    '+match);
  html=rewriteOnce(html,/const data = joinId \? await api\([^;]+;/g, line =>
    line.replaceAll('await api(', 'await connectRoom('));
  html=html.replace('Multiplayer server unavailable. Use the Node-hosted site.', 'Multiplayer server unavailable. Please try again.');
  if (/\bfetch\s*\(\s*['"]\/api\//.test(html)) throw Error('Incomplete room split');
  const siteIdentity={
    '@context':'https://schema.org',
    '@type':'WebSite',
    name:'Play Thue-Morse Chess',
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
  if (existsSync(join(root, 'indexnow.txt'))) copy('indexnow.txt');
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
  for(const name of ['fairy-worker.js','fairy-mt.mjs','fairy-mt.wasm','openings.json','fairy-engine.mjs','fairy-engine.wasm','profiles.mjs','turn-plan.mjs','transport.mjs','reference.mjs','source.tar.gz']){
    const file='public-engine/'+name;
    if(!statSync(join(root,file)).size)throw Error('Empty '+file);
    copy(file,'engine/'+name);
  }
  write('engine/levels.json',JSON.stringify({profiles,provisional:true}));
  console.log('Static site',site,'Multiplayer',backend);
}
if(process.argv[1]===fileURLToPath(import.meta.url))
  build(process.cwd(),process.env.SITE_ORIGIN||process.env.RENDER_EXTERNAL_URL,process.env.MULTIPLAYER_ORIGIN);

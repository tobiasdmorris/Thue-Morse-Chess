import {originOf,route} from './deploy/routing.mjs';
import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { randomBytes, createHash } from 'node:crypto';
import { profiles } from './public-engine/profiles.mjs';
import { createContext, runInContext } from 'node:vm';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const directory = dirname(fileURLToPath(import.meta.url));
const html = readFileSync(join(directory, 'index.html'), 'utf8');
const rules = createContext({});
runInContext(html.split('// RULES BEGIN')[1].split('// RULES END')[0] + '\nthis.engine={start,legal,apply,status};', rules);
const { start, legal, apply, status } = rules.engine;
const rooms = new Map();
const lifetime = 24 * 60 * 60 * 1000;
const secret = () => randomBytes(16).toString('hex');
const error = (code, message) => Object.assign(new Error(message), {code});
function send(res, code, data) {
  res.writeHead(code, {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
  res.end(JSON.stringify(data));
}
async function body(req,limit=2048) {
  if (!req.headers['content-type']?.startsWith('application/json')) throw error(415, 'JSON required.');
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > limit) throw error(413, 'Request too large.');
  }
  try { return JSON.parse(raw); } catch { throw error(400, 'Invalid JSON.'); }
}
function identity(req) {
  const token = req.headers.authorization?.match(/^Bearer ([a-f0-9]{32})$/)?.[1];
  if (!token) throw error(401, 'Missing player credential.');
  return token;
}
function cleanRooms() {
  for (const [id, room] of rooms) if (Date.now() - room.updated > lifetime) rooms.delete(id);
}
function snapshot(room, player) {
  const now = Date.now();
  player.seen = now;
  room.updated = now;
  const opponent = room.players.find(p => p !== player);
  return {id:room.id, game:room.game, undoVersion:room.undoVersion, rematch:room.rematch, color:player.color, joined:!!opponent, opponentOnline:!!opponent && now-opponent.seen<15000, moves:room.moves, result:room.result, drawOffer:room.drawOffer};
}
const publicFiles = new Map([
  ['/rules',['pages/rules.html','text/html; charset=utf-8']],
  ['/strategy',['pages/strategy.html','text/html; charset=utf-8']],
  ['/engine',['pages/engine.html','text/html; charset=utf-8']],
  ['/notation',['pages/notation.html','text/html; charset=utf-8']],
  ['/sequence',['pages/sequence.html','text/html; charset=utf-8']],
  ['/sitemap.xml',['sitemap.xml','application/xml; charset=utf-8']],
  ['/robots.txt',['robots.txt','text/plain; charset=utf-8']]
]);
export function createApp({frontend='', redirect=false}={}) {
  if(frontend) frontend=originOf(frontend);
  if(redirect && !frontend) throw Error('Set FRONTEND_ORIGIN before enabling redirects');
  return createServer(async (req,res) => {
    try {
      const path = new URL(req.url,'http://localhost').pathname;
      if(route(req,res,path,frontend,redirect)) return;
      if (path==='/' || path.startsWith('/engine/')) {
        res.setHeader('Cross-Origin-Opener-Policy','same-origin');
        res.setHeader('Cross-Origin-Embedder-Policy','require-corp');
      }
      if (req.method==='GET' || req.method==='HEAD') {
        const canonicalPath = ({'/index.html':'/', '/rules/':'/rules', '/strategy/':'/strategy', '/engine/':'/engine', '/notation/':'/notation', '/sequence/':'/sequence'})[path];
        if (typeof canonicalPath==='string') {
          const query = new URL(req.url,'http://localhost').search;
          res.writeHead(308,{'Location':canonicalPath+query});res.end();return;
        }

        const entry = publicFiles.get(path) ?? (/^\/google[a-zA-Z0-9]+\.html$/.test(path) ? [path.slice(1),'text/html; charset=utf-8'] : null);
        if (path==='/' || entry) {
          let content=html;
          if(entry){
            try {content=readFileSync(join(directory,entry[0]));}
            catch(e){if(e.code==='ENOENT'){send(res,404,{error:'Not found.'});return;}throw e;}
          }
          res.writeHead(200,{'Content-Type':entry?.[1]??'text/html; charset=utf-8','X-Content-Type-Options':'nosniff'});
          res.end(req.method==='HEAD'?undefined:content);return;
        }
      }
      if (req.method==='GET' && /^\/pieces\/(?:manifest\.json|COPYING\.md|(?:cburnett|merida|staunty|maestro|chessnut|cardinal|gioco|tatiana|spatial|fantasy|celtic|rhosgfx)\/[wb][KQBNRP]\.svg)$/.test(path)) {
        try {
          const content=readFileSync(join(directory,path.slice(1)));
          const type=path.endsWith('.svg')?'image/svg+xml':path.endsWith('.json')?'application/json':'text/plain; charset=utf-8';
          res.writeHead(200,{'Content-Type':type,'X-Content-Type-Options':'nosniff','Cache-Control':path.endsWith('.svg')?'public, max-age=86400':'no-cache'});res.end(content);
        } catch {send(res,404,{error:'Artwork not installed.'});}return;
      }
      if (req.method==='GET' && path==='/health') {send(res,200,{ok:true});return;}
      if (req.method==='GET' && path==='/api/fairy-levels') {
        if(!existsSync(join(directory,'public-engine','fairy-engine.wasm'))){send(res,503,{error:'Build the WebAssembly engine first.'});return;}
        send(res,200,{profiles,provisional:true});return;
      }
      if (req.method==='GET' && /^\/engine\/(?:fairy-worker\.js|fairy-mt\.mjs|fairy-mt\.wasm|openings\.json|fairy-engine\.mjs|fairy-engine\.wasm|reference\.mjs|profiles\.mjs|turn-plan\.mjs|transport\.mjs|source\.tar\.gz)$/.test(path)) {
        try {
          const content=readFileSync(join(directory,'public-engine',path.split('/').at(-1)));
          const type=path.endsWith('.json')?'application/json':path.endsWith('.wasm')?'application/wasm':path.endsWith('.gz')?'application/gzip':'text/javascript; charset=utf-8';
          res.writeHead(200,{'Content-Type':type,'X-Content-Type-Options':'nosniff','Cache-Control':'no-cache'});res.end(content);
        } catch {send(res,404,{error:'Engine asset unavailable.'});}return;
      }
      if (path==='/api/rooms' && req.method==='POST') {
        const token=identity(req), data=await body(req);
        if (!data || ![1,-1,'random'].includes(data.color)) throw error(400,'Invalid colour.');
        cleanRooms();
        // Retry after a lost response returns the original room.
        const existing=[...rooms.values()].find(r=>r.players[0].token===token);
        if(existing){send(res,200,snapshot(existing,existing.players[0]));return;}
        if(rooms.size>=1000)throw error(503,'Room capacity reached.');
        const player={token,color:data.color==='random'?(randomBytes(1)[0]%2?1:-1):data.color,seen:Date.now()};
        const room={id:secret(),players:[player],game:1,undoVersion:0,rematch:null,moves:[],position:start(),result:null,drawOffer:null,updated:Date.now()};
        rooms.set(room.id,room);send(res,201,snapshot(room,player));return;
      }
      const match=path.match(/^\/api\/rooms\/([a-f0-9]{32})(?:\/(join|rematch|dismiss-rematch|undo|move|resign|offer-draw|accept-draw|decline-draw))?$/);
      if(!match)throw error(404,'Not found.');
      cleanRooms();
      const room=rooms.get(match[1]);if(!room)throw error(404,'Room expired or does not exist.');
      const token=identity(req), action=match[2];
      if(action==='join' && req.method==='POST') {
        let player=room.players.find(p=>p.token===token);
        if(!player){if(room.players.length===2)throw error(409,'This room already has two players.');player={token,color:-room.players[0].color,seen:Date.now()};room.players.push(player);}
        send(res,200,snapshot(room,player));return;
      }
      const player=room.players.find(p=>p.token===token);if(!player)throw error(403,'Not a player in this room.');
      if(!action && req.method==='GET'){send(res,200,snapshot(room,player));return;}
      if(req.method!=='POST'||!['rematch','dismiss-rematch','undo','move','resign','offer-draw','accept-draw','decline-draw'].includes(action))throw error(405,'Method not allowed.');
      const data=await body(req);
      if(room.players.length!==2)throw error(409,'Waiting for the second player.');
      // Clients predating rematches may only submit actions for the first game.
      if ((data?.game ?? 1) !== room.game) throw error(409,'This game has already ended.');
      const over = !!room.result || status(room.position).done;
      if (action === 'rematch' || action === 'dismiss-rematch') {
        if (!over) throw error(409,'The game is still in progress.');
        if (action === 'dismiss-rematch') {
          if (!room.rematch || data?.offerId !== room.rematch.id)
            throw error(409,'That rematch request has expired.');
          room.rematch = null;
        } else if (!room.rematch) {
          if (data?.offerId) throw error(409,'That rematch request has expired.');
          room.rematch = {by:player.color,id:secret()};
        } else if (room.rematch.by !== player.color) {
          // Simultaneous requests also express mutual consent.
          if (data?.offerId && data.offerId !== room.rematch.id)
            throw error(409,'That rematch request has expired.');
          room.game++;
          for (const p of room.players) p.color = -p.color;
          Object.assign(room,{moves:[],position:start(),result:null,drawOffer:null,rematch:null,undoVersion:0,turnStart:null});
        }
        send(res,200,snapshot(room,player));
        return;
      }
      if (over) throw error(409,'Game finished.');
      if(action==='resign') {room.result={winner:-player.color,reason:'resignation'};room.drawOffer=null;send(res,200,snapshot(room,player));return;}
      if(action==='offer-draw') {
        if(room.drawOffer)throw error(409,'A draw offer is already pending.');
        room.drawOffer={by:player.color,id:secret()};
        send(res,200,snapshot(room,player));return;
      }
      if(action==='accept-draw'||action==='decline-draw') {
        if(!room.drawOffer||room.drawOffer.id!==data?.offerId)throw error(409,'Draw offer is no longer available.');
        if(room.drawOffer.by===player.color)throw error(403,'Only the other player may respond.');
        if(action==='accept-draw')room.result={winner:0,reason:'agreement'};
        room.drawOffer=null;send(res,200,snapshot(room,player));return;
      }
      if(!data || data.ply!==room.position.n)throw error(409,'Position changed. Refresh and retry.');
      if(room.position.t!==player.color)throw error(403,'It is not your turn.');
      if ((data.undoVersion ?? 0) !== room.undoVersion) throw error(409,'Position changed. Refresh and retry.');
      if (action === 'undo') {
        if (!room.turnStart || room.turnStart.t !== player.color || room.turnStart.n + 1 !== room.position.n)
          throw error(409,'Only the first move of your current double turn can be undone.');
        room.position = room.turnStart;
        room.turnStart = null;
        room.moves.pop();
        room.undoVersion++;
        room.drawOffer = null;
        send(res,200,snapshot(room,player));
        return;
      }
      if(!Array.isArray(data.move)||data.move.length!==4)throw error(400,'Invalid move.');
      const move=legal(room.position).find(m=>m.every((v,i)=>v===data.move[i]));
      if(!move)throw error(400,'Illegal move.');
      const before = room.position;
      room.position = apply(before,move);
      room.turnStart = before.t === room.position.t ? before : null;
      room.moves.push(move);
      if(room.drawOffer?.by===-player.color||status(room.position).done)room.drawOffer=null;
      send(res,200,snapshot(room,player));
    }catch(e){if(!res.headersSent)send(res,e.code && Number.isInteger(e.code)?e.code:500,{error:e.code && Number.isInteger(e.code)?e.message:'Server error.'});else res.end();}
  });
}
if(process.argv[1] && fileURLToPath(import.meta.url)===process.argv[1]) {
  const port=Number(process.env.PORT||3100);
  const frontend=process.env.FRONTEND_ORIGIN || '';
  const redirect=process.env.REDIRECT_PUBLIC==='true';
  if (redirect && frontend && process.env.RENDER_EXTERNAL_URL && originOf(frontend)===originOf(process.env.RENDER_EXTERNAL_URL))
    throw Error('FRONTEND_ORIGIN must point to the static site');
  createApp({frontend,redirect}).listen(port,'0.0.0.0',()=>console.log(`Thue–Morse Chess listening on ${port}`));
}

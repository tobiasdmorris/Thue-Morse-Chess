import {start,turn,idx,legal,apply,status,repetitionKey,seeded,uci} from './reference.mjs';
export function position(pieces,n=0,c=0,ep=[],half=0){const s=start();s.b.fill('.');for(const [square,piece] of Object.entries(pieces))s.b[idx(square)]=piece;Object.assign(s,{n,t:turn(n),c,ep:ep.map(idx),half});s.repetitions=n>0&&turn(n-1)===s.t?[]:[repetitionKey(s)];return s;}
export function fixtures(randomGames=8){
 const a=[];const add=(name,state)=>a.push({name,state});
 add('initial',start());
 for(const n of [0,1,2,3,5,6,7,8,9,10,11,12,13,14,15])add('turn phase '+n,position({a1:'K',h8:'k',e4:'P',e5:'p',d2:'Q',d7:'q'},n));
 add('king capture while checked',position({e1:'K',a8:'k',e8:'r',a7:'Q'}));
 add('temporary king exposure',position({a1:'K',e8:'k',e7:'r',e1:'R'},1));
 add('safe castling',position({e1:'K',h1:'R',a8:'k'},0,1));
 for(const file of ['e','f','g'])add('castling attack '+file,position({e1:'K',h1:'R',a8:'k',[file+'8']:'r'},0,1));
 for(const n of [0,3,5,6])for(const file of ['e','f','g'])
   add('castle vs knight '+file+'5 phase '+n,position({e1:'K',h1:'R',a8:'k',[file+'5']:'n'},n,1));
 add('long castle transit',position({e1:'K',a1:'R',h8:'k',d5:'n'},0,2));
 add('black castle transit',position({e8:'k',h8:'r',a1:'K',f4:'N'},4,4));
 add('white promotion',position({e1:'K',e8:'k',a7:'P'}));
 add('black promotion',position({e1:'K',e8:'k',a2:'p'},1));
 add('two active EP targets',position({a1:'K',h8:'k',e5:'P',d5:'p',f5:'p'},3,0,['d6','f6']));
 add('EP on first of double turn',position({a1:'K',h8:'k',e5:'P',d5:'p',f5:'p'},5,0,['d6','f6']));
 add('EP on final move',position({a1:'K',h8:'k',e5:'P',d5:'p',f5:'p'},6,0,['d6','f6']));
 add('pending EP from current player',position({a1:'K',h8:'k',d4:'P',e4:'p'},5,0,['d3']));
 add('50-move boundary',position({a1:'K',h8:'k',g1:'N'},0,0,[],99));
 add('50-move draw',position({a1:'K',h8:'k',g1:'N'},0,0,[],100));
 const repeated=position({a1:'K',h8:'k',g1:'N'});repeated.repetitions=Array(3).fill(repetitionKey(repeated));add('threefold repetition',repeated);
 add('king captured',position({a1:'K',d4:'Q'},1));
 add('checkmate or king capture rules',position({a1:'K',c3:'k',b2:'q'},0));
 for(let g=0;g<randomGames;g++){let s=start();const rng=seeded(g+200);for(let i=0;i<80;i++){const moves=legal(s);if(i%4===0||s.ep.length||status(s,moves).done)add(`random ${g}:${i}`,s);if(status(s,moves).done)break;s=apply(s,moves[Math.floor(rng()*moves.length)],false);}}
 return a;
}

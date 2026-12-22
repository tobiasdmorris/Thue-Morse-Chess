import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { start, turn, idx, legal, apply, status, uci, repetitionKey } from '../public-engine/reference.mjs';

const files = 'abcdefgh';
const squarePattern = /^[a-h][1-8]$/;
const colors = { blue: '#4285d4', yellow: '#e8bc19', red: '#b53a3a' };
const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const fail = message => { throw new Error(message); };
const square = value => squarePattern.test(value) ? value : fail(`Invalid square: ${value}`);
const point = q => [48 + 48 * files.indexOf(square(q)[0]), 36 + 48 * (8 - Number(q[1]))];

function parsePosition(value) {
  if (typeof value !== 'string' || !value.trim()) fail('Specify position as "a1:K d4:R g8:k" or a FEN piece-placement field.');
  const entries = [];
  if (value.includes('/')) {
    const ranks = value.split('/');
    if (ranks.length !== 8) fail('FEN placement must have eight ranks.');
    for (const [r, rank] of ranks.entries()) {
      let f = 0;
      for (const char of rank) {
        if (/^[1-8]$/.test(char)) f += Number(char);
        else if (/^[KQBNRPkqbnrp]$/.test(char) && f < 8) entries.push([files[f++] + (8-r), char]);
        else fail(`Invalid FEN rank: ${rank}`);
      }
      if (f !== 8) fail(`FEN rank must contain eight squares: ${rank}`);
    }
  } else {
    for (const token of value.trim().split(/\s+/)) {
      if (!/^[a-h][1-8]:[KQBNRPkqbnrp]$/.test(token)) fail(`Invalid piece: ${token}`);
      entries.push(token.split(':'));
    }
  }
  const pieces = Object.fromEntries(entries);
  if (Object.keys(pieces).length !== entries.length) fail('Two pieces occupy the same square.');
  if (!entries.length) fail('Add at least one piece.');
  if (!entries.some(([,p]) => p === 'K' || p === 'k')) return pieces;
  for (const king of ['K', 'k']) if (entries.filter(([,p]) => p === king).length !== 1) fail('Specify exactly one king of each colour.');
  return pieces;
}

function sequence(value = '') {
  if (typeof value !== 'string') fail('Move lines must be space-separated UCI strings.');
  const moves = value.trim().split(/\s+/).filter(Boolean);
  for (const move of moves) if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(move)) fail(`Invalid UCI move: ${move}`);
  return moves;
}

function replay(initial, moves) {
  let state = initial;
  const arrows = [];
  for (const move of moves) {
    if (status(state).done) fail(`Game already finished before ${move}.`);
    const found = legal(state).find(m => uci(m) === move);
    if (!found) fail(`Illegal Thue–Morse move ${move} at ply index ${state.n}.`);
    arrows.push([move.slice(0,2), move.slice(2,4), turn(state.n+1) === state.t ? 1 : 2]);
    state = apply(state, found, false);
  }
  return { state, arrows, outcome: status(state) };
}

function renderArrow([from, to, step]) {
  const [x,y] = point(from), [tx,ty] = point(to);
  const dx = tx-x, dy = ty-y, length = Math.hypot(dx,dy);
  if (!length || ![1,2].includes(step)) fail('Arrow requires different squares and step 1 (blue) or 2 (yellow).');
  const ux = dx/length, uy = dy/length;
  const sx = x+ux*12, sy = y+uy*12, ex = tx-ux*18, ey = ty-uy*18;
  const color = step === 1 ? colors.blue : colors.yellow;
  const path = `M${sx.toFixed(2)} ${sy.toFixed(2)} L${ex.toFixed(2)} ${ey.toFixed(2)}`;
  const head = `M${(tx-ux*5).toFixed(2)} ${(ty-uy*5).toFixed(2)} L${(ex-uy*8).toFixed(2)} ${(ey+ux*8).toFixed(2)} L${(ex+uy*8).toFixed(2)} ${(ey-ux*8).toFixed(2)} Z`;
  return `<g><path d="${path}" stroke="white" stroke-width="9" opacity=".8" fill="none" stroke-linecap="round"/><path d="${path}" stroke="${color}" stroke-width="6" fill="none" stroke-linecap="round"/><path d="${head}" fill="${color}" stroke="white" stroke-width="1.2"/></g>`;
}

export function render(config, includeDetails = false) {
  const { title, caption, ply = 5, castling = '', ep = [], line = '', alternatives = [], marks = [] } = config;
  if (typeof title !== 'string' || !title.trim() || typeof caption !== 'string' || !caption.trim()) fail('Title and caption are required.');
  if (!Number.isSafeInteger(ply) || ply < 0) fail('ply must be a non-negative integer.');
  if (typeof castling !== 'string' || !/^(?:-|K?Q?k?q?)$/.test(castling)) fail('castling must be a string such as KQkq, K, or - .');
  if (!Array.isArray(ep) || ep.some(q => !/^[a-h][36]$/.test(q)) || new Set(ep).size !== ep.length) fail('ep must contain distinct en passant target squares on ranks 3 or 6.');
  if (!Array.isArray(alternatives) || !Array.isArray(marks)) fail('alternatives and marks must be arrays.');
  const pieces = parsePosition(config.position);
  const c = [...castling].reduce((mask, letter) => mask | ({K:1,Q:2,k:4,q:8}[letter] || 0), 0);
  const initial = start();
  initial.b.fill('.');
  for (const [q,p] of Object.entries(pieces)) initial.b[idx(q)] = p;
  for (const q of ep) {
    const white = q[1] === '6';
    if (initial.b[idx(q)] !== '.' || initial.b[idx(q)+16*(white?1:-1)] !== (white?'p':'P')) fail(`Invalid en passant target ${q}: no eligible pawn or target occupied.`);
  }
  for (const [bit, kingSquare, rookSquare, king, rook] of [[1,'e1','h1','K','R'],[2,'e1','a1','K','R'],[4,'e8','h8','k','r'],[8,'e8','a8','k','r']]) {
    if ((c&bit) && (pieces[kingSquare]!==king || pieces[rookSquare]!==rook)) fail(`Castling right requires ${king} on ${kingSquare} and ${rook} on ${rookSquare}.`);
  }
  Object.assign(initial, { n:ply, t:turn(ply), c, ep:ep.map(idx), half:0, turnReset:false });
  const isStatic = !Object.values(pieces).includes('K');
  const moves = sequence(line);
  if (isStatic && (moves.length || alternatives.length || ep.length || c))
    fail('A diagram without kings cannot have move lines, castling rights or en passant targets.');
  if (!isStatic) initial.repetitions = [repetitionKey(initial)];
  const main = isStatic
    ? { state: initial, arrows: [], outcome: {done:false, text:'Static diagram'} }
    : replay(initial, moves);
  const variants = alternatives.map(sequence).map(m => ({ moves:m, ...replay(initial,m) }));
  // Existing site tests treat alternatives as White king-capture wins.
  if (variants.some(v => !v.outcome.done || v.outcome.winner!==1)) fail('Alternative lines must end in a White win for compatibility with the existing tests.');
  const arrows = config.arrows ?? [...main.arrows, ...variants.flatMap(v => v.arrows)];
  if (!Array.isArray(arrows) || arrows.some(a => !Array.isArray(a) || a.length!==3)) fail('arrows must be [from,to,step] triples.');
  if (main.outcome.done && ![-1,0,1].includes(main.outcome.winner)) fail('Unexpected terminal winner value.');
  const id = config.id ?? `diagram-${createHash('sha256').update(JSON.stringify(config)).digest('hex').slice(0,12)}`;
  if (typeof id !== 'string' || !/^[A-Za-z][A-Za-z0-9_-]*$/.test(id)) fail('Invalid diagram ID.');
  const content = [`<title id="${id}-title">${escape(title)}</title><desc id="${id}-desc">${escape(caption)}</desc>`];
  for (let r=0;r<8;r++) for (let f=0;f<8;f++) content.push(`<rect x="${24+48*f}" y="${12+48*r}" width="48" height="48" fill="${(r+f)%2?'#b58863':'#f0d9b5'}"/>`);
  for (const [q,name] of marks) {
    const [x,y] = point(q), color = colors[name];
    if (!color) fail(`Unknown mark colour ${name}. Use blue, yellow or red.`);
    content.push(`<rect x="${x-22}" y="${y-22}" width="44" height="44" rx="6" fill="${color}" fill-opacity=".28" stroke="${color}" stroke-width="2.2"/>`);
  }
  for (const [q,p] of Object.entries(pieces)) {
    const [x,y] = point(q);
    content.push(`<image x="${x-24}" y="${y-24}" width="48" height="48" href="/pieces/cburnett/${p===p.toUpperCase()?'w':'b'}${p.toUpperCase()}.svg"/>`);
  }
  content.push(...arrows.map(renderArrow));
  for (let j=0;j<8;j++) content.push(`<text x="14" y="${42+48*j}" text-anchor="middle">${8-j}</text><text x="${48+48*j}" y="413" text-anchor="middle">${files[j]}</text>`);
  const attrs = (isStatic ? 'data-diagram="static" ' : '') + `data-ply="${ply}" data-position="${Object.entries(pieces).map(([q,p])=>`${q}:${p}`).join(' ')}" data-castling="${c}" data-ep="${ep.join(' ')}" data-line="${moves.join(' ')}"${main.outcome.done?` data-result="${main.outcome.winner}"`:''}${variants.length?` data-alternatives="${variants.map(v=>v.moves.join(' ')).join(';')}"`:''}`;
  const html = `<figure class="chess-figure"><svg class="chess-diagram" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 420" role="img" aria-labelledby="${id}-title ${id}-desc" ${attrs}>${content.join('')}</svg><figcaption><strong>${escape(title)}</strong><span>${escape(caption)}</span></figcaption></figure>`;
  if (!includeDetails) return html;
  const finalPieces = {};
  for (let r=0;r<8;r++) for (let f=0;f<8;f++) {
    const p = main.state.b[16*r+f];
    if (p !== '.') finalPieces[files[f]+(8-r)] = p;
  }
  return { html, pieces, finalPieces, ply: main.state.n, status: main.outcome.text,
    done: main.outcome.done, legal: isStatic || main.outcome.done ? [] : legal(main.state).map(uci),
    automaticArrows: [...main.arrows, ...variants.flatMap(v => v.arrows)] };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) try {
  if (process.argv.length !== 3) fail('Usage: node tools/chess-diagram.mjs diagram.json');
  const config = JSON.parse(readFileSync(process.argv[2], 'utf8').replace(/^\uFEFF/, ''));
  process.stdout.write(render(config)+'\n');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}

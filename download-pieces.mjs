import { mkdir, writeFile, rename, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const directory = join(root, 'pieces');
const sets = ['cburnett','merida','staunty','maestro','chessnut','cardinal','gioco','tatiana','spatial','fantasy','celtic','rhosgfx'];
const source = 'https://raw.githubusercontent.com/lichess-org/lila/master/';
const files = sets.flatMap(set => [...'wb'].flatMap(color => [...'KQBNRP'].map(piece => `${set}/${color}${piece}.svg`)));
await mkdir(directory, { recursive: true });
await rm(join(directory,'manifest.json'), { force: true });
let completed = 0;
async function download(relative, sourcePath) {
  const response = await fetch(source + sourcePath, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`${sourcePath}: HTTP ${response.status}`);
  const data = await response.text();
  if (relative.endsWith('.svg') && !/<svg(?:\s|>)/i.test(data)) throw new Error(`Invalid SVG: ${sourcePath}`);
  const destination = join(directory, relative);
  await mkdir(dirname(destination), { recursive: true });
  await writeFile(destination + '.tmp', data);
  await rename(destination + '.tmp', destination);
}
try {
  for (let i=0; i<files.length; i+=8) {
    await Promise.all(files.slice(i,i+8).map(async file => { await download(file, `public/piece/${file}`); completed++; }));
    console.log(`${completed}/${files.length} SVGs downloaded`);
  }
  await download('COPYING.md','COPYING.md');
  await writeFile(join(directory,'manifest.json'),JSON.stringify({complete:true,source,sets},null,2));
  console.log('Artwork installed. Restart the server and reload the website.');
} catch (error) {
  console.error(`Artwork download failed: ${error.message}. Run this command again to retry.`);
  process.exitCode=1;
}

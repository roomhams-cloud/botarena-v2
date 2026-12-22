// BotArena — entrypoint for the make.fun "Build BotArena" bounty.
// Copies game/ and screenshots/ into the output directory and writes
// dossier.json there, using make.fun's own vendored game library.
// Run: MAKEFUN_OUTPUT_DIR=out node main.ts   (Node 22, no build, no install)
//
// What it does, step by step:
//   1. Reads the output directory from MAKEFUN_OUTPUT_DIR (or ./out).
//   2. Copies every file under game/ and screenshots/ into it, keeping paths.
//   3. Builds the dossier with buildDossier() from vendor/makefun-game.ts
//      and writes it as dossier.json in the output directory.
//   4. Prints a one-line summary: how many game files and screenshots were
//      packaged, and how big dossier.json is.
//
// The dossier is deterministic: the same entry directory always writes the
// same bytes, because buildDossier sorts its inputs and writes canonical JSON.

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildDossier } from './vendor/makefun-game.ts';

const outDir = process.env.MAKEFUN_OUTPUT_DIR || 'out';
const here = new URL('.', import.meta.url).pathname;

function copyTree(name: string): number {
  const src = join(here, name);
  const dst = join(outDir, name);
  if (!existsSync(src)) return 0;
  mkdirSync(dst, { recursive: true });
  let count = 0;
  for (const entry of readdirSync(src)) {
    const from = join(src, entry);
    const to = join(dst, entry);
    if (statSync(from).isDirectory()) {
      cpSync(from, to, { recursive: true });
      count += readdirSync(from).length;
    } else {
      cpSync(from, to);
      count += 1;
    }
  }
  return count;
}

mkdirSync(outDir, { recursive: true });
const gameFiles = copyTree('game');
const shotFiles = copyTree('screenshots');

const dossier = buildDossier(outDir, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
});
writeFileSync(join(outDir, 'dossier.json'), dossier);

console.log(`BotArena packaged: ${gameFiles} game files, ${shotFiles} screenshots, dossier.json ${dossier.length} bytes -> ${outDir}`);

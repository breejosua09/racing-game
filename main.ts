// main.ts — hands Velocity Drift in to the make.fun grader.
//
// Copies game/ and screenshots/ from this repository into the output
// directory and writes /output/dossier.json with buildDossier from the
// kit's vendor/makefun-game.ts.
//
// Grader rules this program respects:
// - It never removes the output directory itself (the grader mounts it
//   and a removal fails with EACCES); it empties the directory's
//   contents one entry at a time.
// - Copies keep the repository's read-only modes, so every copied file
//   and directory is made writable again, or the next run cannot
//   overwrite them.
// - It writes nothing outside the output directory and reads nothing
//   but this repository.

import { buildDossier } from './vendor/makefun-game.ts';
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)));
const outDir = resolve(process.env.MAKEFUN_OUTPUT_DIR || '/output');

// Empty a directory's contents without removing the directory itself.
function emptyContents(dir: string): void {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir)) {
    rmSync(join(dir, entry), { recursive: true, force: true });
  }
}

// Make every file and directory under a tree writable again, so a
// later run can replace them even when the source tree was read-only.
function makeWritableTree(dir: string): void {
  const st = statSync(dir);
  if (st.isDirectory()) {
    chmodSync(dir, 0o755);
    for (const entry of readdirSync(dir)) {
      makeWritableTree(join(dir, entry));
    }
  } else {
    chmodSync(dir, 0o644);
  }
}

function main(): void {
  const gameSrc = join(repoRoot, 'game');
  const shotsSrc = join(repoRoot, 'screenshots');
  if (!existsSync(gameSrc)) {
    throw new Error('game/ is missing from the repository');
  }
  if (!existsSync(shotsSrc)) {
    throw new Error('screenshots/ is missing from the repository');
  }

  mkdirSync(outDir, { recursive: true });
  emptyContents(outDir);

  cpSync(gameSrc, join(outDir, 'game'), { recursive: true });
  cpSync(shotsSrc, join(outDir, 'screenshots'), { recursive: true });
  makeWritableTree(join(outDir, 'game'));
  makeWritableTree(join(outDir, 'screenshots'));

  const dossier = buildDossier(outDir, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
    game_path_max_bytes: 1000,
  });
  writeFileSync(join(outDir, 'dossier.json'), dossier);
  chmodSync(join(outDir, 'dossier.json'), 0o644);

  const gameFiles = readdirSync(join(outDir, 'game'), { recursive: true });
  const shotFiles = readdirSync(join(outDir, 'screenshots'));
  console.log(`Velocity Drift handed in to ${outDir}`);
  console.log(`game entries: ${gameFiles.length}, screenshots: ${shotFiles.join(', ')}`);
  console.log(`dossier.json: ${dossier.length} bytes`);
}

main();

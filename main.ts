// AURORA FREIGHT: 14 Fjords, 42 Sky-Gates, 6 Blizzards, 4 Ice Runways
// (Node 22, standard library only.)
//
// The game is this directory's game/ folder: plain static files a desktop
// browser loads offline (game/index.html plus its hand-written Canvas 2D
// pseudo-3D engine in game/src/main.js — no library, no network request).
// Fly 3 missions over 14 named fjord outposts under the aurora borealis,
// thread 42 numbered sky-gates, brave 6 blizzard cells, and land on 4 lit
// ice runways, from a big chase view or a six-gauge cockpit (key C).
//
// This program hands the entry in: it copies game/ and screenshots/ from
// beside this file to /output (or MAKEFUN_OUTPUT_DIR outside the grader's
// container) and writes /output/dossier.json, the summary the judge reads,
// using the vendored make.fun library in ./vendor/makefun-game.ts. That
// vendor file is supplied by the make.fun kit when the entry is claimed;
// it is intentionally not part of this hand-written source tree, so this
// file only runs once the kit is in place. Screenshots are deterministic
// ?shot= renders of the game itself (see shots.json): aurora cover gate,
// polar-dawn runway approach, blizzard cell, cockpit.
//
// Serve it locally with `node serve.ts`, then open http://localhost:8080.
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Copy the playable game and its four store screenshots into the output.
mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The scorer's caps: at most 4 screenshots of 256 KiB each, a bounded game/
// tree, and a text budget for the dossier the judge reads.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  console.log('main.ts: game/, screenshots/ and dossier.json written to ' + out);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  // buildDossier refuses an entry the scorer would refuse; say why, exit 1.
  console.error('main.ts: no dossier.json written: ' + err.message);
  process.exitCode = 1;
}

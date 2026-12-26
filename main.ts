// VERDIGRIS BASIN — The Acoustic Cartographer
// Deterministic program/v1 entrypoint (Node 22+, stdlib only).
// Copies game/ and screenshots/ into MAKEFUN_OUTPUT_DIR (or /output) with
// sorted traversal and explicit world-readable permissions (0755 dirs, 0644 files),
// then writes dossier.json using the unmodified vendored makefun-game.ts library.

import {
  chmodSync,
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DossierError,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const REPO_ROOT = fileURLToPath(new URL('.', import.meta.url));
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const SCORER_CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function ensureDir(dirPath: string): void {
  mkdirSync(dirPath, { recursive: true, mode: 0o755 });
  try {
    chmodSync(dirPath, 0o755);
  } catch {
    // Windows filesystems ignore POSIX mode bits; grader runs on Linux.
  }
}

function copyTreeDeterministic(srcDir: string, dstDir: string): void {
  ensureDir(dstDir);
  if (!existsSync(srcDir)) return;
  const entries = readdirSync(srcDir, { withFileTypes: true }).sort((a, b) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
  );
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const srcPath = join(srcDir, entry.name);
    const dstPath = join(dstDir, entry.name);
    const stat = lstatSync(srcPath);
    if (stat.isDirectory()) {
      copyTreeDeterministic(srcPath, dstPath);
    } else if (stat.isFile()) {
      copyFileSync(srcPath, dstPath);
      try {
        chmodSync(dstPath, 0o644);
      } catch {
        // Ignore on Windows.
      }
    }
  }
}

function main(): void {
  try {
    process.umask(0o022);
  } catch {
    // Ignore if unavailable.
  }

  ensureDir(OUTPUT_DIR);
  copyTreeDeterministic(join(REPO_ROOT, 'game'), join(OUTPUT_DIR, 'game'));
  copyTreeDeterministic(
    join(REPO_ROOT, 'screenshots'),
    join(OUTPUT_DIR, 'screenshots'),
  );

  try {
    const dossierBytes = buildDossier(OUTPUT_DIR, SCORER_CAPS);
    const dossierPath = join(OUTPUT_DIR, 'dossier.json');
    writeFileSync(dossierPath, dossierBytes, { mode: 0o644 });
    try {
      chmodSync(dossierPath, 0o644);
    } catch {
      // Ignore on Windows.
    }
  } catch (err) {
    if (err instanceof DossierError) {
      console.error(`main.ts: buildDossier refused (${err.limit ?? 'input'}): ${err.message}`);
      process.exitCode = 1;
      return;
    }
    throw err;
  }
}

main();

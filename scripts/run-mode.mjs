#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

function findConfig(start) {
  let dir = resolve(start);
  for (;;) {
    const c = join(dir, 'cosmicmind.config.json');
    if (existsSync(c)) return c;
    const parent = dirname(dir);
    if (parent === dir) throw new Error(`cosmicmind.config.json not found (walked up from ${start})`);
    dir = parent;
  }
}

const task = process.argv[2]; // 'dev' | 'build'
if (!task) throw new Error('Usage: run-mode.mjs <dev|build>');
const cfg = JSON.parse(readFileSync(findConfig(process.cwd()), 'utf-8'));
const mode = cfg.mode === 'site' ? 'site' : 'headless';

if (!existsSync('cosmicmind.mjs')) {
  throw new Error("cosmicmind.mjs not found — run 'npm run build:cli' first.");
}

// Always refresh sidecars first (works in both modes).
execFileSync('node', ['cosmicmind.mjs', 'manifest'], { stdio: 'inherit' });

if (mode !== 'site') {
  console.log(
    `Headless mode: skipping Astro ${task}. Run 'npm run add-site' to enable the website.`,
  );
  process.exit(0);
}

// Assumes a POSIX environment (macOS/Linux); `npm` is the binary, not npm.cmd.
execFileSync('npm', ['--prefix', 'site', 'run', task], { stdio: 'inherit' });

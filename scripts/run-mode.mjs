#!/usr/bin/env node
// npm run dev | build, depending on the mode in cosmicmind.config.json.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const task = process.argv[2];
if (!['dev', 'build'].includes(task)) throw new Error('Usage: run-mode.mjs <dev|build>');

const { mode } = JSON.parse(readFileSync(join(root, 'cosmicmind.config.json'), 'utf-8'));
const run = (command, args) => {
  try {
    execFileSync(command, args, { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });
  } catch (err) {
    process.exit(err.status ?? 1); // the command has already said what is wrong
  }
};

if (mode === 'site') {
  run('npm', ['--prefix', 'site', 'run', task]); // refreshes the sidecars itself
} else {
  run('node', ['cosmicmind.mjs', 'manifest']);
  console.log(
    `\nHeadless mode: there is no website to ${task === 'dev' ? 'serve' : 'build'}.\n` +
      "Run 'npm run add-site' to switch it on, then this command again.",
  );
}

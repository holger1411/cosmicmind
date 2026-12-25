import { readFileSync, writeFileSync } from 'node:fs';

let build;
try {
  ({ build } = await import('esbuild'));
} catch {
  // esbuild is a devDependency; on production/--omit=dev installs it is
  // absent. The committed cosmicmind.mjs is used as-is, so skip silently.
  console.log('esbuild not installed — skipping bundle build (using committed cosmicmind.mjs).');
  process.exit(0);
}

// Codegen: the Markdown contracts are the single source of truth. They are
// embedded so that the one-file CLI can run `capture` and `init` anywhere.
const EMBED = [
  ['capture-contract.md', 'capture-contract-default.ts', 'DEFAULT_CONTRACT'],
  ['CLAUDE.md', 'agent-contract-default.ts', 'AGENT_CONTRACT'],
];
for (const [source, target, name] of EMBED) {
  // Lines that are only about this repository do not belong in a new wiki.
  const text = readFileSync(source, 'utf-8').replace(/^<!-- This repository only\b.*\n.*\n\n?/gm, '');
  writeFileSync(
    `scripts/lib/${target}`,
    `// GENERATED FILE — do not edit. Source: ${source} (npm run build:cli).\n` +
      `export const ${name} = ${JSON.stringify(text)};\n`,
  );
  console.log(`Generated scripts/lib/${target} from ${source}`);
}

const { version } = JSON.parse(readFileSync('package.json', 'utf-8'));

await build({
  entryPoints: ['scripts/cli.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  outfile: 'cosmicmind.mjs',
  define: { __COSMICMIND_VERSION__: JSON.stringify(version) },
  banner: { js: '#!/usr/bin/env node' },
});

console.log('Built cosmicmind.mjs');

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

// Codegen: capture-contract.md is the single source of truth for the capture
// agent's instructions. Embed it as the in-code fallback so a unit that
// deleted the file still runs with the exact same (hardened) contract.
const contract = readFileSync('capture-contract.md', 'utf-8');
writeFileSync(
  'scripts/lib/capture-contract-default.ts',
  `// GENERATED FILE — do not edit. Source: capture-contract.md (npm run build:cli).\n` +
    `export const DEFAULT_CONTRACT = ${JSON.stringify(contract)};\n`,
);
console.log('Generated scripts/lib/capture-contract-default.ts from capture-contract.md');

await build({
  entryPoints: ['scripts/cli.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  outfile: 'cosmicmind.mjs',
  banner: {
    js: '#!/usr/bin/env node\nimport { createRequire } from "module"; const require = createRequire(import.meta.url);',
  },
});

console.log('Built cosmicmind.mjs');

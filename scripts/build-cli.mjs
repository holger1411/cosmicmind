let build;
try {
  ({ build } = await import('esbuild'));
} catch {
  // esbuild is a devDependency; on production/--omit=dev installs it is
  // absent. The committed cosmicmind.mjs is used as-is, so skip silently.
  console.log('esbuild not installed — skipping bundle build (using committed cosmicmind.mjs).');
  process.exit(0);
}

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

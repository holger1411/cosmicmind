import { loadConfig } from './lib/config.ts';
import { collectPages, buildSidecars, writeSidecars } from './lib/manifest.ts';
import { check } from './lib/check.ts';
import { addSite } from './lib/add-site.ts';

async function main() {
  const cmd = process.argv[2] ?? 'manifest';
  const config = loadConfig();

  if (cmd === 'manifest') {
    const sidecars = buildSidecars(await collectPages(config), config);
    await writeSidecars(config, sidecars);
    const { stats } = sidecars.manifest;
    console.log(
      `Manifest generated: ${stats.total_pages} pages, ${stats.tag_count} tags (mode: ${config.mode}).`,
    );
    return;
  }

  if (cmd === 'check') {
    const report = await check(config);
    if (report.warnings.length === 0) {
      console.log(`check: no issues (mode: ${config.mode}).`);
      return;
    }
    console.log(`check (mode: ${config.mode}):`);
    for (const w of report.warnings) console.log(`  - ${w}`);
    for (const l of report.brokenLinks) console.log(`  broken: ${l.from} -> ${l.to}`);
    process.exitCode = 1;
    return;
  }

  if (cmd === 'add-site') {
    const result = await addSite(config, { write: true });
    if (result.alreadyEnabled) {
      console.log('add-site: site mode is already enabled. Nothing to do.');
      return;
    }
    console.log(`add-site: switched to site mode, published ${result.publishedCount} page(s).`);
    if (result.report.warnings.length) {
      console.log('Health check (non-blocking) — published anyway:');
      for (const w of result.report.warnings) console.log(`  - ${w}`);
    }
    console.log('\nTo build the website, run:');
    for (const c of result.depsHint) console.log(`  ${c}`);
    return;
  }

  console.error(`Unknown command: ${cmd}. Use one of: manifest, check, add-site.`);
  process.exit(1);
}

main().catch((err) => {
  console.error('cosmicmind:', err instanceof Error ? err.message : err);
  process.exit(1);
});

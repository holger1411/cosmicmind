import { basename, join } from 'node:path';
import { readFile } from 'node:fs/promises';
import { loadConfig } from './lib/config.ts';
import { collectPages, buildSidecars, writeSidecars } from './lib/manifest.ts';
import { check } from './lib/check.ts';
import { addSite } from './lib/add-site.ts';
import { capture } from './lib/capture.ts';
import { findPages } from './lib/find.ts';
import { extractSection, listSectionSlugs } from './lib/section.ts';
import { newPage } from './lib/new-page.ts';

/** Collect every value of a repeatable flag, e.g. --tag a --tag b. */
function flagValues(args: string[], flag: string): string[] {
  const values: string[] = [];
  for (let i = 0; i < args.length - 1; i++) {
    if (args[i] === flag) values.push(args[i + 1]);
  }
  return values;
}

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

  if (cmd === 'capture') {
    const args = process.argv.slice(3);
    const tIdx = args.indexOf('--transcript');
    const transcriptPath = tIdx >= 0 ? args[tIdx + 1] : undefined;
    if (!transcriptPath) {
      console.error('capture: --transcript <path> is required.');
      process.exit(1);
    }
    const result = await capture(config, { transcriptPath, dryRun: args.includes('--dry-run') });
    if (result.status === 'captured') {
      console.log(`capture: ${result.created.length} new, ${result.appended.length} appended (session ${basename(transcriptPath)}).`);
    } else {
      console.log(`capture: ${result.status}${result.reason ? ` (${result.reason})` : ''}.`);
    }
    for (const w of result.warnings) console.log(`  ! ${w}`);
    return;
  }

  if (cmd === 'find') {
    const args = process.argv.slice(3);
    const opts = {
      type: flagValues(args, '--type')[0],
      tags: flagValues(args, '--tag'),
      query: flagValues(args, '--query')[0],
    };
    const hits = await findPages(config, opts);
    if (args.includes('--json')) {
      console.log(JSON.stringify(hits, null, 2));
      return;
    }
    for (const p of hits) {
      const tags = p.tags?.length ? ` [${p.tags.join(', ')}]` : '';
      console.log(`${p.id}\t(${p.type ?? '?'})\t${p.title}${p.summary ? ` — ${p.summary}` : ''}${tags}`);
    }
    if (hits.length === 0) console.log('find: 0 matches.');
    return;
  }

  if (cmd === 'section') {
    const [pageArg, slug] = process.argv.slice(3);
    if (!pageArg) {
      console.error('section: usage: cosmicmind section <page-id> [<heading-slug>]');
      process.exit(1);
    }
    const id = pageArg.replace(/^wiki\//, '').replace(/\.md$/, '');
    let raw: string;
    try {
      raw = await readFile(join(config.wikiDir, `${id}.md`), 'utf-8');
    } catch {
      console.error(`section: page not found: ${id}`);
      process.exit(1);
    }
    if (!slug) {
      for (const s of listSectionSlugs(raw)) console.log(s);
      return;
    }
    const section = extractSection(raw, slug);
    if (section === null) {
      console.error(`section: no section "${slug}" in ${id}. Available: ${listSectionSlugs(raw).join(', ') || '(none)'}`);
      process.exit(1);
    }
    process.stdout.write(section);
    return;
  }

  if (cmd === 'new') {
    const [type, slug, ...rest] = process.argv.slice(3);
    if (!type || !slug) {
      console.error('new: usage: cosmicmind new <entity|concept|topic|note> <kebab-slug> [--title "..."] [--force]');
      process.exit(1);
    }
    const result = await newPage(config, {
      type,
      slug,
      title: flagValues(rest, '--title')[0],
      force: rest.includes('--force'),
    });
    if (result.status === 'conflict') {
      console.error('new: refused:');
      for (const r of result.reasons) console.error(`  - ${r}`);
      process.exit(1);
    }
    console.log(`new: created ${result.id} (${result.path}). Sidecars regenerated.`);
    return;
  }

  console.error(`Unknown command: ${cmd}. Use one of: manifest, check, add-site, capture, find, section, new.`);
  process.exit(1);
}

main().catch((err) => {
  console.error('cosmicmind:', err instanceof Error ? err.message : err);
  process.exit(1);
});

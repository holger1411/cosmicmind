import { basename, isAbsolute, join, relative, resolve } from 'node:path';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs, type ParseArgsConfig } from 'node:util';
import { loadConfig, type CosmicConfig } from './lib/config.ts';
import { collectPages, buildSidecars, regenerate } from './lib/manifest.ts';
import { check } from './lib/check.ts';
import { addSite } from './lib/add-site.ts';
import { publishPages } from './lib/publish.ts';
import { capture } from './lib/capture.ts';
import { findPages } from './lib/find.ts';
import { extractSection, listSectionSlugs } from './lib/section.ts';
import { newPage } from './lib/new-page.ts';
import { initUnit } from './lib/init.ts';

declare const __COSMICMIND_VERSION__: string;
const VERSION = typeof __COSMICMIND_VERSION__ === 'string' ? __COSMICMIND_VERSION__ : 'dev';

const HELP = `CosmicMind ${VERSION}: a Markdown wiki that an LLM agent maintains.

Usage: node cosmicmind.mjs <command> [options]

Start
  init [dir]                     create an empty wiki (default: docs-wiki)
      --title "..." --subject "..."

Read (cheapest first)
  find [words...]                pages whose metadata or headings match, best first
      --type entity|concept|topic|note   --tag <tag> (repeatable)   --json
  section <page> [heading-slug]  one section; without a slug, list the sections
  backlinks <page>               pages that link to this one          --json

Write
  new <type> <slug>              scaffold a page                      --title "..." --force
  manifest                       regenerate the JSON sidecars
  check                          health check; exit 1 on errors       --strict --json
  capture --transcript <file>    turn a Claude Code session into wiki pages
      --dry-run   show what would be sent    --force   repeat a transcript

Website
  add-site                       switch to site mode and publish the wiki
      --dry-run   change nothing    --keep-drafts   switch the mode only
  publish <page...>              publish pages that pass the rules    --dry-run
`;

/** A mistake in how the command was called: message plus exit code 2. */
class UsageError extends Error {}

function parse<T extends NonNullable<ParseArgsConfig['options']>>(options: T, maxPositionals = 0) {
  try {
    const parsed = parseArgs({ args: process.argv.slice(3), options, allowPositionals: true, strict: true });
    if (parsed.positionals.length > maxPositionals) {
      throw new Error(`unexpected argument '${parsed.positionals[maxPositionals]}'`);
    }
    return parsed;
  } catch (err) {
    throw new UsageError((err as Error).message);
  }
}

const flag = { type: 'boolean' } as const;
const text = { type: 'string' } as const;

/** Accept `entities/astro`, `wiki/entities/astro.md` and `entities/astro.md`. */
function pageId(config: CosmicConfig, arg: string): string {
  const prefix = `${config.paths.wiki.replace(/^\.\//, '').replace(/\/$/, '')}/`;
  const id = (arg.startsWith(prefix) ? arg.slice(prefix.length) : arg).replace(/\.md$/, '');
  const rel = relative(config.wikiDir, resolve(config.wikiDir, id));
  if (rel.startsWith('..') || isAbsolute(rel)) throw new UsageError(`'${arg}' is outside the wiki`);
  return id;
}

const print = (value: unknown) => console.log(JSON.stringify(value, null, 2));

const commands: Record<string, () => Promise<void>> = {
  async init() {
    const { values, positionals } = parse({ title: text, subject: text }, 1);
    const self = fileURLToPath(import.meta.url);
    const result = await initUnit({
      dir: positionals[0] ?? 'docs-wiki',
      ...values,
      cliPath: basename(self) === 'cosmicmind.mjs' ? self : undefined,
    });
    const where = relative(process.cwd(), result.dir) || '.';
    if (result.status === 'conflict') {
      console.error(`init: refused, nothing was written. Already in ${where}: ${result.existing.join(', ')}`);
      console.error('Choose another folder, for example: node cosmicmind.mjs init docs-wiki');
      process.exitCode = 1;
      return;
    }
    console.log(`init: created a wiki in ${where}`);
    for (const f of result.files) console.log(`  ${f}`);
    console.log(`
Next:
  1. Describe the wiki in ${join(where, 'wiki/_scope.md')} (replace the TODOs).
  2. Drop a source (a URL, a PDF, notes) into ${join(where, 'raw/inbox/')}.
  3. Start your agent in ${where === '.' ? 'this folder' : where} and say: "process the inbox".`);
  },

  async manifest() {
    parse({});
    const config = loadConfig();
    const { collected, sidecars } = await regenerate(config);
    const { stats } = sidecars.manifest;
    console.log(`Manifest up to date: ${stats.total_pages} pages, ${stats.tag_count} tags (mode: ${config.mode}).`);
    for (const p of collected.problems) console.error(`  unreadable: ${p.id}: ${p.message}`);
    if (collected.problems.length) process.exitCode = 1;
  },

  async check() {
    const { values } = parse({ strict: flag, json: flag });
    const config = loadConfig();
    const report = await check(config);
    if (report.errors.length || (values.strict && report.warnings.length)) process.exitCode = 1;
    if (values.json) return print(report);
    if (!report.errors.length && !report.warnings.length) {
      console.log(`check: no issues (mode: ${config.mode}).`);
      return;
    }
    console.log(`check (mode: ${config.mode}): ${report.errors.length} error(s), ${report.warnings.length} warning(s)`);
    for (const e of report.errors) console.log(`  error: ${e}`);
    for (const l of report.brokenLinks) console.log(`    broken: ${l.from} -> ${l.to}`);
    for (const w of report.warnings) console.log(`  warning: ${w}`);
  },

  async 'add-site'() {
    const { values } = parse({ 'dry-run': flag, 'keep-drafts': flag });
    const dry = values['dry-run'] === true;
    const result = await addSite(loadConfig(), { write: !dry, keepDrafts: values['keep-drafts'] });
    if (result.alreadyEnabled) {
      console.log('add-site: site mode is already enabled. Nothing to do.');
      return;
    }
    const total = result.published.length + result.alreadyPublic.length;
    console.log(
      dry
        ? `add-site (dry run, nothing changed): would switch to site mode. ${total} page(s) would be public:`
        : `add-site: switched to site mode. ${total} page(s) are public:`,
    );
    for (const id of result.published) console.log(`  + ${id}`);
    for (const id of result.alreadyPublic) console.log(`  = ${id} (was marked publish: true)`);
    if (result.held.length) console.log('Kept as drafts until you have looked at them:');
    for (const h of result.held) console.log(`  - ${h.id}: ${h.reasons.join('; ')}`);
    const { errors, warnings } = result.report;
    if (errors.length + warnings.length) console.log('Health check:');
    for (const e of errors) console.log(`  error: ${e}`);
    for (const w of warnings) console.log(`  warning: ${w}`);
    console.log('\nTo see the website, run:');
    for (const c of result.depsHint) console.log(`  ${c}`);
  },

  async publish() {
    const { values, positionals } = parse({ 'dry-run': flag }, Infinity);
    if (!positionals.length) throw new UsageError('publish <page...>');
    const config = loadConfig();
    const ids = positionals.map((p) => pageId(config, p));
    for (const r of await publishPages(config, ids, { write: !values['dry-run'] })) {
      if (r.status === 'refused') {
        process.exitCode = 1;
        console.log(`refused    ${r.id}`);
        for (const reason of r.reasons) console.log(`  - ${reason}`);
      } else {
        console.log(`${r.status === 'already' ? 'unchanged ' : values['dry-run'] ? 'would pass' : 'published '} ${r.id}`);
      }
    }
  },

  async capture() {
    const { values } = parse({ transcript: text, 'dry-run': flag, force: flag });
    if (!values.transcript) throw new UsageError('capture --transcript <file> [--dry-run] [--force]');
    const result = await capture(loadConfig(), {
      transcriptPath: values.transcript,
      dryRun: values['dry-run'],
      force: values.force,
    });
    if (result.status === 'captured') {
      console.log(`capture: ${result.created.length} new, ${result.appended.length} appended (session ${result.sessionId}).`);
      for (const f of result.created) console.log(`  + ${f}`);
      for (const f of result.appended) console.log(`  ~ ${f}`);
      console.log('Review these pages, then delete `captured: auto` (or the capture marker) to approve them.');
    } else {
      console.log(`capture: ${result.status}${result.reason ? ` (${result.reason})` : ''}.`);
      if (result.status === 'skipped') process.exitCode = 1;
    }
    for (const w of result.warnings) console.log(`  ! ${w}`);
  },

  async find() {
    const { values, positionals } = parse(
      { type: text, tag: { type: 'string', multiple: true }, query: text, json: flag },
      Infinity,
    );
    const { pages, partial } = await findPages(loadConfig(), {
      type: values.type,
      tags: values.tag,
      query: [values.query, ...positionals].filter(Boolean).join(' '),
    });
    if (partial) console.error('find: no page matches every word; these match some of them, best first.');
    if (values.json) return print(pages);
    for (const p of pages) {
      const tags = p.tags?.length ? ` [${p.tags.join(', ')}]` : '';
      const state = p.captured ? ' (unreviewed capture)' : '';
      console.log(`${p.id}\t(${p.type ?? '?'})\t${p.title}${state}${p.summary ? ` — ${p.summary}` : ''}${tags}`);
    }
    if (pages.length === 0) console.log('find: 0 matches.');
  },

  async section() {
    const { positionals } = parse({}, 2);
    const [arg, slug] = positionals;
    if (!arg) throw new UsageError('section <page> [heading-slug]');
    const config = loadConfig();
    const id = pageId(config, arg);
    let raw: string;
    try {
      raw = await readFile(join(config.wikiDir, `${id}.md`), 'utf-8');
    } catch {
      throw new Error(`section: page not found: ${id}`);
    }
    if (!slug) {
      for (const s of listSectionSlugs(raw)) console.log(s);
      return;
    }
    const section = extractSection(raw, slug.replace(/^#/, ''));
    if (section === null) {
      throw new Error(`section: no section "${slug}" in ${id}. Available: ${listSectionSlugs(raw).join(', ') || '(none)'}`);
    }
    process.stdout.write(section);
  },

  async backlinks() {
    const { values, positionals } = parse({ json: flag }, 1);
    if (!positionals[0]) throw new UsageError('backlinks <page>');
    const config = loadConfig();
    const id = pageId(config, positionals[0]);
    const collected = await collectPages(config);
    if (!collected.pageById.has(id)) throw new Error(`backlinks: page not found: ${id}`);
    const links = buildSidecars(collected, config).backlinks[id] ?? [];
    if (values.json) return print(links);
    for (const l of links) console.log(`${l.id}\t${l.title}`);
    if (!links.length) console.log(`backlinks: nothing links to ${id}.`);
  },

  async new() {
    const { values, positionals } = parse({ title: text, force: flag }, 2);
    const [type, slug] = positionals;
    if (!type || !slug) throw new UsageError('new <entity|concept|topic|note> <kebab-slug> [--title "..."] [--force]');
    const result = await newPage(loadConfig(), { type, slug, ...values });
    if (result.status === 'conflict') {
      console.error('new: refused:');
      for (const r of result.reasons) console.error(`  - ${r}`);
      process.exitCode = 1;
      return;
    }
    console.log(`new: created ${result.id} (${result.path}). Sidecars regenerated.`);
  },
};

async function main() {
  const cmd = process.argv[2];
  if (cmd === undefined || ['help', '--help', '-h'].includes(cmd) || process.argv.slice(3).includes('--help')) {
    console.log(HELP);
    return;
  }
  if (['--version', '-v'].includes(cmd)) {
    console.log(VERSION);
    return;
  }
  if (!Object.hasOwn(commands, cmd)) {
    throw new UsageError(`unknown command '${cmd}'. Commands: ${Object.keys(commands).join(', ')}.`);
  }
  await commands[cmd]();
}

main().catch((err) => {
  console.error(`cosmicmind: ${err instanceof Error ? err.message : err}`);
  if (err instanceof UsageError) console.error('Run `node cosmicmind.mjs --help` for all commands.');
  process.exitCode = err instanceof UsageError ? 2 : 1;
});

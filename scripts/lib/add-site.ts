import { readFile, writeFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import type { CosmicConfig } from './config.ts';
import { collectPages, buildSidecars, writeSidecars } from './manifest.ts';
import { check, type CheckReport } from './check.ts';

export type AddSiteResult = {
  alreadyEnabled: boolean;
  publishedCount: number;
  report: CheckReport;
  depsHint: string[];
};

/** Surgically set `publish: true` in a page's YAML frontmatter, touching nothing else. */
export function setFrontmatterPublishTrue(text: string): string {
  const fmRe = /^---\r?\n([\s\S]*?)\r?\n---/;
  const m = text.match(fmRe);
  if (!m) return text; // no frontmatter — leave untouched
  let fm = m[1];
  if (/^publish:[ \t]*.*$/m.test(fm)) {
    fm = fm.replace(/^publish:[ \t]*.*$/m, 'publish: true');
  } else if (/^title:.*$/m.test(fm)) {
    fm = fm.replace(/^(title:.*)$/m, '$1\npublish: true');
  } else {
    fm = `publish: true\n${fm}`;
  }
  return text.replace(fmRe, () => `---\n${fm}\n---`);
}

async function listWikiMarkdown(wikiDir: string): Promise<string[]> {
  const out: string[] = [];
  async function walk(dir: string) {
    for (const e of await readdir(dir, { withFileTypes: true })) {
      if (e.name.startsWith('.') || e.name.startsWith('_') || e.name === 'assets') continue;
      const full = join(dir, e.name);
      if (e.isDirectory()) await walk(full);
      else if (e.name.endsWith('.md') && e.name !== 'log.md') out.push(full);
    }
  }
  await walk(wikiDir);
  return out;
}

export async function addSite(
  config: CosmicConfig,
  opts: { write: boolean },
): Promise<AddSiteResult> {
  const depsHint = ['npm --prefix site install', 'npm run dev'];

  if (config.site.enabled) {
    const report = await check(config);
    return { alreadyEnabled: true, publishedCount: 0, report, depsHint };
  }

  // 1. Flip the config file to site mode.
  const rawCfg = JSON.parse(await readFile(config.configPath, 'utf-8'));
  rawCfg.mode = 'site';
  rawCfg.site = { ...(rawCfg.site ?? {}), enabled: true };
  if (opts.write) {
    await writeFile(config.configPath, `${JSON.stringify(rawCfg, null, 2)}\n`);
  }

  // 2. Bulk-publish every page (surgical frontmatter edit).
  let publishedCount = 0;
  for (const file of await listWikiMarkdown(config.wikiDir)) {
    const text = await readFile(file, 'utf-8');
    const next = setFrontmatterPublishTrue(text);
    if (next !== text) {
      if (opts.write) await writeFile(file, next);
      publishedCount++;
    }
  }

  // 3. Non-blocking health check against the now-site-mode config.
  const siteConfig: CosmicConfig = { ...config, mode: 'site', site: { enabled: true } };
  const report = await check(siteConfig);

  // 4. Regenerate sidecars so they reflect the new publish flags.
  if (opts.write) {
    const collected = await collectPages(siteConfig);
    await writeSidecars(siteConfig, buildSidecars(collected, siteConfig));
  }

  return { alreadyEnabled: false, publishedCount, report, depsHint };
}

import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import type { CosmicConfig } from './config.ts';
import { splitCaptured } from './capture-guards.ts';
import { parseFrontmatter } from './frontmatter.ts';
import { collectPages, regenerate } from './manifest.ts';
import { check } from './check.ts';
import { parseMarkdown } from './markdown.ts';
import { scan, secretKinds } from './secret-filter.ts';
import { messageOf, readText } from './text.ts';

/** Fewer words than this is a stub, not a page. */
const MIN_WORDS = 30;

export const UNSAFE_FLAG = 'its `publish` field could not be changed safely; edit it by hand';

/**
 * Set `publish` in a page's frontmatter, touching nothing else. The result is
 * parsed again and compared; null means that no edit of this frontmatter
 * would have changed that one value only.
 */
export function setFrontmatterPublish(text: string, value = true): string | null {
  const before = parseFrontmatter(text);
  const m = text.match(/^(\uFEFF?---[ \t]*\r?\n)([\s\S]*?)(\r?\n---)/);
  if (!m || !before.present || before.error) return null;
  if (before.data.publish === value) return text;
  const eol = m[1].endsWith('\r\n') ? '\r\n' : '\n';
  const fm = m[2];
  const candidates =
    before.data.publish !== undefined
      ? [fm.replace(/^((?:publish|"publish"|'publish')[ \t]*:)[^\r\n#]*?([ \t]+#[^\r\n]*)?(?=\r?\n|(?![\s\S]))/m, `$1 ${value}$2`)]
      : [fm.replace(/^title:[^\r\n]*/m, (title) => `${title}${eol}publish: ${value}`), `publish: ${value}${eol}${fm}`];
  for (const next of candidates) {
    const out = m[1] + next + text.slice(m[1].length + fm.length);
    const after = parseFrontmatter(out);
    if (!after.error && isDeepStrictEqual(after.data, { ...before.data, publish: value }) && after.body === before.body) return out;
  }
  return null;
}

/**
 * Reasons why a page must not become public without a human looking at it,
 * independent of its quality.
 */
export function holdReasons(raw: string): string[] {
  const { data, error } = parseFrontmatter(raw);
  const reasons: string[] = [];
  if (error) reasons.push(error);
  if (data.captured === 'auto') reasons.push('captured automatically and not reviewed (delete `captured: auto` once you have read it)');
  const hits = scan(raw);
  if (hits.length) reasons.push(`contains text that looks like a secret (${secretKinds(hits)})`);
  return reasons;
}

export type PublishResult = { id: string; status: 'published' | 'already' | 'refused'; reasons: string[] };

/**
 * Publish single pages, enforcing the Publishing Rules from CLAUDE.md that a
 * program can decide: real content, at least one source, no broken links,
 * a schema the site accepts, reviewed, no secrets.
 */
export async function publishPages(
  config: CosmicConfig,
  ids: string[],
  opts: { write: boolean },
): Promise<PublishResult[]> {
  if (config.mode !== 'site') {
    throw new Error('publish: this wiki is headless, so nothing is public. Run `add-site` first.');
  }
  const collected = await collectPages(config);
  const report = await check(config);
  const results: PublishResult[] = [];
  for (const id of ids) {
    const page = collected.pageById.get(id);
    if (!page) {
      results.push({ id, status: 'refused', reasons: ['page not found'] });
      continue;
    }
    const file = join(config.wikiDir, `${id}.md`);
    let raw: string;
    try {
      raw = await readText(file);
    } catch (err) {
      results.push({ id, status: 'refused', reasons: [messageOf(err)] });
      continue;
    }
    const reasons = holdReasons(raw);
    if (!page.has_sources) reasons.push('has no sources');
    const words = parseMarkdown(splitCaptured(parseFrontmatter(raw).body).reviewed).prose.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));
    if (words.length < MIN_WORDS) reasons.push(`is a stub (${words.length} words)`);
    for (const l of report.brokenLinks) if (l.from === id) reasons.push(`links to ${l.to}, which does not exist`);
    for (const s of report.schemaIssues) if (s.id === id) reasons.push(s.message);

    const next = setFrontmatterPublish(raw);
    if (!reasons.length && next === null) reasons.push(UNSAFE_FLAG);

    if (reasons.length) results.push({ id, status: 'refused', reasons });
    else if (page.publish) results.push({ id, status: 'already', reasons: [] });
    else {
      if (opts.write) await writeFile(file, next!);
      results.push({ id, status: 'published', reasons: [] });
    }
  }
  if (opts.write && results.some((r) => r.status === 'published')) await regenerate(config);
  return results;
}

import { load } from 'js-yaml';

export type Frontmatter = {
  data: Record<string, unknown>;
  /** Everything after the closing delimiter (the whole file if there is none). */
  body: string;
  /** False when the file has no frontmatter block at all. */
  present: boolean;
  /** Set when a block exists but cannot be used. `data` is then empty. */
  error?: string;
};

const BLOCK_RE = /^\uFEFF?---[ \t]*\r?\n(?:([\s\S]*?)\r?\n)?---[ \t]*(?:\r?\n|$)/;

/**
 * Parse YAML frontmatter as passive data. Never throws and never evaluates:
 * formats that select another parser (`---js`, `---json`) are an error, so a
 * wiki page can never run code in the process that indexes it.
 */
export function parseFrontmatter(raw: string): Frontmatter {
  const m = raw.match(BLOCK_RE);
  if (!m) {
    const opener = raw.match(/^\uFEFF?---([^\r\n]*)/);
    // Astro also accepts blank lines before the block, and `+++`. Say so
    // instead of calling the page empty: the two must agree on what a page says.
    if (/^\uFEFF?(?:\s*\n---|\s*\+\+\+)[ \t]*\r?\n\s*["']?[A-Za-z_][\w-]*["']?\s*[:=]/.test(raw)) {
      return { data: {}, body: raw, present: true, error: 'frontmatter must start with --- on the first line' };
    }
    if (!opener) return { data: {}, body: raw, present: false };
    const lang = opener[1].trim();
    if (/^[a-z]+$/i.test(lang)) {
      return { data: {}, body: raw, present: true, error: `unsupported frontmatter format '---${lang}' (only YAML is allowed)` };
    }
    // `---` as a thematic break, or a block that is never closed.
    const unclosed = lang === '' && /^\uFEFF?---[ \t]*\r?\n[A-Za-z_][\w-]*:/.test(raw);
    return unclosed
      ? { data: {}, body: raw, present: true, error: 'frontmatter is never closed with ---' }
      : { data: {}, body: raw, present: false };
  }
  const body = raw.slice(m[0].length);
  try {
    const data = load(m[1] ?? '') ?? {};
    if (typeof data !== 'object' || Array.isArray(data)) {
      return { data: {}, body, present: true, error: 'frontmatter is not a list of `key: value` pairs' };
    }
    return { data: data as Record<string, unknown>, body, present: true };
  } catch (err) {
    const e = err as { reason?: string; mark?: { line?: number }; message?: string };
    const line = typeof e.mark?.line === 'number' ? ` (line ${e.mark.line + 2})` : '';
    return { data: {}, body, present: true, error: `invalid YAML: ${e.reason ?? e.message}${line}` };
  }
}

/** Quote a string so it is always a valid one-line YAML scalar. */
export function yamlString(value: string): string {
  return JSON.stringify(value);
}

const PAGE_TYPES = ['entity', 'concept', 'topic', 'note'];
const SOURCE_TYPES = ['url', 'paper', 'book', 'local', 'video', 'other'];
export const SUMMARY_MAX_CHARS = 200;

const isDate = (v: unknown) =>
  v instanceof Date ? !Number.isNaN(v.getTime()) : typeof v === 'string' && !Number.isNaN(Date.parse(v));
const isStringList = (v: unknown) => Array.isArray(v) && v.every((x) => typeof x === 'string');

/**
 * Everything the site's content schema (site/src/content.config.ts) rejects.
 * Astro aborts the whole build on the first violation, so `check` reports
 * them all beforehand, by page. Keep the two in step.
 */
export function schemaIssues(data: Record<string, unknown>): string[] {
  const issues: string[] = [];
  const has = (k: string) => data[k] !== undefined;
  if (typeof data.title !== 'string') issues.push('title must be text');
  if (has('publish') && typeof data.publish !== 'boolean') issues.push('publish must be true or false');
  if (has('type') && !PAGE_TYPES.includes(data.type as string)) issues.push(`type must be one of ${PAGE_TYPES.join(', ')}`);
  if (has('summary') && typeof data.summary !== 'string') issues.push('summary must be text');
  if (typeof data.summary === 'string' && data.summary.length > SUMMARY_MAX_CHARS)
    issues.push(`summary is over ${SUMMARY_MAX_CHARS} characters`);
  if (has('author') && typeof data.author !== 'string') issues.push('author must be text');
  for (const k of ['tags', 'covers', 'aliases'])
    if (has(k) && !isStringList(data[k])) issues.push(`${k} must be a list of text values (quote numbers)`);
  for (const k of ['created', 'updated']) if (has(k) && !isDate(data[k])) issues.push(`${k} must be a date`);

  if (has('sources') && !Array.isArray(data.sources)) issues.push('sources must be a list');
  for (const [i, s] of (Array.isArray(data.sources) ? data.sources : []).entries()) {
    const at = `sources[${i}]`;
    if (!s || typeof s !== 'object') {
      issues.push(`${at} must have a title`);
      continue;
    }
    const src = s as Record<string, unknown>;
    if (typeof src.title !== 'string') issues.push(`${at}.title must be text`);
    if (src.type !== undefined && !SOURCE_TYPES.includes(src.type as string))
      issues.push(`${at}.type must be one of ${SOURCE_TYPES.join(', ')}`);
    if (src.url !== undefined && !(typeof src.url === 'string' && /^https?:\/\//i.test(src.url) && URL.canParse(src.url)))
      issues.push(`${at}.url must start with http:// or https:// (use local_id for files)`);
    if (src.authors !== undefined && !isStringList(src.authors)) issues.push(`${at}.authors must be a list of text values`);
    if (src.year !== undefined && !Number.isInteger(src.year)) issues.push(`${at}.year must be a whole number`);
    if (src.accessed !== undefined && !isDate(src.accessed)) issues.push(`${at}.accessed must be a date`);
    for (const k of ['venue', 'local_id', 'doi', 'isbn'])
      if (src[k] !== undefined && typeof src[k] !== 'string') issues.push(`${at}.${k} must be text (quote numbers)`);
  }
  return issues;
}

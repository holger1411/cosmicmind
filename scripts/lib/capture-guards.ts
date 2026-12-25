import { basename } from 'node:path';
import { parseFrontmatter, yamlString } from './frontmatter.ts';

export const SENTINEL = '<!-- cosmicmind:captured -->';

/** The marker counts only on a line of its own; prose may mention it. */
const MARKER_LINE = /^[ \t]*<!-- cosmicmind:captured -->[ \t]*$/m;

/**
 * Split a page at the capture marker. Works on the raw text on purpose: an
 * unclosed code fence above the marker must not hide it. The site does the
 * same (site/src/lib/remark-drop-unreviewed.mjs).
 */
export function splitCaptured(text: string): { reviewed: string; captured: string | null } {
  const m = MARKER_LINE.exec(text.replace(/\r(?=\n)/g, ' '));
  if (!m) return { reviewed: text, captured: null };
  return { reviewed: text.slice(0, m.index), captured: text.slice(m.index + m[0].length) };
}

/** Derive a session id from a transcript path: basename without extension. */
export function sessionIdFromPath(p: string): string {
  return basename(p).replace(/\.[^.]+$/, '');
}

/**
 * The text an agent added to the END of an existing page, or null if it
 * changed anything that was there before. Earlier captures below the marker
 * are protected exactly like human prose above it: capture only ever adds.
 */
export function appendedText(before: string, after: string): string | null {
  const base = before.trimEnd();
  if (!after.startsWith(base)) return null;
  const added = after.slice(base.length);
  // "prose." -> "prose. More" edits the last line rather than adding below it.
  if (added && !/^\s*\n/.test(added)) return null;
  return added.trim();
}

/** Append captured text to a page, adding the marker if it has none yet. */
export function appendCaptured(current: string, added: string): string {
  const text = added.startsWith(SENTINEL) ? added.slice(SENTINEL.length).trim() : added;
  // Only the body counts: a line in the frontmatter cuts nothing off the page.
  const marker = splitCaptured(parseFrontmatter(current).body).captured === null ? `${SENTINEL}\n` : '';
  return `${current.trimEnd()}\n\n${marker}${text}\n`;
}

/** Remove a top-level key together with its indented continuation lines. */
function dropKey(fm: string, key: string): string {
  return fm.replace(new RegExp(`^(["']?)${key}\\1[ \\t]*:.*(?:\\r?\\n(?:[ \\t]+.*|[ \\t]*(?=\\r?\\n[ \\t])))*(?:\\r?\\n|$)`, 'gm'), '');
}

/**
 * Inject the provenance block at the top of a new page's frontmatter and
 * force `publish: false`: a page nobody has read is never public. Any
 * agent-written provenance is dropped; an agent-provided capture_confidence
 * is kept, else defaults to medium.
 *
 * Returns null without `title` and `type`, or if the result does not read
 * back as intended, so an unusual YAML style can never defeat the stamp.
 */
export function stampProvenance(text: string, capturedAt: string, sessionId: string): string | null {
  const before = parseFrontmatter(text);
  const m = text.match(/^---[ \t]*\r?\n([\s\S]*?)\r?\n---/);
  if (!m || before.error || before.data.title === undefined || before.data.type === undefined) return null;
  let fm = m[1];
  for (const key of ['captured', 'captured_at', 'captured_from', 'publish']) fm = dropKey(fm, key);
  const lines = [
    'captured: auto',
    `captured_at: ${capturedAt}`,
    `captured_from: ${/^[a-z][\w-]*$/i.test(sessionId) ? sessionId : yamlString(sessionId)}`,
  ];
  if (before.data.capture_confidence === undefined) lines.push('capture_confidence: medium');
  lines.push('publish: false');
  const stamped = `---\n${lines.join('\n')}\n${fm.trimEnd()}\n---${text.slice(m[0].length)}`;
  const { data, error } = parseFrontmatter(stamped);
  return !error && data.captured === 'auto' && data.publish === false && data.title !== undefined ? stamped : null;
}

const TYPE_BY_DIR: Record<string, string> = {
  concepts: 'concept',
  entities: 'entity',
  topics: 'topic',
  notes: 'note',
};

/** Title-case a slug-ish filename: "token-refresh_v2.md" -> "Token Refresh V2". */
function humanize(rel: string): string {
  const name = rel.split('/').pop()!.replace(/\.md$/i, '');
  return name.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Give a new page a frontmatter block with at least `title` and `type`, so
 * {@link stampProvenance} can succeed. Never discards content: a block that
 * is not valid YAML is kept in the body, as is any block with `rebuild`.
 */
export function ensureMinimalFrontmatter(content: string, rel: string, rebuild = false): string {
  const title = yamlString(humanize(rel));
  const type = TYPE_BY_DIR[rel.split('/')[0]] ?? 'note';
  const { data, present, error } = parseFrontmatter(content);
  const block = content.match(/^\uFEFF?---[^\n]*\n(?:([\s\S]*?)\n)?---[ \t]*(?:\r?\n|$)/);
  if (!present || !block || error || rebuild) {
    const body = block?.[1]
      ? `${content.slice(block[0].length).trim()}\n\nOriginal frontmatter${error ? ` (${error})` : ''}:\n\n~~~~yaml\n${block[1]}\n~~~~\n`
      : content.slice(block?.[0].length ?? 0);
    return `---\ntitle: ${title}\ntype: ${type}\n---\n\n${body}`;
  }
  let fm = block[1] ?? '';
  if (data.type === undefined) fm = `type: ${type}\n${fm}`;
  if (data.title === undefined) fm = `title: ${title}\n${fm}`;
  return `---\n${fm}\n---\n${content.slice(block[0].length)}`;
}

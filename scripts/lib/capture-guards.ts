import { basename } from 'node:path';

export const SENTINEL = '<!-- cosmicmind:captured -->';

/** Derive a session id from a transcript path: basename without extension. */
export function sessionIdFromPath(p: string): string {
  return basename(p).replace(/\.[^.]+$/, '');
}

/**
 * True if a modified existing page only changed BELOW the sentinel (human
 * content above is byte-preserved). A modified file with no sentinel, or
 * any change above the sentinel, is a violation.
 */
export function aboveSentinelUnchanged(before: string, after: string): boolean {
  const idx = after.indexOf(SENTINEL);
  if (idx === -1) return false; // a real append always introduces the sentinel
  const aboveAfter = after.slice(0, idx);
  const bidx = before.indexOf(SENTINEL);
  if (bidx !== -1) return aboveAfter === before.slice(0, bidx);
  // before had no sentinel: prior content must be a prefix, gap whitespace-only
  return aboveAfter.startsWith(before) && aboveAfter.slice(before.length).trim() === '';
}

/**
 * Inject the provenance block at the top of a new page's frontmatter.
 * Requires `title` and `type` to be present, else returns null (Guard 3
 * abort). Strips any agent-written captured/captured_at/captured_from
 * lines; keeps an agent-provided capture_confidence, else defaults medium.
 */
export function stampProvenance(text: string, capturedAt: string, sessionId: string): string | null {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return null;
  let fm = m[1];
  if (!/^title:/m.test(fm) || !/^type:/m.test(fm)) return null;
  fm = fm
    .split('\n')
    .filter((l) => !/^(captured|captured_at|captured_from):/.test(l))
    .join('\n');
  const lines = [
    'captured: auto',
    `captured_at: ${capturedAt}`,
    `captured_from: ${sessionId}`,
  ];
  if (!/^capture_confidence:/m.test(fm)) lines.push('capture_confidence: medium');
  const injected = `${lines.join('\n')}\n${fm}`;
  return text.replace(/^---\r?\n[\s\S]*?\r?\n---/, () => `---\n${injected}\n---`);
}

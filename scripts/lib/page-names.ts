import { basename } from 'node:path';

/**
 * Would a coding agent load this file as instructions, just for its name?
 * They look in every folder, and macOS ignores case (also of letters like the
 * long s). Text from a transcript or a web page must never end up in one.
 */
export function isInstructionFile(rel: string): boolean {
  const name = basename(rel).normalize('NFKC').replace(/\p{Cf}/gu, '').toLowerCase();
  return /^(?:claude(?:\.local)?|agents?(?:\.override)?|gemini|qwen|warp|crush|iflow|codebuddy)\.md$/.test(name);
}

const PAGE_FOLDERS = ['entities', 'concepts', 'topics', 'notes'];
/** Fine as names of pages that people write, but not for a machine to pick. */
const AVOIDED = /^(?:context|conventions|instructions|rules|skill)$/;

/** Lower case, letters and digits of any script, single hyphens. */
const slug = (text: string) =>
  text.normalize('NFKC').replace(/\p{Cf}/gu, '').toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}_]+/gu, '-').replace(/^[-_]+|-+$/g, '') || 'page';

/**
 * Where a page goes that `capture` was asked to create as `rel`. A list of
 * instruction files can never be complete, so the result always lies in a page
 * folder (or one of `known`) and has a plain page name.
 */
export function capturedPagePath(rel: string, known: Iterable<string> = []): string {
  const parts = rel.normalize('NFC').replace(/\.md$/, '').split('/');
  const folder = parts.length > 1 && [...PAGE_FOLDERS, ...known].includes(parts[0]) ? parts.shift()! : 'notes';
  const segments = parts.map(slug);
  const name = segments.at(-1)!;
  if (AVOIDED.test(name) || isInstructionFile(`${name}.md`)) segments[segments.length - 1] = `${name}-page`;
  return `${[folder, ...segments].join('/')}.md`;
}

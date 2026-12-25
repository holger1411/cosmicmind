import { mkdir, mkdtemp, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { readText } from './text.ts';

/** Relative path -> text. */
export type TextFiles = Map<string, string>;

/** Regular files under dir. Symlinks are never followed, OS cruft is skipped. */
async function listFiles(dir: string, base = dir): Promise<string[]> {
  const out: string[] = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    if (e.name === '.DS_Store' || e.name.startsWith('._')) continue;
    const full = join(dir, e.name);
    if (e.isDirectory()) out.push(...(await listFiles(full, base)));
    else if (e.isFile()) out.push(relative(base, full).replace(/\\/g, '/'));
  }
  return out.sort();
}

/** The Markdown files of a wiki. One that is not UTF-8 cannot be edited as text and is left out. */
export async function readPages(wikiDir: string): Promise<TextFiles> {
  const pages: TextFiles = new Map();
  for (const rel of await listFiles(wikiDir)) {
    if (!rel.endsWith('.md')) continue;
    const text = await readText(join(wikiDir, rel)).catch(() => null);
    if (text !== null) pages.set(rel, text);
  }
  return pages;
}

export type Staging = { root: string; wikiDir: string; dispose: () => Promise<void> };

/**
 * A throwaway unit holding a copy of the wiki's text, for an agent to work
 * in. The wiki is always called `wiki/` here, whatever the real unit calls
 * it, so the capture contract's paths are right everywhere.
 */
export async function createStaging(files: TextFiles): Promise<Staging> {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'cosmicmind-capture-')));
  const wikiDir = join(root, 'wiki');
  await mkdir(wikiDir);
  for (const [rel, text] of files) {
    await mkdir(dirname(join(wikiDir, rel)), { recursive: true });
    await writeFile(join(wikiDir, rel), text);
  }
  return { root, wikiDir, dispose: () => rm(root, { recursive: true, force: true }) };
}

export type StagedChanges = {
  created: string[];
  modified: string[];
  deleted: string[];
  /** Files that cannot become wiki pages (not Markdown). */
  other: string[];
  /** Paths written next to, not inside, the staged wiki. */
  outside: string[];
  text: TextFiles;
};

/** What changed in the staged wiki compared with what was put there. */
export async function readChanges(staging: Staging, before: TextFiles): Promise<StagedChanges> {
  const text = await readPages(staging.wikiDir);
  const all = await listFiles(staging.root);
  const inWiki = all.filter((rel) => rel.startsWith('wiki/')).map((rel) => rel.slice('wiki/'.length));
  return {
    created: [...text.keys()].filter((rel) => !before.has(rel)),
    modified: [...text.keys()].filter((rel) => before.has(rel) && before.get(rel) !== text.get(rel)),
    deleted: [...before.keys()].filter((rel) => rel.endsWith('.md') && !text.has(rel)),
    other: inWiki.filter((rel) => !rel.endsWith('.md') && !before.has(rel)),
    outside: all.filter((rel) => !rel.startsWith('wiki/')),
    text,
  };
}

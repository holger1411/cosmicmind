import { readdir, readFile, writeFile, mkdir, rm, rmdir } from 'node:fs/promises';
import { join, relative, dirname } from 'node:path';

export type Snapshot = Map<string, string>; // relative path -> content
export type FsDiff = { created: string[]; modified: string[]; deleted: string[] };
export type IgnoreFn = (relPath: string, isDir: boolean) => boolean;

async function walk(dir: string, base: string, ignore: IgnoreFn | undefined, out: string[]): Promise<void> {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    if (e.name === '.DS_Store' || e.name.startsWith('._')) continue; // macOS cruft, never content
    const full = join(dir, e.name);
    const rel = relative(base, full).replace(/\\/g, '/');
    if (ignore?.(rel, e.isDirectory())) continue; // prune dirs, skip files
    if (e.isDirectory()) await walk(full, base, ignore, out);
    else out.push(rel);
  }
}

/** Snapshot every (non-ignored) file under dir as relPath -> content. */
export async function snapshot(dir: string, ignore?: IgnoreFn): Promise<Snapshot> {
  const snap: Snapshot = new Map();
  const files: string[] = [];
  try {
    await walk(dir, dir, ignore, files);
  } catch {
    return snap; // missing dir -> empty snapshot
  }
  for (const rel of files) snap.set(rel, await readFile(join(dir, rel), 'utf-8'));
  return snap;
}

/** Pure Map-vs-Map diff. */
export function diffSnapshots(before: Snapshot, after: Snapshot): FsDiff {
  const created: string[] = [];
  const modified: string[] = [];
  const deleted: string[] = [];
  for (const [rel, content] of after) {
    if (!before.has(rel)) created.push(rel);
    else if (before.get(rel) !== content) modified.push(rel);
  }
  for (const rel of before.keys()) if (!after.has(rel)) deleted.push(rel);
  return { created: created.sort(), modified: modified.sort(), deleted: deleted.sort() };
}

/** Diff a snapshot against the current state of dir. */
export async function diff(before: Snapshot, dir: string, ignore?: IgnoreFn): Promise<FsDiff> {
  return diffSnapshots(before, await snapshot(dir, ignore));
}

/** Restore dir to exactly match the snapshot (delete created, revert modified/deleted). */
export async function restore(before: Snapshot, dir: string, ignore?: IgnoreFn): Promise<void> {
  const d = await diff(before, dir, ignore);
  for (const rel of d.created) await rm(join(dir, rel), { force: true });
  for (const rel of [...d.modified, ...d.deleted]) {
    const full = join(dir, rel);
    await mkdir(dirname(full), { recursive: true });
    await writeFile(full, before.get(rel)!);
  }
  // Remove directories that only held created files (deepest first).
  const dirs = [...new Set(d.created.map((rel) => dirname(rel)).filter((p) => p !== '.'))]
    .sort((a, b) => b.split('/').length - a.split('/').length);
  for (const rel of dirs) {
    try {
      await rmdir(join(dir, rel));
    } catch {
      /* not empty or already gone — leave it */
    }
  }
}

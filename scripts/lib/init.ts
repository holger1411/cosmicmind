import { constants } from 'node:fs';
import { copyFile, lstat, mkdir, readdir, realpath, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { AGENT_CONTRACT } from './agent-contract-default.ts';
import { CONFIG_NAME, loadConfig } from './config.ts';
import { yamlString } from './frontmatter.ts';
import { regenerate } from './manifest.ts';

export type InitOptions = {
  dir: string;
  title?: string;
  subject?: string;
  /** Path of the running single-file CLI, copied into the new unit. */
  cliPath?: string;
  now?: () => string;
};

export type InitResult =
  | { status: 'created'; dir: string; files: string[] }
  | { status: 'conflict'; dir: string; existing: string[] };

const SUBJECT_TODO = 'TODO: say in one or two sentences what this wiki is about and who reads it.';

const scopeFile = (title: string, subject: string) => `---
title: ${yamlString(title)}
subject: ${yamlString(subject)}

# catalog    = one page per item, details stay on that page
# aggressive = every distinct idea gets its own page
granularity: aggressive

default_types:
  concept: concept
  person: entity
  tool: entity
  decision: concept
  howto: note
  overview: topic

spinoff_rules:
  - "Create a new page when something is linked from two or more places or needs its own sources."
  - "Otherwise extend the page that already covers it."

# Replace these examples. The more concrete they are, the fewer questions
# the agent has to ask.
in_scope:
  - "TODO: an example of what belongs here"
out_of_scope:
  - "TODO: an example of what does not"

# ask_user | drop | park_in_drafts
on_out_of_scope: ask_user

tag_namespace_hint: "Lowercase, singular, kebab-case. Two to four per page."
---

# Scope

The agent reads this file before anything else. Change it when the purpose
of the wiki changes; existing pages are not updated automatically.
`;

const logFile = (today: string) => `# Wiki operations log

Append-only. The agent adds an entry after every ingest, capture and lint.

## [${today}] init | wiki created
`;

const CONTRADICTIONS = `# Contradictions Ledger

Conflicts between sources and pages are parked here, never resolved by
silently overwriting a page. Resolving an entry is a human decision.
Resolved entries stay as a record.

## Entry format

\`\`\`
### <short title>
- **Pages involved:** [Page A](entities/a.md), [Page B](concepts/b.md)
- **Conflict:** <what each side claims, one line per side>
- **Status:** open | resolved
- **Resolution:** <if resolved: what was decided, and when>
\`\`\`

---
`;

const titleFromDir = (dir: string) =>
  basename(dir).replace(/[-_]+/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

/**
 * Create a ready-to-use headless wiki in one step. Everything a unit needs
 * comes out of the single-file CLI, so no clone or npm install is required.
 * Refuses if any file it would write already exists.
 */
export async function initUnit(opts: InitOptions): Promise<InitResult> {
  const dir = resolve(opts.dir);
  const today = (opts.now ?? (() => new Date().toISOString()))().slice(0, 10);
  const config = { mode: 'headless', paths: { wiki: 'wiki', raw: 'raw' }, site: { enabled: false } };
  const files: Record<string, string> = {
    [CONFIG_NAME]: `${JSON.stringify(config, null, 2)}\n`,
    'CLAUDE.md': AGENT_CONTRACT,
    'raw/inbox/.gitkeep': '',
    'raw/processed/.gitkeep': '',
    'wiki/_scope.md': scopeFile(opts.title ?? titleFromDir(dir), opts.subject ?? SUBJECT_TODO),
    'wiki/_contradictions.md': CONTRADICTIONS,
    'wiki/log.md': logFile(today),
  };

  // The CLI is copied too, unless it already runs from inside the new unit.
  const cliTarget = join(dir, 'cosmicmind.mjs');
  const real = (path: string) => realpath(path).catch(() => path);
  const copyCli = opts.cliPath !== undefined && (await real(opts.cliPath)) !== (await real(cliTarget));

  const existing: string[] = [];
  const kind = (path: string) => lstat(path).catch(() => null);
  for (const rel of [...Object.keys(files), ...(copyCli ? ['cosmicmind.mjs'] : [])]) {
    if (await kind(join(dir, rel))) existing.push(rel);
  }
  for (const rel of ['.', 'raw', 'raw/inbox', 'raw/processed', 'wiki']) {
    const found = await kind(join(dir, rel));
    if (found && !found.isDirectory() && !(rel === '.' && found.isSymbolicLink())) existing.push(`${rel} (not a folder)`);
  }
  // Never adopt a folder that already holds something else called wiki/.
  const wikiEntries = await readdir(join(dir, 'wiki')).catch(() => [] as string[]);
  if (wikiEntries.length && !existing.some((f) => f.startsWith('wiki/'))) existing.push('wiki/');
  if (existing.length) return { status: 'conflict', dir, existing };

  for (const [rel, content] of Object.entries(files)) {
    await mkdir(dirname(join(dir, rel)), { recursive: true });
    await writeFile(join(dir, rel), content, { flag: 'wx' });
  }
  const written = Object.keys(files);
  if (copyCli) {
    await copyFile(opts.cliPath!, cliTarget, constants.COPYFILE_EXCL);
    written.unshift('cosmicmind.mjs');
  }
  await regenerate(loadConfig(dir));
  return { status: 'created', dir, files: written };
}

import { readFile, writeFile, appendFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import type { CosmicConfig } from './config.ts';
import { redact, scan } from './secret-filter.ts';
import { parseTranscript, renderTranscript } from './transcript.ts';
import { snapshot, diffSnapshots, restore, type IgnoreFn } from './wiki-snapshot.ts';
import { collectPages, buildSidecars, writeSidecars } from './manifest.ts';
import { check } from './check.ts';
import { SENTINEL, sessionIdFromPath, aboveSentinelUnchanged, stampProvenance } from './capture-guards.ts';

export type RunAgent = (args: {
  contract: string;
  transcript: string;
  wikiDir: string;
  env: Record<string, string>;
}) => Promise<void>;

export type CaptureOptions = {
  transcriptPath: string;
  dryRun?: boolean;
  runAgent?: RunAgent;
  now?: () => string;
};

export type CaptureResult = {
  status: 'captured' | 'nothing' | 'skipped' | 'aborted';
  reason?: string;
  created: string[];
  appended: string[];
  guard?: 'containment' | 'sentinel' | 'secret' | 'provenance';
};

// Generated sidecars and binary assets are not part of the agent's domain.
const SIDECARS = new Set(['_manifest.json', '_backlinks.json', '_toc.json']);
const wikiIgnore: IgnoreFn = (rel) =>
  rel.split('/')[0] === 'assets' || SIDECARS.has(rel.split('/').pop()!);
// Containment: prune the unit's big/irrelevant trees; everything else
// outside wiki/ (e.g. raw/, root files) must stay untouched by the agent.
const OUTSIDE_PRUNE = new Set(['wiki', 'site', 'node_modules', '.git']);
const outsideIgnore: IgnoreFn = (rel) => OUTSIDE_PRUNE.has(rel.split('/')[0]);

export const DEFAULT_CONTRACT = `You are an autonomous CosmicMind capture agent.
Input: a REDACTED session transcript. Extract only CONFIRMED, STABLE project
knowledge that belongs in this wiki per wiki/_scope.md.
- First read wiki/_scope.md and wiki/_manifest.json (dedup against existing pages).
- Capture ONLY: architecture decisions, conventions, the WHY behind decisions,
  confirmed domain facts, stable gotchas.
- NEVER capture: secrets, credentials, PII, speculation, half-formed/unresolved
  ideas, transient chatter, anything out of scope. When in doubt, do not capture.
- New knowledge: create a new .md page under the right type folder, with
  frontmatter including title and type. Do NOT set captured/* fields — the tool
  stamps them.
- Existing page: append ONLY below a line containing exactly:
  ${SENTINEL}
  Never modify anything above that marker.
- Write ONLY inside the wiki/ directory.`;

async function loadContract(config: CosmicConfig): Promise<string> {
  try {
    return await readFile(join(config.configDir, 'capture-contract.md'), 'utf-8');
  } catch {
    return DEFAULT_CONTRACT;
  }
}

const AGENT_TIMEOUT_MS = 5 * 60 * 1000;

const defaultRunAgent: RunAgent = ({ contract, transcript, wikiDir, env }) =>
  new Promise<void>((resolve, reject) => {
    const prompt = `${contract}\n\n# Session transcript (redacted)\n\n${transcript}`;
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), AGENT_TIMEOUT_MS);
    const child = spawn('claude', ['-p'], {
      cwd: join(wikiDir, '..'),
      env: { ...process.env, ...env },
      stdio: ['pipe', 'inherit', 'inherit'],
      signal: ac.signal,
    });
    child.on('error', (err) => { clearTimeout(timer); reject(err); });
    child.on('close', (code) => { clearTimeout(timer); code === 0 ? resolve() : reject(new Error(`claude exited ${code}`)); });
    child.stdin.end(prompt);
  });

async function appendLog(config: CosmicConfig, entry: string): Promise<void> {
  await appendFile(join(config.wikiDir, 'log.md'), `\n${entry}\n`);
}

export async function capture(config: CosmicConfig, opts: CaptureOptions): Promise<CaptureResult> {
  const now = opts.now ?? (() => new Date().toISOString());
  const sessionId = sessionIdFromPath(opts.transcriptPath);
  const empty = { created: [] as string[], appended: [] as string[] };

  let raw: string;
  try {
    raw = await readFile(opts.transcriptPath, 'utf-8');
  } catch {
    return { status: 'skipped', reason: 'transcript unreadable', ...empty };
  }
  const turns = parseTranscript(raw);
  if (turns.length === 0) return { status: 'skipped', reason: 'empty transcript', ...empty };

  const { text: redacted } = redact(renderTranscript(turns));
  if (opts.dryRun) return { status: 'nothing', reason: 'dry-run', ...empty };

  const before = await snapshot(config.wikiDir, wikiIgnore);
  const outsideBefore = await snapshot(config.configDir, outsideIgnore);

  const runAgent = opts.runAgent ?? defaultRunAgent;
  try {
    await runAgent({ contract: await loadContract(config), transcript: redacted, wikiDir: config.wikiDir, env: { COSMICMIND_CAPTURE: '1' } });
  } catch (err) {
    await restore(before, config.wikiDir, wikiIgnore);
    return { status: 'skipped', reason: `agent failed: ${err instanceof Error ? err.message : String(err)}`, ...empty };
  }

  // Guard 0: containment.
  const outsideDiff = diffSnapshots(outsideBefore, await snapshot(config.configDir, outsideIgnore));
  if (outsideDiff.created.length || outsideDiff.modified.length) {
    await restore(outsideBefore, config.configDir, outsideIgnore);
    await restore(before, config.wikiDir, wikiIgnore);
    return abort('containment', `wrote outside wiki/: ${[...outsideDiff.created, ...outsideDiff.modified].join(', ')}`);
  }

  const d = diffSnapshots(before, await snapshot(config.wikiDir, wikiIgnore));
  if (d.created.length === 0 && d.modified.length === 0) return { status: 'nothing', ...empty };

  // Guard 1: human-content protection on modified pages.
  for (const rel of d.modified) {
    const after = await readFile(join(config.wikiDir, rel), 'utf-8');
    if (!aboveSentinelUnchanged(before.get(rel)!, after)) {
      await restore(before, config.wikiDir, wikiIgnore);
      return abort('sentinel', `human content modified in ${rel}`);
    }
  }

  // Guard 2: secret re-scan on every changed file.
  for (const rel of [...d.created, ...d.modified]) {
    const content = await readFile(join(config.wikiDir, rel), 'utf-8');
    if (scan(content).length > 0) {
      await restore(before, config.wikiDir, wikiIgnore);
      return abort('secret', `secret detected in ${rel}`);
    }
  }

  // Guard 3: provenance stamp on new pages.
  const capturedAt = now();
  for (const rel of d.created) {
    const file = join(config.wikiDir, rel);
    const stamped = stampProvenance(await readFile(file, 'utf-8'), capturedAt, sessionId);
    if (stamped === null) {
      await restore(before, config.wikiDir, wikiIgnore);
      return abort('provenance', `new page ${rel} lacks required frontmatter`);
    }
    await writeFile(file, stamped);
  }

  // Success: regenerate sidecars, run a non-blocking check, append the log.
  await writeSidecars(config, buildSidecars(await collectPages(config), config));
  const report = await check(config);
  const checkLine = report.warnings.length ? report.warnings.join('; ') : '0 issues';
  await appendLog(config,
    `## [${capturedAt.slice(0, 10)}] capture | session ${sessionId}\n` +
    (d.created.length ? `- New: ${d.created.join(', ')}\n` : '') +
    (d.modified.length ? `- Appended: ${d.modified.join(', ')}\n` : '') +
    `- check: ${checkLine}`);

  return { status: 'captured', created: d.created, appended: d.modified };

  function abort(guard: CaptureResult['guard'], reason: string): CaptureResult {
    return { status: 'aborted', guard, reason, ...empty };
  }
}

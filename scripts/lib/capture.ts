import { readFile, writeFile, appendFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import type { CosmicConfig } from './config.ts';
import { redact, scan } from './secret-filter.ts';
import { parseTranscript, renderTranscript } from './transcript.ts';
import { snapshot, diffSnapshots, restore, type IgnoreFn } from './wiki-snapshot.ts';
import { collectPages, buildSidecars, writeSidecars } from './manifest.ts';
import { check } from './check.ts';
import {
  SENTINEL,
  sessionIdFromPath,
  aboveSentinelUnchanged,
  stampProvenance,
  ensureMinimalFrontmatter,
} from './capture-guards.ts';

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
  status: 'captured' | 'nothing' | 'skipped';
  reason?: string;
  created: string[];
  appended: string[];
  /**
   * Non-fatal things that were handled best-effort during the run: secrets
   * redacted in a page, a page reverted to protect human prose, frontmatter
   * synthesised, stray out-of-wiki writes cleaned up, the agent erroring.
   */
  warnings: string[];
};

// Containment: the agent should only write inside the wiki. The wiki dir is
// checked separately, so prune it (and big/irrelevant trees) from the
// "outside" snapshot. Derived from config so a renamed wiki path (e.g.
// "knowledge") works exactly like the default "wiki".
function makeOutsideIgnore(config: CosmicConfig): IgnoreFn {
  const prune = new Set([config.paths.wiki, 'site', 'node_modules', '.git']);
  return (rel) => prune.has(rel.split('/')[0]);
}

// The fallback contract is generated from capture-contract.md at build time
// (npm run build:cli) so the file and the in-code default can never drift.
import { DEFAULT_CONTRACT } from './capture-contract-default.ts';
export { DEFAULT_CONTRACT };

async function loadContract(config: CosmicConfig): Promise<string> {
  try {
    return await readFile(join(config.configDir, 'capture-contract.md'), 'utf-8');
  } catch {
    return DEFAULT_CONTRACT;
  }
}

const AGENT_TIMEOUT_MS = 15 * 60 * 1000;

const defaultRunAgent: RunAgent = ({ contract, transcript, wikiDir, env }) =>
  new Promise<void>((resolve, reject) => {
    const prompt = `${contract}\n\n# Session transcript (redacted)\n\n${transcript}`;
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), AGENT_TIMEOUT_MS);
    // -p: headless. --permission-mode acceptEdits: let the agent write pages
    // without interactive prompts (the secret/sentinel handling below is the
    // safety net). --strict-mcp-config + empty config: do NOT boot the host
    // project's MCP servers — the agent only needs to write files, and booting
    // a fleet of servers wastes startup time and context.
    const child = spawn(
      'claude',
      ['-p', '--permission-mode', 'acceptEdits', '--strict-mcp-config', '--mcp-config', '{"mcpServers":{}}'],
      {
        cwd: join(wikiDir, '..'),
        env: { ...process.env, ...env },
        stdio: ['pipe', 'inherit', 'inherit'],
        signal: ac.signal,
      },
    );
    child.on('error', (err) => { clearTimeout(timer); reject(err); });
    child.on('close', (code) => { clearTimeout(timer); code === 0 ? resolve() : reject(new Error(`claude exited ${code}`)); });
    child.stdin.end(prompt);
  });

async function appendLog(config: CosmicConfig, entry: string): Promise<void> {
  await appendFile(join(config.wikiDir, 'log.md'), `\n${entry}\n`);
}

/** Redact any secrets found in a page in place; record a warning if it did. */
function redactInPlace(text: string, rel: string, warnings: string[]): string {
  const hits = scan(text);
  if (hits.length === 0) return text;
  const kinds = [...new Set(hits.map((h) => h.name))].join(', ');
  warnings.push(`redacted secret(s) in ${rel}: ${kinds}`);
  return redact(text).text;
}

/**
 * Capture knowledge from a transcript into the wiki — best-effort.
 *
 * Philosophy: a small problem must never throw away good work. The ONLY hard
 * rule is that secrets must not land in the wiki — and even then we redact the
 * offending value in place rather than discarding the page. Everything else is
 * handled non-destructively and reported via `warnings`:
 *   - writes outside wiki/    -> cleaned up, wiki kept
 *   - human prose changed     -> just that page reverted, others kept
 *   - missing frontmatter     -> synthesised from path, page kept
 *   - macOS cruft (.DS_Store) -> ignored by the snapshot walker
 */
export async function capture(config: CosmicConfig, opts: CaptureOptions): Promise<CaptureResult> {
  const now = opts.now ?? (() => new Date().toISOString());
  let sessionId = sessionIdFromPath(opts.transcriptPath);
  if (scan(sessionId).length > 0) sessionId = 'redacted-session';
  const warnings: string[] = [];
  const empty = { created: [] as string[], appended: [] as string[], warnings };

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

  const outsideIgnore = makeOutsideIgnore(config);
  const before = await snapshot(config.wikiDir);
  const outsideBefore = await snapshot(config.configDir, outsideIgnore);

  const runAgent = opts.runAgent ?? defaultRunAgent;
  let agentError: string | null = null;
  try {
    await runAgent({ contract: await loadContract(config), transcript: redacted, wikiDir: config.wikiDir, env: { COSMICMIND_CAPTURE: '1' } });
  } catch (err) {
    // Non-fatal: keep whatever the agent managed to write before failing.
    agentError = err instanceof Error ? err.message : String(err);
    warnings.push(`agent error (kept whatever was written): ${agentError}`);
  }

  // Containment (non-fatal): clean up any stray writes OUTSIDE the wiki — this
  // also removes any secret that landed there — and warn. The wiki is NEVER
  // rolled back over this.
  const outsideDiff = diffSnapshots(outsideBefore, await snapshot(config.configDir, outsideIgnore));
  const stray = [...outsideDiff.created, ...outsideDiff.modified];
  if (stray.length) {
    await restore(outsideBefore, config.configDir, outsideIgnore);
    warnings.push(`cleaned up writes outside wiki/: ${stray.join(', ')}`);
  }

  const d = diffSnapshots(before, await snapshot(config.wikiDir));
  if (d.created.length === 0 && d.modified.length === 0) {
    return agentError
      ? { status: 'skipped', reason: `agent failed: ${agentError}`, ...empty }
      : { status: 'nothing', ...empty };
  }

  const created: string[] = [];
  const appended: string[] = [];
  const capturedAt = now();

  // Modified existing pages: protect human prose (revert just that page),
  // otherwise redact any secret in the appended part and keep.
  for (const rel of d.modified) {
    const file = join(config.wikiDir, rel);
    const after = await readFile(file, 'utf-8');
    if (!aboveSentinelUnchanged(before.get(rel)!, after)) {
      await writeFile(file, before.get(rel)!);
      warnings.push(`reverted ${rel}: agent changed human content above the ${SENTINEL} marker`);
      continue;
    }
    const cleaned = redactInPlace(after, rel, warnings);
    if (cleaned !== after) await writeFile(file, cleaned);
    appended.push(rel);
  }

  // New pages: redact secrets, ensure frontmatter, stamp provenance, keep.
  for (const rel of d.created) {
    const file = join(config.wikiDir, rel);
    let content = redactInPlace(await readFile(file, 'utf-8'), rel, warnings);
    if (rel.endsWith('.md')) {
      let stamped = stampProvenance(content, capturedAt, sessionId);
      if (stamped === null) {
        content = ensureMinimalFrontmatter(content, rel);
        warnings.push(`added minimal frontmatter to ${rel}`);
        stamped = stampProvenance(content, capturedAt, sessionId);
      }
      content = stamped ?? content;
    }
    await writeFile(file, content);
    created.push(rel);
  }

  if (created.length === 0 && appended.length === 0) {
    // Everything the agent did was reverted (e.g. only a sentinel violation).
    return { status: 'nothing', created, appended, warnings };
  }

  // Regenerate sidecars, run a non-blocking check, append the log.
  await writeSidecars(config, buildSidecars(await collectPages(config), config));
  const report = await check(config);
  const checkLine = report.warnings.length ? report.warnings.join('; ') : '0 issues';
  await appendLog(config,
    `## [${capturedAt.slice(0, 10)}] capture | session ${sessionId}\n` +
    (created.length ? `- New: ${created.join(', ')}\n` : '') +
    (appended.length ? `- Appended: ${appended.join(', ')}\n` : '') +
    (warnings.length ? `- Warnings: ${warnings.length}\n` : '') +
    `- check: ${checkLine}`);

  return { status: 'captured', created, appended, warnings };
}

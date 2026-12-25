import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { appendFile, lstat, mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { basename, dirname, join, sep } from 'node:path';
import type { CosmicConfig } from './config.ts';
import { redact, scan, secretKinds } from './secret-filter.ts';
import { parseTranscript, renderTranscript } from './transcript.ts';
import { createStaging, readChanges, readPages } from './staging.ts';
import { buildSidecars, collectPages, regenerate } from './manifest.ts';
import { check } from './check.ts';
import { messageOf, readText } from './text.ts';
import {
  SENTINEL,
  appendCaptured,
  appendedText,
  ensureMinimalFrontmatter,
  sessionIdFromPath,
  stampProvenance,
} from './capture-guards.ts';

export type RunAgent = (args: {
  contract: string;
  transcript: string;
  /** Copy of the wiki the agent may write to. The real one is not exposed. */
  wikiDir: string;
  env: Record<string, string>;
}) => Promise<void>;

export type CaptureOptions = {
  transcriptPath: string;
  dryRun?: boolean;
  /** Capture a transcript even if the log says it was captured before. */
  force?: boolean;
  runAgent?: RunAgent;
  now?: () => string;
};

export type CaptureResult = {
  status: 'captured' | 'nothing' | 'skipped';
  reason?: string;
  sessionId: string;
  created: string[];
  appended: string[];
  /**
   * Non-fatal things that were handled during the run: secrets redacted, an
   * edit that was not applied, frontmatter synthesised, the agent erroring.
   */
  warnings: string[];
};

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

/**
 * -p                       headless
 * --tools                  file tools only: no shell, no network. The
 *                          transcript is untrusted text and may try to steer
 *                          the agent.
 * --permission-mode        may edit inside its working directory (the staging
 *                          copy) without prompting; anything else is refused
 * --setting-sources        load no user or project settings, so neither an
 *                          allow-rule nor a hook of the host applies here
 * --strict-mcp-config      boot none of the host's MCP servers
 * --no-session-persistence leave no second transcript behind
 */
const AGENT_ARGS = [
  '-p',
  '--tools', 'Read,Write,Edit,Glob,Grep',
  '--permission-mode', 'acceptEdits',
  '--setting-sources', '',
  '--strict-mcp-config', '--mcp-config', '{"mcpServers":{}}',
  '--no-session-persistence',
];

const defaultRunAgent: RunAgent = ({ contract, transcript, wikiDir, env }) =>
  new Promise<void>((resolve, reject) => {
    const prompt = `${contract}\n\n# Session transcript (redacted)\n\n${transcript}`;
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), AGENT_TIMEOUT_MS);
    const child = spawn('claude', AGENT_ARGS, {
      cwd: dirname(wikiDir),
      env: { ...process.env, ...env },
      stdio: ['pipe', 'inherit', 'inherit'],
      signal: ac.signal,
    });
    child.on('error', (err: NodeJS.ErrnoException) => {
      clearTimeout(timer);
      if (err.code === 'ENOENT') reject(new Error('the `claude` command was not found; capture needs Claude Code (https://claude.com/claude-code)'));
      else if (err.name === 'AbortError') reject(new Error(`claude did not finish within ${AGENT_TIMEOUT_MS / 60_000} minutes`));
      else reject(err);
    });
    child.on('close', (code) => { clearTimeout(timer); code === 0 ? resolve() : reject(new Error(`claude exited ${code}`)); });
    child.stdin.on('error', () => {}); // the agent quit early; 'close' reports it
    child.stdin.end(prompt);
  });

async function readLog(config: CosmicConfig): Promise<string> {
  try {
    return await readFile(join(config.wikiDir, 'log.md'), 'utf-8');
  } catch {
    return '';
  }
}

async function readOrNull(file: string): Promise<string | null> {
  try {
    return await readFile(file, 'utf-8');
  } catch {
    return null;
  }
}

/** Redact any secrets in agent-written text; record a warning if there were any. */
function clean(text: string, rel: string, warnings: string[]): string {
  const { text: out, hits } = redact(text);
  if (hits.length) warnings.push(`redacted secret(s) in ${rel}: ${secretKinds(hits)}`);
  return out;
}

// Overwrite an existing file, but never through a symlink put there meanwhile.
const REWRITE = (constants.O_WRONLY | constants.O_TRUNC | (constants.O_NOFOLLOW ?? 0)) as unknown as string;

/** False if a symlink on the way to `file` leads out of the wiki. */
async function staysInside(wikiDir: string, file: string): Promise<boolean> {
  const root = await realpath(wikiDir);
  for (let dir = dirname(file); ; dir = dirname(dir)) {
    const real = await realpath(dir).catch(() => null);
    if (real !== null) return real === root || real.startsWith(root + sep);
    if (dir === dirname(dir)) return false;
  }
}

/** May the agent add this file? Pages only: no log, scope, ledger or sidecars. */
function isPagePath(rel: string): boolean {
  return rel !== 'log.md' && !rel.startsWith('assets/') && !rel.split('/').some((seg) => /^[_.]/.test(seg));
}

/**
 * Would a coding agent load this file as instructions, just for its name?
 * They look in every folder, and macOS ignores case (also of letters like the
 * long s). A transcript must never get to write such a file.
 */
function isInstructionFile(rel: string): boolean {
  const name = basename(rel).normalize('NFKC').replace(/\p{Cf}/gu, '').toLowerCase();
  return /^(?:claude(?:\.local)?|agents?(?:\.override)?|gemini|qwen|warp|crush)\.md$/.test(name);
}

/**
 * Where a new page may go. The list of instruction files above can never be
 * complete, so this says what is allowed: the page folders, kebab-case names.
 */
const NEW_PAGE = /^(?:entities|concepts|topics|notes)\/(?:[\p{Ll}\p{M}\p{N}_-]+\/)*[\p{Ll}\p{M}\p{N}_-]+\.md$/u;

/**
 * Capture knowledge from a transcript into the wiki.
 *
 * The agent never touches the real wiki. It works in a temporary copy, and
 * this function applies what it can prove to be an addition:
 *   - a new Markdown page  -> stamped `captured: auto`, `publish: false`
 *   - text at the end of an existing page -> added below the capture marker
 * Everything else the agent did (rewrites, deletions, other files) stays in
 * the copy and is reported in `warnings`. Each page is judged on its own, so
 * one bad edit does not cost the good ones, and edits a human makes to the
 * real wiki while the agent runs are kept.
 */
export async function capture(config: CosmicConfig, opts: CaptureOptions): Promise<CaptureResult> {
  const now = opts.now ?? (() => new Date().toISOString());
  let sessionId = sessionIdFromPath(opts.transcriptPath);
  if (scan(sessionId).length > 0) sessionId = 'redacted-session';
  const warnings: string[] = [];
  const empty = { sessionId, created: [] as string[], appended: [] as string[], warnings };

  // An agent spawned by capture must not start another capture (for example
  // through a session hook in the host project).
  if (process.env.COSMICMIND_CAPTURE) return { status: 'skipped', reason: 'already inside a capture run', ...empty };

  const raw = await readOrNull(opts.transcriptPath);
  if (raw === null) return { status: 'skipped', reason: 'transcript unreadable', ...empty };
  const turns = parseTranscript(raw);
  if (turns.length === 0) return { status: 'skipped', reason: 'empty transcript', ...empty };

  const digest = createHash('sha256').update(raw).digest('hex').slice(0, 16);
  if (!opts.force && (await readLog(config)).includes(`sha256:${digest}`)) {
    return { status: 'nothing', reason: 'this transcript was captured before; use --force to repeat', ...empty };
  }

  const { text: transcript, hits } = redact(renderTranscript(turns));
  if (opts.dryRun) {
    const redactions = hits.length ? `${hits.length} redaction(s): ${secretKinds(hits)}` : 'no secrets detected';
    return {
      status: 'nothing',
      reason: `dry-run: would send ${turns.length} turn(s), ${transcript.length} characters, ${redactions}`,
      ...empty,
    };
  }

  if (hits.length) warnings.push(`redacted ${hits.length} secret(s) in the transcript: ${secretKinds(hits)}`);

  // Give the agent fresh sidecars, computed in memory: the real ones may be stale.
  const before = await readPages(config.wikiDir);
  const sidecars = buildSidecars(await collectPages(config), config);
  const staged = new Map(before);
  staged.set('_manifest.json', JSON.stringify(sidecars.manifest, null, 2));
  staged.set('_toc.json', JSON.stringify(sidecars.toc, null, 2));

  const staging = await createStaging(staged);
  let agentError: string | null = null;
  const created: string[] = [];
  const appended: string[] = [];
  const capturedAt = now();
  try {
    try {
      await (opts.runAgent ?? defaultRunAgent)({
        contract: await loadContract(config),
        transcript,
        wikiDir: staging.wikiDir,
        env: { COSMICMIND_CAPTURE: '1' },
      });
    } catch (err) {
      // Non-fatal: keep whatever the agent managed to write before failing.
      agentError = redact(messageOf(err)).text;
      warnings.push(`agent error (kept whatever was written): ${agentError}`);
    }

    const changes = await readChanges(staging, staged);
    const ignored = (what: string, list: string[]) => {
      if (list.length) warnings.push(`ignored ${what}: ${redact(list.join(', ')).text}`);
    };
    ignored('deletions', changes.deleted);
    ignored('files that are not Markdown pages', changes.other);
    ignored('writes outside wiki/', changes.outside);

    /** Apply one change to the real wiki, or say why not. */
    const apply = async (rel: string): Promise<void> => {
      if (!isPagePath(rel)) {
        warnings.push(`ignored ${rel}: capture may only add wiki pages`);
        return;
      }
      if (isInstructionFile(rel)) {
        warnings.push(`ignored ${rel}: coding agents load a file with this name as instructions`);
        return;
      }
      const file = join(config.wikiDir, rel);
      if (!(await staysInside(config.wikiDir, file))) {
        warnings.push(`ignored ${rel}: its folder is a link that leads out of the wiki`);
        return;
      }
      if ((await lstat(file).catch(() => null))?.isSymbolicLink()) {
        warnings.push(`ignored ${rel}: the page is a link to another file`);
        return;
      }
      const current = await readText(file).catch((err: NodeJS.ErrnoException) => {
        if (err.code === 'ENOENT') return null;
        throw err;
      });
      const after = changes.text.get(rel)!;

      if (before.has(rel)) {
        const added = appendedText(before.get(rel)!, after);
        if (added === null) {
          warnings.push(`reverted ${rel}: agent changed existing content instead of adding below ${SENTINEL}`);
        } else if (current === null) {
          warnings.push(`ignored ${rel}: the page was removed while the agent was running`);
        } else if (added && added !== SENTINEL) {
          await writeFile(file, appendCaptured(current, clean(added, rel, warnings)), { flag: REWRITE });
          appended.push(rel);
        }
        return;
      }

      if (!NEW_PAGE.test(rel)) {
        warnings.push(`ignored ${rel}: new pages go into entities/, concepts/, topics/ or notes/, named in kebab-case`);
        return;
      }
      if (current !== null) {
        warnings.push(`ignored ${rel}: a page with this name appeared while the agent was running`);
        return;
      }
      const content = clean(after, rel, warnings);
      let stamped = stampProvenance(content, capturedAt, sessionId);
      if (stamped === null) {
        warnings.push(`added minimal frontmatter to ${rel}`);
        stamped =
          stampProvenance(ensureMinimalFrontmatter(content, rel), capturedAt, sessionId) ??
          stampProvenance(ensureMinimalFrontmatter(content, rel, true), capturedAt, sessionId);
      }
      if (stamped === null) throw new Error('its frontmatter could not be repaired');
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, stamped, { flag: 'wx' });
      created.push(rel);
    };

    for (const rel of [...changes.modified, ...changes.created]) {
      if (scan(rel).length) {
        warnings.push('ignored a page whose file name looks like a secret');
        continue;
      }
      // Each page on its own: one that cannot be written costs only itself.
      await apply(rel).catch((err) => warnings.push(`could not write ${rel}: ${messageOf(err)}`));
    }
  } finally {
    await staging.dispose();
  }

  const result = { sessionId, created, appended, warnings };
  if (created.length === 0 && appended.length === 0) {
    return agentError
      ? { status: 'skipped', reason: `agent failed: ${agentError}`, ...result }
      : { status: 'nothing', ...result };
  }

  await regenerate(config);
  const report = await check(config);
  const findings = [...report.errors, ...report.warnings];
  await appendFile(
    join(config.wikiDir, 'log.md'),
    `\n## [${capturedAt.slice(0, 10)}] capture | session ${sessionId}\n` +
      `- Transcript: sha256:${digest}\n` +
      (created.length ? `- New: ${created.join(', ')}\n` : '') +
      (appended.length ? `- Appended: ${appended.join(', ')}\n` : '') +
      (warnings.length ? `- Warnings: ${warnings.length}\n` : '') +
      `- check: ${findings.length ? findings.join('; ') : '0 issues'}\n`,
  );
  return { status: 'captured', ...result };
}

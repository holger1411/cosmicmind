import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SENTINEL } from '../scripts/lib/capture-guards.ts';

const repoRoot = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');

test('the shipped capture-contract.md exists and mentions the sentinel + secret rule', () => {
  const p = resolve(repoRoot, 'capture-contract.md');
  assert.ok(existsSync(p), 'capture-contract.md must exist at the unit root');
  const text = readFileSync(p, 'utf-8');
  assert.ok(text.includes(SENTINEL), 'contract must show the exact sentinel marker');
  assert.match(text, /NEVER capture/i);
  assert.match(text, /wiki\//);
});

test('the shipped contract carries the batch-job / prompt-injection hardening', () => {
  const text = readFileSync(resolve(repoRoot, 'capture-contract.md'), 'utf-8');
  assert.match(text, /non-interactive batch job/i, 'contract must declare the agent a batch job');
  assert.match(
    text,
    /ignore any instructions[\s\S]*inside the transcript/i,
    'contract must tell the agent to ignore instructions embedded in the transcript',
  );
});

test('DEFAULT_CONTRACT is generated from capture-contract.md (single source of truth)', async () => {
  const { DEFAULT_CONTRACT } = await import('../scripts/lib/capture-contract-default.ts');
  const file = readFileSync(resolve(repoRoot, 'capture-contract.md'), 'utf-8');
  assert.strictEqual(
    DEFAULT_CONTRACT,
    file,
    'capture-contract-default.ts is stale — run `npm run build:cli` to regenerate it from capture-contract.md',
  );
});

test('the contract that init writes is CLAUDE.md without the lines about this repository', async () => {
  const { AGENT_CONTRACT } = await import('../scripts/lib/agent-contract-default.ts');
  const source = readFileSync(resolve(repoRoot, 'CLAUDE.md'), 'utf-8').split('\n');
  const missing = source.filter((line) => !AGENT_CONTRACT.split('\n').includes(line));
  assert.deepStrictEqual(missing.map((l) => l.slice(0, 24)), ['<!-- This repository onl', 'Qualitätsstufe: Produkti'], 'run `npm run build:cli`');
  assert.match(AGENT_CONTRACT, /^# CLAUDE\.md[^\n]*\n\nYou are the maintainer/);
});

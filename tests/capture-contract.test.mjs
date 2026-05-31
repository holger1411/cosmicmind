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

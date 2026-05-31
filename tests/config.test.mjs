import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig, findConfigPath } from '../scripts/lib/config.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const fixtureRoot = resolve(here, 'fixtures/minimal');

test('findConfigPath walks up from a nested dir', () => {
  const nested = join(fixtureRoot, 'wiki');
  assert.equal(findConfigPath(nested), join(fixtureRoot, 'cosmicmind.config.json'));
});

test('findConfigPath throws when no config exists', () => {
  assert.throws(() => findConfigPath('/'), /Could not find cosmicmind.config.json/);
});

test('loadConfig resolves absolute content dirs relative to the config file', () => {
  const cfg = loadConfig(fixtureRoot);
  assert.equal(cfg.mode, 'headless');
  assert.equal(cfg.site.enabled, false);
  assert.equal(cfg.wikiDir, join(fixtureRoot, 'wiki'));
  assert.equal(cfg.rawDir, join(fixtureRoot, 'raw'));
  assert.equal(cfg.configDir, fixtureRoot);
});

test('loadConfig defaults missing fields to headless/wiki/raw', () => {
  const cfg = loadConfig(resolve(here, 'fixtures/empty'));
  assert.equal(cfg.mode, 'headless');
  assert.equal(cfg.paths.wiki, 'wiki');
  assert.equal(cfg.paths.raw, 'raw');
  assert.equal(cfg.site.enabled, false);
});

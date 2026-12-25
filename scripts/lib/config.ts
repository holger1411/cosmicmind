import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

export type Mode = 'headless' | 'site';

export type CosmicConfig = {
  mode: Mode;
  paths: { wiki: string; raw: string };
  site: { enabled: boolean; url?: string };
  // Derived absolute locations:
  configPath: string;
  configDir: string;
  wikiDir: string;
  rawDir: string;
};

export const CONFIG_NAME = 'cosmicmind.config.json';
export const SITE_URL_PLACEHOLDER = 'https://your-wiki.example.com';

/** Walk up from startDir until cosmicmind.config.json is found. Throws if none. */
export function findConfigPath(startDir: string): string {
  let dir = resolve(startDir);
  for (;;) {
    const candidate = join(dir, CONFIG_NAME);
    if (existsSync(candidate)) return candidate;
    const parent = dirname(dir);
    if (parent === dir) {
      throw new Error(
        `Could not find ${CONFIG_NAME} in ${startDir} or any parent directory. ` +
          `Create a wiki with: node cosmicmind.mjs init docs-wiki`,
      );
    }
    dir = parent;
  }
}

/** The config as written, for reading it or changing single values in it. */
export function readConfigFile(configPath: string): Record<string, any> {
  const raw = JSON.parse(readFileSync(configPath, 'utf-8').replace(/^\uFEFF/, ''));
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('expected a JSON object');
  return raw;
}

export function loadConfig(startDir: string = process.cwd()): CosmicConfig {
  const configPath = findConfigPath(startDir);
  let raw: Partial<{
    mode: string;
    paths: { wiki?: string; raw?: string };
    site: { enabled?: boolean; url?: string };
  }>;
  try {
    raw = readConfigFile(configPath);
  } catch (err) {
    throw new Error(
      `Failed to parse ${configPath}: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  const configDir = dirname(configPath);

  if (raw.mode !== undefined && raw.mode !== 'site' && raw.mode !== 'headless') {
    throw new Error(`${configPath}: mode must be "headless" or "site", not ${JSON.stringify(raw.mode)}.`);
  }
  const mode: Mode = raw.mode ?? 'headless';
  const wikiRel = raw.paths?.wiki ?? 'wiki';
  const rawRel = raw.paths?.raw ?? 'raw';

  return {
    mode,
    paths: { wiki: wikiRel, raw: rawRel },
    // `mode` is the only switch. `enabled` mirrors it so that a config where
    // the two disagree cannot half-enable the site.
    site: { enabled: mode === 'site', ...(raw.site?.url ? { url: raw.site.url } : {}) },
    configPath,
    configDir,
    wikiDir: join(configDir, wikiRel),
    rawDir: join(configDir, rawRel),
  };
}

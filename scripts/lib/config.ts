import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

export type Mode = 'headless' | 'site';

export type CosmicConfig = {
  mode: Mode;
  paths: { wiki: string; raw: string };
  site: { enabled: boolean };
  // Derived absolute locations:
  configPath: string;
  configDir: string;
  wikiDir: string;
  rawDir: string;
};

const CONFIG_NAME = 'cosmicmind.config.json';

/** Walk up from startDir until cosmicmind.config.json is found. Throws if none. */
export function findConfigPath(startDir: string): string {
  let dir = resolve(startDir);
  for (;;) {
    const candidate = join(dir, CONFIG_NAME);
    if (existsSync(candidate)) return candidate;
    const parent = dirname(dir);
    if (parent === dir) {
      throw new Error(
        `Could not find ${CONFIG_NAME} in ${startDir} or any parent directory.`,
      );
    }
    dir = parent;
  }
}

export function loadConfig(startDir: string = process.cwd()): CosmicConfig {
  const configPath = findConfigPath(startDir);
  let raw: Partial<{
    mode: string;
    paths: { wiki?: string; raw?: string };
    site: { enabled?: boolean };
  }>;
  try {
    raw = JSON.parse(readFileSync(configPath, 'utf-8'));
  } catch (err) {
    throw new Error(
      `Failed to parse ${configPath}: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  const configDir = dirname(configPath);

  const mode: Mode = raw.mode === 'site' ? 'site' : 'headless';
  const wikiRel = raw.paths?.wiki ?? 'wiki';
  const rawRel = raw.paths?.raw ?? 'raw';

  return {
    mode,
    paths: { wiki: wikiRel, raw: rawRel },
    site: { enabled: raw.site?.enabled === true },
    configPath,
    configDir,
    wikiDir: join(configDir, wikiRel),
    rawDir: join(configDir, rawRel),
  };
}

// Where the wiki is and where the site will be served, read from the unit's
// cosmicmind.config.json. The single place the site learns about either.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const unitDir = fileURLToPath(new URL('..', import.meta.url));
const config = JSON.parse(readFileSync(join(unitDir, 'cosmicmind.config.json'), 'utf-8'));

export const wikiDir = join(unitDir, config.paths?.wiki ?? 'wiki');

const vercelHost = process.env.VERCEL_PROJECT_PRODUCTION_URL;
export const siteUrl =
  process.env.SITE_URL ??
  config.site?.url ??
  (vercelHost ? `https://${vercelHost}` : 'https://your-wiki.example.com');

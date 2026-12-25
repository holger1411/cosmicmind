import { stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { readConfigFile, type CosmicConfig } from './config.ts';
import { pageId, regenerate, walkMarkdownFiles } from './manifest.ts';
import { check, type CheckReport } from './check.ts';
import { parseFrontmatter } from './frontmatter.ts';
import { UNSAFE_FLAG, holdReasons, setFrontmatterPublish } from './publish.ts';
import { messageOf, readText } from './text.ts';

export type AddSiteResult = {
  alreadyEnabled: boolean;
  /** Page ids whose publish flag was (or would be) switched on. */
  published: string[];
  /** Page ids that carried `publish: true` already and become public with the switch. */
  alreadyPublic: string[];
  /** Pages kept as drafts, and why. One that was marked public is reset. */
  held: Array<{ id: string; reasons: string[] }>;
  report: CheckReport;
  depsHint: string[];
};

export type AddSiteOptions = {
  write: boolean;
  /** Only switch the mode; publish no further page. */
  keepDrafts?: boolean;
};

export async function addSite(config: CosmicConfig, opts: AddSiteOptions): Promise<AddSiteResult> {
  const depsHint = ['npm --prefix site install', 'npm --prefix site run dev'];
  if (config.mode === 'site') {
    return { alreadyEnabled: true, published: [], alreadyPublic: [], held: [], report: await check(config), depsHint };
  }

  // Refuse before changing anything if there is no renderer to switch on.
  try {
    await stat(join(config.configDir, 'site', 'package.json'));
  } catch {
    throw new Error(
      `add-site: there is no site/ folder in ${config.configDir}, so there is nothing to render the wiki with. ` +
        'Copy it from the CosmicMind repository (https://github.com/holger1411/cosmicmind, folder `site`) and run this again.',
    );
  }

  // 1. Decide for every page before writing any, so a problem changes nothing.
  //    A page that has to wait for a human is a draft, whatever its flag said.
  const published: string[] = [];
  const alreadyPublic: string[] = [];
  const held: AddSiteResult['held'] = [];
  const writes: Array<[file: string, text: string]> = [];
  for (const file of await walkMarkdownFiles(config.wikiDir)) {
    const id = pageId(config, file);
    let text: string;
    try {
      text = await readText(file);
    } catch (err) {
      throw new Error(`add-site: ${id}.md ${messageOf(err)}. Nothing was changed.`);
    }
    const wasPublic = parseFrontmatter(text).data.publish === true;
    const reasons = holdReasons(text);
    if (opts.keepDrafts && !wasPublic) continue;
    const next = setFrontmatterPublish(text);
    if (!reasons.length && next === null) reasons.push(UNSAFE_FLAG);
    if (reasons.length) {
      held.push({ id, reasons });
      if (!wasPublic) continue;
      const draft = setFrontmatterPublish(text, false);
      if (draft === null) throw new Error(`add-site: ${id}.md has to stay a draft, but ${UNSAFE_FLAG}. Nothing was changed.`);
      writes.push([file, draft]);
    } else if (wasPublic) {
      alreadyPublic.push(id);
    } else {
      published.push(id);
      writes.push([file, next!]);
    }
  }
  if (opts.write) for (const [file, text] of writes) await writeFile(file, text);

  // 2. Switch the mode last, so an interrupted run leaves a headless wiki.
  const siteConfig: CosmicConfig = { ...config, mode: 'site', site: { ...config.site, enabled: true } };
  if (opts.write) {
    const rawCfg = readConfigFile(config.configPath);
    rawCfg.mode = 'site';
    rawCfg.site = { ...(rawCfg.site ?? {}), enabled: true };
    await writeFile(config.configPath, `${JSON.stringify(rawCfg, null, 2)}\n`);
    await regenerate(siteConfig);
  }

  // 3. Health check against the now-site-mode config. It does not block.
  return { alreadyEnabled: false, published: published.sort(), alreadyPublic: alreadyPublic.sort(), held, report: await check(siteConfig), depsHint };
}

import { unified } from '@astrojs/markdown-remark';
import { defineConfig } from 'astro/config';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize from 'rehype-sanitize';
import rehypeSlug from 'rehype-slug';
import rehypeAutolinkHeadings from 'rehype-autolink-headings';
import { remarkDropUnreviewed } from './src/lib/remark-drop-unreviewed.mjs';
import { remarkRewriteLinks } from './src/lib/remark-rewrite-links.mjs';
import { sanitizeSchema } from './src/lib/sanitize-schema.mjs';
import { hasSiteUrl, nav, repoUrl, siteUrl, socialImage, tagline, wikiDir } from './unit.mjs';

// Code in src/ is bundled, so it cannot locate the unit's config by itself.
process.env.COSMICMIND_WIKI_DIR = wikiDir;
process.env.COSMICMIND_HAS_SITE_URL = hasSiteUrl ? '1' : '';
process.env.COSMICMIND_SOCIAL_IMAGE = socialImage ?? '';
process.env.COSMICMIND_TAGLINE = tagline ?? '';
process.env.COSMICMIND_REPO = repoUrl ?? '';
process.env.COSMICMIND_NAV = JSON.stringify(nav);

/** Black on white; global.css maps both colours for dark mode. */
const mono = {
  name: 'mono',
  type: 'light',
  colors: { 'editor.background': '#ffffff', 'editor.foreground': '#171717' },
  tokenColors: [{ scope: ['comment', 'punctuation.definition.comment'], settings: { foreground: '#666666' } }],
};

export default defineConfig({
  site: siteUrl,
  vite: {
    resolve: { alias: { '@wiki': wikiDir } },
    server: { fs: { allow: ['.', wikiDir] } },
  },
  // Keep the space between inline elements. The default of Astro 7 drops it.
  compressHTML: true,
  markdown: {
    // The remark/rehype pipeline instead of Astro's native one: the plugins
    // below decide what becomes public, and the CLI computes the same slugs.
    processor: unified({
      // Off, so that heading anchors match the slugs the CLI computes.
      smartypants: false,
      remarkPlugins: [remarkDropUnreviewed, [remarkRewriteLinks, { wikiDir }]],
      rehypePlugins: [
        // Pages may come from captured or ingested text: allow the HTML GitHub
        // allows, drop scripts and event handlers.
        rehypeRaw,
        [rehypeSanitize, sanitizeSchema],
        rehypeSlug,
        [rehypeAutolinkHeadings, { behavior: 'wrap' }],
      ],
    }),
    shikiConfig: {
      theme: mono,
    },
  },
});

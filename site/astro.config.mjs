import { unified } from '@astrojs/markdown-remark';
import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize from 'rehype-sanitize';
import rehypeSlug from 'rehype-slug';
import rehypeAutolinkHeadings from 'rehype-autolink-headings';
import { remarkDropUnreviewed } from './src/lib/remark-drop-unreviewed.mjs';
import { remarkRewriteLinks } from './src/lib/remark-rewrite-links.mjs';
import { sanitizeSchema } from './src/lib/sanitize-schema.mjs';
import { siteUrl, wikiDir } from './unit.mjs';

// content.config.ts is bundled, so it cannot locate the unit by itself.
process.env.COSMICMIND_WIKI_DIR = wikiDir;

export default defineConfig({
  site: siteUrl,
  vite: {
    plugins: [tailwindcss()],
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
      theme: 'github-dark-dimmed',
      wrap: true,
    },
  },
});

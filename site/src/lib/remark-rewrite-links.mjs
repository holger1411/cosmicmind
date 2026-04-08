import { visit } from 'unist-util-visit';
import { posix } from 'node:path';

// Any URL that begins with a protocol (http:, https:, mailto:, tel:, ftp:, …)
// should be left alone. The RFC 3986 scheme pattern.
const ABSOLUTE_URL_RE = /^[a-z][a-z0-9+.-]*:/i;

// Path segment that marks where the wiki starts, in the source file path.
// Used to compute the entry's directory relative to the wiki root.
const WIKI_BASE = 'wiki/';

/**
 * Rewrites local `[text](./other.md)` markdown links to site-absolute URLs
 * that Astro's file-based routing understands.
 *
 * - Leaves absolute URLs, anchors, and already-absolute site paths alone.
 * - Only rewrites links whose path ends in `.md`.
 * - Resolves relative links against the source file's directory so that
 *   `[..](./bar.md)` inside `wiki/concepts/foo.md` becomes `/concepts/bar`.
 * - Preserves any trailing `#anchor` in the link.
 */
export function remarkRewriteLinks() {
  return (tree, file) => {
    const sourcePath = (file?.path || '').replace(/\\/g, '/');
    const wikiIndex = sourcePath.indexOf(WIKI_BASE);
    const relSource =
      wikiIndex >= 0 ? sourcePath.slice(wikiIndex + WIKI_BASE.length) : sourcePath;
    const sourceDir = posix.dirname(relSource);

    visit(tree, 'link', (node) => {
      if (typeof node.url !== 'string') return;
      const url = node.url;

      if (ABSOLUTE_URL_RE.test(url)) return;
      if (url.startsWith('#') || url.startsWith('/')) return;

      const [pathPart, anchor] = url.split('#');
      if (!pathPart.endsWith('.md')) return;

      const resolved = posix.normalize(posix.join(sourceDir, pathPart));
      const stripped = resolved.replace(/\.md$/, '');
      node.url = '/' + stripped + (anchor ? `#${anchor}` : '');
    });
  };
}

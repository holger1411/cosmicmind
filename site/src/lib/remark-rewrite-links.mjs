import { existsSync, readFileSync } from 'node:fs';
import { join, posix, relative } from 'node:path';
import { visit } from 'unist-util-visit';

// Any URL that begins with a protocol (http:, https:, mailto:, tel:, ftp:, …)
// should be left alone. The RFC 3986 scheme pattern.
const ABSOLUTE_URL_RE = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i;

function decode(path) {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

/** Ids of all published pages, from the manifest the build just refreshed. */
function publishedPages(wikiDir) {
  const manifest = JSON.parse(readFileSync(join(wikiDir, '_manifest.json'), 'utf-8'));
  return new Set(manifest.pages.filter((p) => p.publish).map((p) => p.id));
}

/**
 * Turns links between wiki files into links between site pages.
 *
 * - A draft or unreviewed page is emptied: Astro would otherwise copy its
 *   pictures to the website, where anyone could fetch them. Its own frontmatter
 *   decides, since the manifest is older than an edit made during `astro dev`.
 * - Absolute URLs, `#anchors` and site paths without `.md` stay as they are.
 * - A link to a published page becomes `/concepts/foo/#anchor`.
 * - A link to anything the site does not serve (a draft, a raw source,
 *   `_scope.md`) becomes plain text, so a visitor never hits a 404.
 * - A link to a file that does not exist is a mistake, not a decision. It
 *   stays as it is, and check-links.mjs fails the build over it.
 *
 * `isPublished` and `exists` can be injected for tests.
 */
export function remarkRewriteLinks({ wikiDir, isPublished, exists = (path) => existsSync(join(wikiDir, path)) } = {}) {
  return (tree, file) => {
    const published = isPublished ? null : publishedPages(wikiDir);
    const serves = isPublished ?? ((id) => published.has(id));
    const sourceDir = posix.dirname(relative(wikiDir, String(file.path ?? '')).replace(/\\/g, '/'));
    const page = file.data?.astro?.frontmatter;
    if (page && (page.publish !== true || page.captured === 'auto')) {
      tree.children = [];
      return;
    }

    /** New URL, null for "not served", undefined for "leave alone". */
    const rewrite = (url) => {
      if (ABSOLUTE_URL_RE.test(url) || url.startsWith('#')) return undefined;
      const [, pathPart, suffix] = url.match(/^([^?#]*)(.*)$/s);
      const isPage = pathPart.endsWith('.md');
      if (!isPage && pathPart.startsWith('/')) return undefined;
      const path = decode(pathPart);
      const target = path.startsWith('/') ? posix.normalize(path).slice(1) : posix.normalize(posix.join(sourceDir, path));
      const id = target.replace(/\.md$/, '');
      if (isPage && serves(id)) return `/${encodeURI(id)}/${suffix}`;
      return exists(target) ? null : undefined;
    };

    const unserved = new Set();
    visit(tree, 'definition', (node) => {
      const url = rewrite(node.url);
      if (url === null) unserved.add(node.identifier);
      else if (url !== undefined) node.url = url;
    });
    visit(tree, ['link', 'linkReference'], (node, index, parent) => {
      const url = node.type === 'link' ? rewrite(node.url) : unserved.has(node.identifier) ? null : undefined;
      if (url === undefined) return;
      if (url !== null) {
        node.url = url;
        return;
      }
      parent.children.splice(index, 1, ...node.children);
      return index; // visit what took its place
    });
  };
}

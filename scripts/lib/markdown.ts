import { fromMarkdown } from 'mdast-util-from-markdown';
import { toString } from 'mdast-util-to-string';
import GithubSlugger from 'github-slugger';

type Node = {
  type: string;
  depth?: number;
  url?: string;
  children?: Node[];
  position?: { start: { line: number }; end: { line: number } };
};

export type LocatedHeading = { level: number; slug: string; text: string; line: number };
export type ParsedMarkdown = {
  /** Top-level headings of every level, in order. `line` is 0-based. */
  headings: LocatedHeading[];
  /** Targets of links, link definitions and images, as written. */
  links: string[];
  /** The body with code and HTML comments blanked, line numbers preserved. */
  prose: string;
};

/**
 * The single place where a page body is interpreted. TOC, links, sections and
 * the contradictions count all use it, so they cannot disagree about what is
 * a heading and what is an example inside a code block.
 */
export function parseMarkdown(body: string): ParsedMarkdown {
  const tree = fromMarkdown(body) as unknown as Node;
  const slugger = new GithubSlugger();
  const headings: LocatedHeading[] = [];
  const links: string[] = [];
  const lines = body.split(/\r?\n/);

  const visit = (node: Node, parent: string) => {
    if (node.type === 'heading') {
      const text = toString(node as never, { includeHtml: false, includeImageAlt: false }).trim();
      // Slug every heading, nested ones included: rehype-slug numbers
      // duplicates across the whole page.
      const slug = slugger.slug(text);
      if (parent === 'root' && text) headings.push({ level: node.depth!, slug, text, line: node.position!.start.line - 1 });
    }
    if ((node.type === 'link' || node.type === 'definition' || node.type === 'image') && node.url) links.push(node.url);
    // Inline HTML shares its line with text, so only block-level HTML is blanked.
    if (node.type === 'code' || (node.type === 'html' && ['root', 'blockquote', 'listItem'].includes(parent))) {
      for (let i = node.position!.start.line - 1; i < node.position!.end.line; i++) lines[i] = '';
    }
    for (const child of node.children ?? []) visit(child, node.type);
  };
  visit(tree, '');
  return { headings, links, prose: lines.join('\n') };
}

/** A line holding nothing but the marker. Same rule as splitCaptured() in scripts/lib/capture-guards.ts. */
const MARKER_LINE = /^[ \t]*<!-- cosmicmind:captured -->[ \t\r]*$/m;

/** The part of a page body that a human has reviewed. */
export function reviewedPart(body) {
  const at = body.search(MARKER_LINE);
  return at < 0 ? body : body.slice(0, at);
}

/**
 * `cosmicmind capture` appends unreviewed text below a marker. That text is
 * for the agent and the maintainer; the public page ends at the marker. A
 * human approves the text by deleting the marker line.
 *
 * The text is cut before it is parsed. In the parsed tree, an unclosed code
 * fence further up would have swallowed the marker.
 */
export function remarkDropUnreviewed() {
  const parse = this.parser;
  this.parser = (doc, file) => parse(reviewedPart(String(doc)), file);
}

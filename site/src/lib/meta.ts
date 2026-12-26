const MAX = 160;

/** A description that search results show in full: whole sentences if they fit. */
export function metaDescription(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= MAX) return flat;
  const sentences = flat.slice(0, MAX + 1).match(/^.*[.!?](?=\s)/)?.[0];
  if (sentences && sentences.length >= 50) return sentences;
  return `${flat.slice(0, MAX - 1).replace(/\s+\S*$/, '')}…`;
}

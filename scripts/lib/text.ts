import { readFile } from 'node:fs/promises';

const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

/**
 * Read a file that may be written back later. Node's 'utf-8' replaces bytes
 * it cannot decode, so a rewrite would destroy a Latin-1 page for good.
 */
export async function readText(file: string): Promise<string> {
  const bytes = await readFile(file);
  try {
    return utf8.decode(bytes);
  } catch {
    throw new Error('is not UTF-8 text (convert the file first)');
  }
}

export const messageOf = (err: unknown) => (err instanceof Error ? err.message : String(err));

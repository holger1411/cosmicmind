export type TranscriptTurn = { role: 'user' | 'assistant'; text: string };

function extractText(content: unknown): string {
  if (typeof content === 'string') return content.trim();
  if (Array.isArray(content)) {
    return content
      .filter((b): b is { type: string; text: string } =>
        !!b && (b as { type?: string }).type === 'text' && typeof (b as { text?: unknown }).text === 'string')
      .map((b) => b.text)
      .join('\n')
      .trim();
  }
  return '';
}

/**
 * Parse a Claude Code transcript (JSONL) into ordered user/assistant text
 * turns. Tolerant: blank/unparseable lines and any entry that is not a
 * user/assistant message with text content are skipped (tool_use,
 * tool_result, system).
 */
export function parseTranscript(jsonl: string): TranscriptTurn[] {
  const turns: TranscriptTurn[] = [];
  for (const line of jsonl.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    let obj: unknown;
    try {
      obj = JSON.parse(trimmed);
    } catch {
      continue;
    }
    const msg = (obj as { message?: unknown })?.message ?? obj;
    const role = (msg as { role?: unknown })?.role;
    if (role !== 'user' && role !== 'assistant') continue;
    const text = extractText((msg as { content?: unknown })?.content);
    if (text) turns.push({ role, text });
  }
  return turns;
}

/** Render turns as a plain-text conversation for the capture agent. */
export function renderTranscript(turns: TranscriptTurn[]): string {
  return turns.map((t) => `## ${t.role}\n${t.text}`).join('\n\n');
}

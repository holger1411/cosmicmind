import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseTranscript, renderTranscript } from '../scripts/lib/transcript.ts';

const jsonl = [
  JSON.stringify({ type: 'user', message: { role: 'user', content: 'We chose Astro for the renderer.' } }),
  JSON.stringify({ type: 'assistant', message: { role: 'assistant', content: [
    { type: 'text', text: 'Got it. Astro it is.' },
    { type: 'tool_use', name: 'Write', input: { path: 'x' } },
  ] } }),
  JSON.stringify({ type: 'tool_result', message: { role: 'tool', content: 'ok' } }),
  JSON.stringify({ type: 'system', message: { role: 'system', content: 'noise' } }),
  '   ',
  'this is not json',
].join('\n');

test('parseTranscript keeps only user/assistant text turns', () => {
  const turns = parseTranscript(jsonl);
  assert.deepEqual(turns, [
    { role: 'user', text: 'We chose Astro for the renderer.' },
    { role: 'assistant', text: 'Got it. Astro it is.' },
  ]);
});

test('renderTranscript formats turns as a labelled conversation', () => {
  const turns = parseTranscript(jsonl);
  assert.equal(
    renderTranscript(turns),
    '## user\nWe chose Astro for the renderer.\n\n## assistant\nGot it. Astro it is.',
  );
});

test('empty input yields no turns', () => {
  assert.deepEqual(parseTranscript(''), []);
});

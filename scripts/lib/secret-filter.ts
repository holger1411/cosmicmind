export type SecretHit = { name: string; match: string };

type Pattern = { name: string; re: RegExp; replacement: string };

// One central, extensible list. Each RegExp is global (required by matchAll).
// Conservative: better to over-match on input than to leak on output.
const PATTERNS: Pattern[] = [
  { name: 'aws-access-key', re: /AKIA[0-9A-Z]{16}/g, replacement: '[REDACTED:aws-access-key]' },
  { name: 'github-token', re: /\b(?:ghp|gho|ghu|ghs|ghr|github_pat)_[A-Za-z0-9_]{20,}/g, replacement: '[REDACTED:github-token]' },
  { name: 'slack-token', re: /xox[baprs]-[A-Za-z0-9-]{10,}/g, replacement: '[REDACTED:slack-token]' },
  { name: 'google-api-key', re: /AIza[0-9A-Za-z_-]{35}/g, replacement: '[REDACTED:google-api-key]' },
  { name: 'openai-key', re: /\bsk-[A-Za-z0-9]{20,}/g, replacement: '[REDACTED:openai-key]' },
  { name: 'private-key', re: /-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----[\s\S]*?-----END (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----/g, replacement: '[REDACTED:private-key]' },
  { name: 'jwt', re: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, replacement: '[REDACTED:jwt]' },
  { name: 'bearer', re: /\bBearer\s+[A-Za-z0-9._-]{12,}/g, replacement: '[REDACTED:bearer]' },
  { name: 'connection-string', re: /\b(?:postgres|postgresql|mysql|mongodb(?:\+srv)?|redis|amqp):\/\/[^\s:@/]+:[^\s:@/]+@\S+/g, replacement: '[REDACTED:connection-string]' },
  // Matches KEY=VALUE assignments where the key ends in a secret-like word, even inline in a line.
  { name: 'env-secret', re: /\b[A-Z][A-Z0-9_]*(?:SECRET|TOKEN|KEY|PASSWORD|PRIVATE)[A-Z0-9_]*\s*=\s*\S{8,}/g, replacement: '[REDACTED:env-secret]' },
];

/** Detect secrets without modifying the text. */
export function scan(text: string): SecretHit[] {
  const hits: SecretHit[] = [];
  for (const p of PATTERNS) {
    for (const m of text.matchAll(p.re)) hits.push({ name: p.name, match: m[0] });
  }
  return hits;
}

/** Replace every detected secret with a typed placeholder. */
export function redact(text: string): { text: string; hits: SecretHit[] } {
  const hits = scan(text);
  let out = text;
  for (const p of PATTERNS) out = out.replace(p.re, p.replacement);
  return { text: out, hits };
}

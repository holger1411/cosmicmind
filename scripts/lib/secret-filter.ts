export type SecretHit = { name: string; match: string };

type Pattern = { name: string; re: RegExp };

const typed = (name: string, re: RegExp): Pattern => ({ name, re });

const KEY_KINDS = '(?:RSA |EC |OPENSSH |DSA |PGP |ENCRYPTED )?PRIVATE KEY(?: BLOCK)?';
const SECRET_WORD =
  '(?:(?:password|passwd|passphrase|secret|(?:secret|api|access|private|encryption|signing)[_-]?key)s?|token)(?:[_-]?\\d+)?';

// One central, extensible list. Each RegExp is global (required by matchAll).
// Conservative: better to over-match on input than to leak on output. This
// reduces risk; it cannot prove that a text holds no secret.
const PATTERNS: Pattern[] = [
  // Complete, or cut off after some lines of key. A mere mention of the
  // BEGIN line must not swallow the text that follows it.
  typed(
    'private-key',
    new RegExp(
      `-----BEGIN ${KEY_KINDS}-----(?:[\\s\\S]{0,20000}?-----END ${KEY_KINDS}-----|(?:\\s*(?:\\n|\\\\n)\\s*(?:[A-Za-z-]+: [^\\n]*|[A-Za-z0-9+/=]{4,}))+)`,
      'g',
    ),
  ),
  typed('aws-access-key', /\b(?:AKIA|ASIA)[0-9A-Z]{16}/g),
  typed('github-token', /\b(?:ghp|gho|ghu|ghs|ghr|github_pat)_[A-Za-z0-9_]{20,}/g),
  typed('gitlab-token', /\bglpat-[A-Za-z0-9_-]{16,}/g),
  typed('slack-token', /xox[abeoprs]-[A-Za-z0-9-]{10,}/g),
  typed('google-api-key', /AIza[0-9A-Za-z_-]{35}/g),
  typed('anthropic-key', /\bsk-ant-[A-Za-z0-9_-]{16,}/g),
  typed('openai-key', /\bsk-(?:(?:proj|svcacct|admin|or-v1)-[A-Za-z0-9_-]{16,}|[A-Za-z0-9]{20,})/g),
  typed('stripe-key', /\b(?:sk|rk|whsec)_(?:live_|test_)?[A-Za-z0-9]{16,}/g),
  typed('npm-token', /\bnpm_[A-Za-z0-9]{30,}/g),
  typed('pypi-token', /\bpypi-[A-Za-z0-9_-]{30,}/g),
  typed('huggingface-token', /\bhf_[A-Za-z0-9]{30,}/g),
  typed('jwt', /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g),
  typed('bearer', /\bBearer\s+(?=[A-Za-z._~+/-]*\d)[A-Za-z0-9._~+/-]{12,}=*/g),
  typed('bearer', /\bAuthorization["']?\s*[:=]\s*["']?Bearer\s+[A-Za-z0-9._~+/-]{16,}=*/gi),
  typed('basic-auth', /\bAuthorization:\s*Basic\s+[A-Za-z0-9+/]{8,}=*/gi),
  // Any URL with a password in it: postgres://, redis://, https://, …
  typed('connection-string', /\b[a-z][a-z0-9+.-]*:\/\/[^\s:@/]*:[^\s:@/]+@[^\s"'`)>\]]+/gi),
  // KEY=VALUE where the key contains a secret-like word, quoted values whole.
  typed(
    'env-secret',
    /\b(?:[A-Z][A-Z0-9_]*)?(?:SECRET|TOKEN|KEY|PASSWORD|PASSWD|PASS|PRIVATE)[A-Z0-9_]*\s*=\s*(?:"[^"\n]{8,}"|'[^'\n]{8,}'|\S{8,})/g,
  ),
  // `password: …`, `"apiKey": "…"`, `dbPassword = "…"`, `API_TOKEN: …`. The value must be quoted
  // or contain a digit, so prose such as "password: required" stays.
  typed(
    'assigned-secret',
    new RegExp(
      `["']?\\b[a-z0-9_-]{0,40}${SECRET_WORD}\\b["']?\\s*[:=]\\s*(?:"[^"\\n]{8,}"|'[^'\\n]{8,}'|(?=\\S*\\d)[^\\s"'\`,;<>()]\\S{7,})`,
      'gi',
    ),
  ),
];

type Range = { start: number; end: number; name: string; size: number };

/** Is there a secret here apart from placeholders left by an earlier pass? */
function isLive(match: string, re: RegExp): boolean {
  const rest = match.replace(/\[REDACTED:[\w-]+\]?/g, '');
  return rest === match || new RegExp(re.source, re.flags.replace('g', '')).test(rest);
}

/**
 * Every stretch of text that holds a secret. Matches that overlap become one
 * stretch, named after the longest: a database URL with a key in its query
 * string goes as a whole instead of leaving the password behind.
 */
function findSecrets(text: string): Range[] {
  const found: Range[] = PATTERNS.flatMap((p) =>
    [...text.matchAll(p.re)]
      .filter((m) => isLive(m[0], p.re))
      .map((m) => ({ start: m.index, end: m.index + m[0].length, name: p.name, size: m[0].length })),
  ).sort((a, b) => a.start - b.start);
  const merged: Range[] = [];
  for (const r of found) {
    const last = merged.at(-1);
    if (!last || r.start >= last.end) {
      merged.push({ ...r });
      continue;
    }
    last.end = Math.max(last.end, r.end);
    if (r.size > last.size) Object.assign(last, { name: r.name, size: r.size });
  }
  return merged;
}

/** Detect secrets without modifying the text. */
export function scan(text: string): SecretHit[] {
  return findSecrets(text).map((r) => ({ name: r.name, match: text.slice(r.start, r.end) }));
}

/** The distinct kinds of secret found, for messages that must not quote them. */
export function secretKinds(hits: SecretHit[]): string {
  return [...new Set(hits.map((h) => h.name))].join(', ');
}

/** Replace every detected secret with a typed placeholder. */
export function redact(text: string): { text: string; hits: SecretHit[] } {
  const secrets = findSecrets(text);
  let out = '';
  let at = 0;
  for (const r of secrets) {
    out += `${text.slice(at, r.start)}[REDACTED:${r.name}]`;
    at = r.end;
  }
  return {
    text: out + text.slice(at),
    hits: secrets.map((r) => ({ name: r.name, match: text.slice(r.start, r.end) })),
  };
}

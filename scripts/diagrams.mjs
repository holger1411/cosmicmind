// Draws the isometric diagrams of the demo wiki into wiki/assets/.
// Run `npm run diagrams` after a change. The files follow the reader's light or
// dark setting and use the system's monospace font, so they also work on GitHub.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const STYLE = `
svg{--t:#fff;--l:#f2f2f2;--r:#dedede;--mt:#e6e6e6;--ml:#d0d0d0;--mr:#b8b8b8;--kt:#404040;--kl:#171717;--kr:#000;--s:#737373;--ink:#171717;--mut:#5c5c5c;--on:#fff;--f:#f4f4f4;--fl:#c4c4c4;--w:#c4c4c4}
@media(prefers-color-scheme:dark){svg{--t:#3a3a3a;--l:#2a2a2a;--r:#1f1f1f;--mt:#5a5a5a;--ml:#474747;--mr:#363636;--kt:#fff;--kl:#ededed;--kr:#c4c4c4;--s:#a1a1a1;--ink:#ededed;--mut:#a1a1a1;--on:#171717;--f:#161616;--fl:#4a4a4a;--w:#858585}}
polygon,ellipse,circle,path{stroke-linejoin:round;stroke-linecap:round}
.p{stroke:var(--s)}.k{stroke:var(--kr)}.pt{fill:var(--t)}.pl{fill:var(--l)}.pr{fill:var(--r)}.mt{fill:var(--mt)}.ml{fill:var(--ml)}.mr{fill:var(--mr)}.kt{fill:var(--kt)}.kl{fill:var(--kl)}.kr{fill:var(--kr)}
.floor{fill:var(--f);stroke:var(--fl)}.zone{fill:none;stroke:var(--s);stroke-dasharray:5 5}.ln{fill:none;stroke:var(--w);stroke-width:3}.bar{fill:none;stroke:var(--ink);stroke-width:5;stroke-linecap:butt}.tick{fill:none;stroke:var(--ink);stroke-width:3}
.go{fill:none;stroke:var(--ink);stroke-width:1.8;stroke-dasharray:6 4}.head{fill:none;stroke:var(--ink);stroke-width:1.8}
text{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,'DejaVu Sans Mono',monospace;font-size:17px;fill:var(--ink)}.m{fill:var(--mut);font-size:15px}.on{fill:var(--on);font-weight:600}`.replace(/\n/g, '');

const n = (v) => +v.toFixed(1);
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
/** Isometric point (x to the lower right, y to the lower left, z up) around an origin on the page. */
const at = ([ox, oy], x, y, z = 0) => [n(ox + (x - y) * 0.866), n(oy + (x + y) * 0.5 - z)];
const poly = (cls, pts) => `<polygon class="${cls}" points="${pts.map((p) => p.join()).join(' ')}"/>`;
const line = (cls, pts) => `<path class="${cls}" d="M${pts.map((p) => p.join(' ')).join('L')}"/>`;
const text = (x, y, s, cls = '', anchor = 'middle') => `<text x="${x}" y="${y}"${cls && ` class="${cls}"`} text-anchor="${anchor}">${esc(s)}</text>`;

/** A block centred on (x, y). Tones: p paper, m grey, k black. */
function box(o, x, y, z, w, d, h, tone = 'p') {
  const [a, b, c, e] = [x - w / 2, x + w / 2, y - d / 2, y + d / 2], s = tone === 'k' ? 'k' : 'p', q = (...p) => at(o, ...p);
  return poly(`${s} ${tone}l`, [q(a, e, z + h), q(b, e, z + h), q(b, e, z), q(a, e, z)])
    + poly(`${s} ${tone}r`, [q(b, c, z + h), q(b, e, z + h), q(b, e, z), q(b, c, z)])
    + poly(`${s} ${tone}t`, [q(a, c, z + h), q(b, c, z + h), q(b, e, z + h), q(a, e, z + h)]);
}
/** Lines of writing on top of a sheet; widths are shares of the sheet. */
const writing = (o, x, y, z, w, d, rows, cls = 'ln') => rows.map((share, i) => {
  const yy = y - d / 2 + (d * (i + 1)) / (rows.length + 1), from = x - w / 2 + w * 0.14;
  return share ? line(cls, [at(o, from, yy, z), at(o, from + w * 0.72 * share, yy, z)]) : '';
}).join('');
const sheet = (o, x, y, z, w = 56, d = 68, rows = [1, 0.7, 1, 0.5]) => box(o, x, y, z, w, d, 4) + writing(o, x, y, z + 4, w, d, rows);
const stack = (o, count, w = 56, d = 68, rows) => Array.from({ length: count }, (_, i) =>
  i < count - 1 ? box(o, 0, 0, i * 7, w, d, 4) : sheet(o, 0, 0, i * 7, w, d, rows)).join('');
const floor = (o, size = 104) => poly('floor', [at(o, -size / 2, -size / 2), at(o, size / 2, -size / 2), at(o, size / 2, size / 2), at(o, -size / 2, size / 2)]);
/** The agent: always the black cube. */
const agent = (o, x = 0, y = 0, z = 0, size = 46) => {
  const [tx, ty] = at(o, x - size * 0.27, y + size / 2, z + size * 0.32);
  return box(o, x, y, z, size, size, size, 'k') + `<text class="on" transform="matrix(.866 .5 0 1 ${tx} ${ty})">AI</text>`;
};
const person = (o, x = 0, y = 0, s = 1) => {
  const [px, py] = at(o, x, y), w = 14 * s, h = 46 * s;
  return `<path class="p pl" d="M${n(px - w)} ${py}L${n(px - w * 0.45)} ${n(py - h)}H${n(px + w * 0.45)}L${n(px + w)} ${py}A${w} ${n(w / 2)} 0 0 1 ${n(px - w)} ${py}Z"/><circle class="p pt" cx="${px}" cy="${n(py - h - 7 * s)}" r="${n(12 * s)}"/>`;
};
/** A browser window, standing. */
const browser = (o, x = 0, y = 0, z = 0, w = 80, h = 62) => {
  const f = y + 3, a = x - w / 2, q = (u, v) => at(o, a + u * w, f, z + v * h);
  return box(o, x, y, z, w, 6, h) + line('ln', [q(0.08, 0.88), q(0.24, 0.88)]) + line('p', [q(0, 0.78), q(1, 0.78)])
    + [[0.6, 0.55], [0.44, 0.8], [0.28, 0.65]].map(([v, to]) => line('ln', [q(0.12, v), q(0.12 + to * 0.8, v)])).join('');
};
const lens = (x, y) => `<path class="tick" stroke-width="5" d="M${x + 13} ${y + 13}l14 14"/><circle class="p pt" cx="${x}" cy="${y}" r="18" style="stroke:var(--ink);stroke-width:2.5"/>`;
function arrow(points, both = false) {
  const tip = ([x1, y1], [x2, y2]) => {
    const a = Math.atan2(y2 - y1, x2 - x1), w = (t) => [n(x2 - 9 * Math.cos(a + t)), n(y2 - 9 * Math.sin(a + t))];
    return line('head', [w(0.55), [x2, y2], w(-0.55)]);
  };
  return line('go', points) + tip(points.at(-2), points.at(-1)) + (both ? tip(points[1], points[0]) : '');
}

function save(name, width, height, title, body) {
  const file = fileURLToPath(new URL(`../wiki/assets/${name}.svg`, import.meta.url));
  writeFileSync(file, `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img"><title>${esc(title)}</title><style>${STYLE}</style>${body}</svg>\n`);
}

/** Six steps in two rows; the second one runs back, like a path. */
function steps(name, title, list, { first = 1, extra = '' } = {}) {
  const pos = [[100, 100], [300, 100], [500, 100], [500, 320], [300, 320], [100, 320]];
  const body = list.map(({ draw, label, note }, i) => {
    const o = pos[i], y = o[1] + 82;
    return floor(o) + draw(o) + text(o[0], y, `${i + first} ${label}`) + text(o[0], y + 21, note, 'm');
  }).join('');
  const arrows = arrow([[176, 100], [224, 100]]) + arrow([[376, 100], [424, 100]]) + arrow([[500, 212], [500, 246]])
    + arrow([[424, 320], [376, 320]]) + arrow([[224, 320], [176, 320]]);
  save(name, 600, 440, title, extra + body + arrows);
}

// ---- The three layers
{
  const X = 240, W = 210, LEFT = 66; // the workers stand at the left corner of the plates
  const [site, wiki, raw] = [120, 300, 480].map((y) => [X, y]);
  const slab = (o) => box(o, 0, 0, -8, W, W * 0.8, 8);
  const pages = [];
  for (const y of [-52, -10, 32]) for (const x of [-72, -30, 12]) pages.push(sheet(wiki, x, y, 0, 28, 32, [1, 0.6]));
  const label = (y, name, a, b) => line('p', [[430, y], [452, y]]) + text(462, y + 5, name, '', 'start') + text(462, y + 28, a, 'm', 'start') + text(462, y + 48, b, 'm', 'start');
  const worker = (y, draw) => arrow([[LEFT, y + 76], [LEFT, y - 74]]) + draw([LEFT, y + 16]);
  save('three-layers', 620, 600, 'Three layers. At the bottom raw, the sources, which never change. The agent turns them into wiki, the Markdown pages and their generated index. Astro turns those into site, the website.',
    slab(raw) + [[-58, -30, 3], [4, -34, 2], [-30, 34, 4], [48, 26, 2]].map(([x, y, c]) => stack(at(raw, x, y), c, 40, 48, [1, 0.7, 1])).join('')
    + slab(wiki) + pages.join('') + box(wiki, 72, -10, 0, 34, 116, 16, 'm') + writing(wiki, 72, -10, 16, 34, 116, [1, 1, 1, 1, 1, 1, 1], 'tick')
    + slab(site) + browser(site, 0, 0, 0, 130, 84)
    + worker(396, (o) => agent(o, 0, 0, 0, 40)) + worker(216, (o) => box(o, 0, 0, 0, 34, 34, 34, 'm')) + text(LEFT + 36, 216, 'Astro', 'm', 'start').replace('text-anchor="start"', 'text-anchor="start" style="font-size:14px"')
    + label(120, 'site/', 'the website,', 'optional') + label(300, 'wiki/', 'Markdown pages', 'and their index') + label(480, 'raw/', 'your sources,', 'never changed'));
}

// ---- Progressive Disclosure: from all pages to a few
{
  const cols = [100, 300, 500], y = 120, maybe = [2, 5, 9, 14, 15, 18, 22], sure = [2, 15, 18];
  const field = (o, draw) => {
    let out = poly('floor', [at(o, -56, -56), at(o, 56, -56), at(o, 56, 56), at(o, -56, 56)]);
    for (let i = 0; i < 25; i++) out += draw(i, ((i % 5) - 2) * 21, (Math.floor(i / 5) - 2) * 21);
    return out;
  };
  const faint = (o, x, yy) => poly('zone', [at(o, x - 8, yy - 8), at(o, x + 8, yy - 8), at(o, x + 8, yy + 8), at(o, x - 8, yy + 8)]).replace('class="zone"', 'class="zone" style="stroke:var(--fl);stroke-dasharray:none"');
  const [a, b, c] = cols.map((x) => [x, y]);
  save('progressive-disclosure', 600, 262, 'Three stages. The manifest shows all pages at a glance, the lists of headings narrow them to three to ten candidates, and only two to five pages are read in full.',
    field(a, (i, x, yy) => box(a, x, yy, 0, 16, 16, 4, maybe.includes(i) ? 'm' : 'p'))
    + field(b, (i, x, yy) => (maybe.includes(i) ? box(b, x, yy, 0, 16, 16, 18, sure.includes(i) ? 'k' : 'm') : faint(b, x, yy)))
    + field(c, (i, x, yy) => (sure.includes(i) ? box(c, x, yy, 0, 16, 16, 52, 'k') : faint(c, x, yy)))
    + arrow([[182, y], [218, y]]) + arrow([[382, y], [418, y]])
    + ['1 Manifest', '2 Headings', '3 Body'].map((s, i) => text(cols[i], 212, s)).join('')
    + ['all pages', '3–10 pages', '2–5 pages'].map((s, i) => text(cols[i], 235, s, 'm')).join(''));
}

// ---- Searching every time, or compiling once
{
  const papers = (o, size) => floor(o, size) + stack(at(o, -22, -16), 2, 36, 44, [1, 0.7, 1]) + stack(at(o, 24, -10), 3, 36, 44, [1, 0.7, 1]) + stack(at(o, -4, 30), 1, 36, 44, [1, 0.7, 1]);
  const answer = (o, size) => floor(o, size) + person(o, 4, 4);
  const book = (o) => floor(o, 86) + stack(o, 6, 64, 70, [1, 0.7, 1, 0.5]);
  const T = 128, B = 362;
  save('compile-or-search', 600, 470, 'Top: with search, the AI goes back to the raw sources for every question. Bottom: with a compiled wiki, the AI works through the sources once and answers every question from the wiki. Answers worth keeping go back into it.',
    text(20, 28, 'Search: from the start, every time', '', 'start')
    + papers([100, T]) + agent([300, T + 14]) + answer([500, T]) + arrow([[178, T], [246, T]], true) + arrow([[354, T], [422, T]], true)
    + text(100, T + 78, 'Sources', 'm') + text(300, T + 78, 'for each question', 'm') + text(500, T + 78, 'You', 'm')
    + line('floor', [[20, 236], [580, 236]]) + text(20, 270, 'Wiki: compiled once, then kept current', '', 'start')
    + papers([84, B], 88) + agent([222, B + 12], 0, 0, 0, 40) + book([372, B]) + answer([520, B], 80)
    + arrow([[162, B], [184, B]]) + arrow([[260, B], [294, B]]) + arrow([[448, B], [482, B]], true)
    + text(84, B + 78, 'Sources', 'm') + text(222, B + 78, 'once', 'm') + text(372, B + 78, 'Wiki', 'm') + text(520, B + 78, 'You', 'm'));
}

// ---- Ingest
steps('ingest-workflow', 'The ingest workflow in six steps: read the scope, capture the source, load the related pages, propose changes, carry them out once you have confirmed, and decide on publishing.', [
  { label: 'Scope', note: 'read the rules', draw: (o) => sheet(o, 0, 0, 0, 62, 70, [0.6, 1, 1, 0.8, 1]) },
  { label: 'Capture', note: 'source to text', draw: (o) => stack(o, 4) },
  { label: 'Load', note: 'related pages', draw: (o) => stack(at(o, -20, 0), 2, 38, 48, [1, 1]) + stack(at(o, 26, 0), 2, 38, 48, [1, 1]) + lens(o[0] + 6, o[1] - 22) },
  { label: 'Propose', note: 'you confirm', draw: (o) => sheet(o, -16, 10, 0, 50, 60) + person(o, 34, -22, 0.9) },
  { label: 'Execute', note: 'write the pages', draw: (o) => stack(at(o, 22, 22), 2, 44, 44, [1, 0.6, 1]).replace(/^/, agent(o, -16, -16, 0, 40)) },
  { label: 'Publish', note: 'if rules pass', draw: (o) => browser(o, 0, 0) },
], { first: 0 });

// ---- Session capture
{
  const o = [500, 100];
  steps('session-capture', 'Session capture in six steps: the transcript, removing known secrets, the agent working in a temporary copy without shell or network, the checks, the draft in the real wiki, and your approval.', [
    { label: 'Transcript', note: 'of a session', draw: (p) => stack(p, 3, 56, 68, [0.5, 1, 0.4, 0.8]) },
    { label: 'Redact', note: 'known secrets', draw: (p) => box(p, 0, 0, 0, 60, 72, 4) + writing(p, 0, 0, 4, 60, 72, [0.8, 0, 1, 0]) + writing(p, 0, 0, 4, 60, 72, [0, 0.7, 0, 0.9], 'bar') },
    { label: 'Agent', note: 'in a copy', draw: (p) => stack(at(p, 22, 22), 2, 40, 40, [1, 0.6]).replace(/^/, agent(p, -14, -14, 0, 42)) },
    { label: 'Check', note: 'only additions', draw: (p) => box(p, 0, 0, 0, 60, 72, 4) + [-20, 0, 20].map((y) => line('tick', [at(p, -20, y, 4), at(p, -14, y + 5, 4), at(p, -6, y - 6, 4)]) + line('ln', [at(p, 2, y, 4), at(p, 22, y, 4)])).join('') },
    { label: 'Draft', note: 'not public yet', draw: (p) => box(p, 0, 0, 0, 56, 68, 4, 'm') + sheet(p, 0, 0, 22) },
    { label: 'Approve', note: 'you read it', draw: (p) => person(p, 4, 4) },
  ], { extra: poly('zone', [at(o, -57, -57), at(o, 57, -57), at(o, 57, 57), at(o, -57, 57)]) });
}

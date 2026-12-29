import type { APIRoute } from 'astro';
import { getPublishedPages } from '../lib/pages';

// The cover picture in the colours of the site: a spiral galaxy of fine lines
// and text. The text is what the wiki says about itself, the titles and
// summaries of its published pages, one share of the pages per arm.
//
// This is the disc seen from straight above; the home page tilts and turns it.
// It is a file of its own so that browsers draw the lettering once and turn the
// finished picture. The letters fade by a fixed opacity per group of words: with
// a gradient on text, Safari needed more than six seconds for the first frame.

const ARMS = 4;
const SIZE = 372; // where the arms have faded out
const GROWTH = 0.44; // the cover's spiral
const n = (v: number) => +v.toFixed(1);

const radius = (t: number) => 9 * Math.exp(GROWTH * t);
const END = Math.log(SIZE / 9) / GROWTH;

/** One strand of the spiral as Bézier curves, from the inside out. */
function strand(angle: number, from: number) {
  const at = (t: number) => {
    const r = radius(t), c = Math.cos(angle + t), s = Math.sin(angle + t);
    return { x: r * c, y: r * s, dx: r * (GROWTH * c - s), dy: r * (GROWTH * s + c) };
  };
  const steps = Math.ceil((END - from) / 0.5), h = (END - from) / steps;
  let p = at(from), d = `M${n(p.x)} ${n(p.y)}`;
  for (let i = 1; i <= steps; i++) {
    const q = at(from + i * h);
    d += `C${n(p.x + (p.dx * h) / 3)} ${n(p.y + (p.dy * h) / 3)} ${n(q.x - (q.dx * h) / 3)} ${n(q.y - (q.dy * h) / 3)} ${n(q.x)} ${n(q.y)}`;
    p = q;
  }
  return d;
}

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

/** Words in small groups, each set larger the further out it is. */
function lettering(words: string[], start: number, from: number) {
  let out = '';
  for (let i = start, r = radius(from); r < SIZE; ) {
    let text = '';
    while (text.length < 10) text += `${words[i++ % words.length]} `;
    const size = 2.6 + r * 0.0245;
    const share = r / SIZE;
    const opacity = share < 0.5 ? 1 - 0.4 * share : 1.6 * (1 - share);
    out += `<tspan font-size="${n(size)}" fill-opacity="${opacity.toFixed(2)}">${escape(text)}</tspan>`;
    // Monospace letters are 0.6 em wide.
    r += (text.length * size * 0.6 * GROWTH) / Math.hypot(1, GROWTH);
  }
  return out;
}

export const GET: APIRoute = async () => {
  const pages = (await getPublishedPages()).sort((a, b) => a.id.localeCompare(b.id));
  let lines = '', paths = '', texts = '';
  for (let arm = 0; arm < ARMS && pages.length; arm++) {
    const share = pages.filter((_, i) => i % ARMS === arm % pages.length);
    const words = share.flatMap((p) => `${p.data.title}. ${p.data.summary ?? ''}`.split(/\s+/)).filter(Boolean);
    for (let k = -3; k <= 3; k++) {
      const angle = (arm * 2 * Math.PI) / ARMS + k * 0.15;
      if (k % 2) { lines += strand(angle, -3); continue; }
      const id = `s${arm}${k + 3}`, from = 2.6 + Math.abs(k) * 0.12;
      paths += `<path id="${id}" d="${strand(angle, from)}"/>`;
      texts += `<text><textPath href="#${id}">${lettering(words, Math.floor((words.length * (k + 3)) / 7), from)}</textPath></text>`;
    }
  }
  const fade = [[0, 0], [0.06, 0.5], [0.5, 0.3], [1, 0]].map(([at, o]) => `<stop offset="${at}" stop-opacity="${o}"/>`).join('');

  return new Response(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-SIZE} ${-SIZE} ${2 * SIZE} ${2 * SIZE}">` +
      `<style>stop{stop-color:#171717}text{fill:#171717}@media(prefers-color-scheme:dark){stop{stop-color:#ededed}text{fill:#ededed}}text{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;white-space:pre}</style>` +
      `<defs><radialGradient id="fade" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="${SIZE}">${fade}</radialGradient>${paths}</defs>` +
      `<path d="${lines}" fill="none" stroke="url(#fade)" stroke-width=".9"/>${texts}</svg>`,
    { headers: { 'Content-Type': 'image/svg+xml; charset=utf-8' } },
  );
};

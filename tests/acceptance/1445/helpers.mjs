import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const CHECKOUT = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
export const DESIGN = 'docs/technical-design.md';
export const CANVAS = 'docs/canvas-primitives.md';
export const DOCS = [DESIGN, CANVAS];
export const ID = {
  section: '#1445.4c4e63a7',
  matched: '#1445.c7d39c26',
  linked: '#1445.04a52257',
  taste: '#1445.28fd1eed',
};

export const DECISIONS = [
  ['What stays', [/import/i, /between steps/i]],
  ['Who calls', [/\bhub\b/i, /gateway/i, /\bkeys?\b/i]],
  ['What a game may send', [/template/i, /closed lists?/i, /typed/i, /safety/i]],
  ['Replay', [/hash/i, /content store/i, /seek/i]],
  ['What proves it', [/goals?/i, /live model/i]],
  ['A safe default', [/baked/i, /fallback/i, /first release/i]],
  ['Shared play', [/\bmatch(es)?\b/i, /relay/i]],
  ['Where it lives', [/reading/i, /first-party/i, /service/i, /extensions?\b/i]],
  ['Not taken', [/not taken/i, /repeatable/i, /gigabytes?/i, /prompt box/i, /stream/i]],
];

export const NAMES_A_MODEL = /\bmodels?\b/i;
export const SECTION_BYTES = 40_000;

export const cleanEnv = () => Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));

export function git(args) {
  const r = spawnSync('git', args, { cwd: CHECKOUT, env: cleanEnv(), encoding: 'utf8', maxBuffer: 1 << 30 });
  return r.status === 0 ? r.stdout : undefined;
}

let mergeBase;
export function base() {
  mergeBase ??= (git(['merge-base', 'HEAD', 'origin/main']) ?? git(['rev-parse', 'HEAD'])).trim();
  return mergeBase;
}

export const readDoc = (doc) => readFileSync(join(CHECKOUT, doc), 'utf8');
export const docAtBase = (doc) => git(['show', `${base()}:${doc}`]) ?? '';

export function proseLines(text) {
  const out = [];
  let fence;
  for (const [index, line] of text.split('\n').entries()) {
    const mark = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
    if (fence) {
      if (mark && mark[1][0] === fence[0] && mark[1].length >= fence.length && !mark[2].trim()) fence = undefined;
    } else if (mark) fence = mark[1];
    else out.push({ index, line });
  }
  return out;
}

const slug = (text) => text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, '').replaceAll(' ', '-');
const shownHeading = (raw) => raw.replace(/\s+#+\s*$/, '').trim()
  .replace(/(`+)(.+?)\1|!?\[([^\]]*)\]\([^)]*\)|<[^>]*>|&#?\w+;|\*+|__+/g, (_, tick, code, label) => code ?? label ?? '');

export function headingSections(doc, text) {
  const lines = text.split('\n');
  const headings = [];
  const used = new Set();
  for (const { index, line } of proseLines(text)) {
    const h = line.match(/^ {0,3}(#{1,6})\s+(.*)$/);
    if (!h) continue;
    const shown = shownHeading(h[2]);
    let anchor = slug(shown);
    for (let n = 1; used.has(anchor); n++) anchor = `${slug(shown)}-${n}`;
    used.add(anchor);
    headings.push({ index, level: h[1].length, heading: h[2].trim(), anchor });
  }
  return headings.map((h, k) => {
    const next = headings.slice(k + 1).find((o) => o.level <= h.level);
    const body = lines.slice(h.index, next ? next.index : lines.length);
    while (body.length > 1 && /^\s*(<a\s[^>]*>\s*(<\/a>)?)?\s*$/i.test(body.at(-1))) body.pop();
    const ids = [];
    for (let i = h.index - 1; i >= 0 && /^\s*(<a\s[^>]*>\s*(<\/a>)?)?\s*$/i.test(lines[i]); i--) {
      const id = lines[i].match(/<a\s[^>]*\b(?:id|name)\s*=\s*["']([^"']+)["']/i);
      if (id) ids.push(id[1]);
    }
    return { doc, heading: h.heading, line: h.index + 1, anchors: [h.anchor, ...ids], text: body.join('\n') };
  });
}

export const unanswered = (text) => DECISIONS
  .map(([decision, words]) => [decision, words.filter((word) => !word.test(text))])
  .filter(([, lacking]) => lacking.length);

export const describeUnanswered = (missing) => missing.map(([decision, lacking]) => `${decision} (no ${lacking.map(String).join(', ')})`).join('; ');

export function findSection(docs = Object.fromEntries(DOCS.map((doc) => [doc, readDoc(doc)]))) {
  const sections = Object.entries(docs).flatMap(([doc, text]) => headingSections(doc, text)).filter((s) => s.text.length <= SECTION_BYTES).map((s) => ({ ...s, missing: unanswered(s.text) }));
  const answering = sections.filter((s) => !s.missing.length).sort((a, b) => a.text.length - b.text.length);
  if (answering.length) return { section: answering[0] };
  const nearest = sections.sort((a, b) => a.missing.length - b.missing.length || a.text.length - b.text.length)[0];
  return { nearest };
}

export function sectionOrFail(assert, docs) {
  const { section, nearest } = findSection(docs);
  assert.ok(section, `no heading of ${DOCS.join(' or ')} holds a section answering each decision of #1445's Scope; the nearest, ${nearest ? `${nearest.doc}:${nearest.line} "${nearest.heading}"` : 'none'}, lacks ${nearest ? describeUnanswered(nearest.missing) : 'all'}`);
  return section;
}

const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const linksSection = (text, section, fromDoc = null) => section.anchors.some((anchor) => new RegExp(`(?:${escaped(section.doc.split('/').at(-1))}${fromDoc === section.doc ? '|\\(' : ''})#${escaped(anchor)}(?![\\w-])`).test(text));

export const sectionHash = (section) => createHash('sha256').update(section.text).digest('hex');

export function tableRows(text, from, to) {
  return text.split('\n').slice(from, to).filter((line) => /^\|/.test(line) && !/^\|[\s|:-]+\|?\s*$/.test(line));
}

export function decisionRows(text) {
  const lines = text.split('\n');
  const at = lines.findIndex((line) => /^## Decisions\b/.test(line));
  if (at < 0) return [];
  const end = lines.findIndex((line, i) => i > at && /^## /.test(line));
  return tableRows(text, at, end < 0 ? lines.length : end).filter((row) => !/^\| Question \|/.test(row));
}

export const firstCell = (row) => row.split('|')[1]?.trim() ?? '';

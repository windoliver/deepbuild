import { sha256 } from '../169/helpers.ts';

export interface El { name: string; attrs: Record<string, string>; at: number; parts: (string | El)[]; parent: El | null }

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
const RAW = new Set(['script', 'style', 'title', 'textarea']);
const ESCAPABLE_RAW = new Set(['title', 'textarea']);
const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };

export const decode = (s: string): string =>
  s.replace(/&(#[xX][0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g, (m, e: string) =>
    e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : (NAMED[e.toLowerCase()] ?? m));

export function parseHtml(html: string): El[] {
  const root: El = { name: '#root', attrs: {}, at: 0, parts: [], parent: null };
  const all: El[] = [];
  const lower = html.toLowerCase();
  let cur = root;
  let i = 0;
  while (i < html.length) {
    const lt = html.indexOf('<', i);
    if (lt < 0) { cur.parts.push(decode(html.slice(i))); break; }
    if (lt > i) cur.parts.push(decode(html.slice(i, lt)));
    if (html.startsWith('<!--', lt)) { const e = html.indexOf('-->', lt + 4); i = e < 0 ? html.length : e + 3; continue; }
    if (html[lt + 1] === '!' || html[lt + 1] === '?') { const e = html.indexOf('>', lt); i = e < 0 ? html.length : e + 1; continue; }
    if (html[lt + 1] === '/') {
      const m = /^<\/([a-zA-Z][^\s/>]*)[^>]*>?/.exec(html.slice(lt));
      if (!m) { cur.parts.push('<'); i = lt + 1; continue; }
      const name = m[1]!.toLowerCase();
      for (let e: El | null = cur; e && e !== root; e = e.parent) if (e.name === name) { cur = e.parent!; break; }
      i = lt + m[0].length;
      continue;
    }
    if (!/[a-zA-Z]/.test(html[lt + 1] ?? '')) { cur.parts.push('<'); i = lt + 1; continue; }
    let j = lt + 1;
    while (j < html.length && !/[\s/>]/.test(html[j]!)) j++;
    const name = html.slice(lt + 1, j).toLowerCase();
    const attrs: Record<string, string> = {};
    while (j < html.length) {
      while (j < html.length && /[\s/]/.test(html[j]!)) j++;
      if (j >= html.length || html[j] === '>') break;
      let k = j;
      while (k < html.length && !/[\s=>/]/.test(html[k]!)) k++;
      if (k === j) { j++; continue; }
      const key = html.slice(j, k).toLowerCase();
      j = k;
      while (/\s/.test(html[j] ?? '')) j++;
      let value = '';
      if (html[j] === '=') {
        j++;
        while (/\s/.test(html[j] ?? '')) j++;
        const q = html[j];
        if (q === '"' || q === "'") {
          const e = html.indexOf(q, j + 1);
          value = html.slice(j + 1, e < 0 ? html.length : e);
          j = e < 0 ? html.length : e + 1;
        } else {
          let e = j;
          while (e < html.length && !/[\s>]/.test(html[e]!)) e++;
          value = html.slice(j, e);
          j = e;
        }
      }
      if (!(key in attrs)) attrs[key] = decode(value);
    }
    i = j + 1;
    const el: El = { name, attrs, at: lt, parts: [], parent: cur };
    cur.parts.push(el);
    all.push(el);
    if (VOID.has(name)) continue;
    if (RAW.has(name)) {
      const close = lower.indexOf(`</${name}`, i);
      const raw = html.slice(i, close < 0 ? html.length : close);
      el.parts.push(ESCAPABLE_RAW.has(name) ? decode(raw) : raw);
      const gt = close < 0 ? -1 : html.indexOf('>', close);
      i = gt < 0 ? html.length : gt + 1;
      continue;
    }
    cur = el;
  }
  return all;
}

export const textOf = (el: El): string => el.parts.map((p) => (typeof p === 'string' ? p : textOf(p))).join('');
const within = (el: El, outer: El): boolean => { for (let e = el.parent; e; e = e.parent) if (e === outer) return true; return false; };

export function headOf(all: readonly El[]): El[] {
  const body = all.findIndex((e) => e.name === 'body');
  return (body < 0 ? all : all.slice(0, body)).filter((e) => e.name !== 'html' && e.name !== 'head');
}

export function keyOf(el: El): string | null {
  if (el.name === 'title') return 'title';
  if (el.name !== 'meta') return null;
  if ('charset' in el.attrs) return 'charset';
  return el.attrs['property'] ?? el.attrs['name'] ?? null;
}
const valueOf = (el: El): string => (el.name === 'title' ? textOf(el) : el.attrs['content'] ?? '');
const attrFor = (key: string): 'property' | 'name' => (key.startsWith('og:') ? 'property' : 'name');

export const OG = ['og:title', 'og:description', 'og:type', 'og:url', 'og:image', 'og:image:width', 'og:image:height'] as const;

export function cardFailures(html: string, want: Record<string, string>, absent: readonly string[], what: string): string[] {
  const head = headOf(parseHtml(html));
  const f: string[] = [];
  const first = head[0];
  if (!first || keyOf(first) !== 'charset' || (first.attrs['charset'] ?? '').toLowerCase() !== 'utf-8')
    f.push(`${what}: charset: the head's first element is ${first ? `<${first.name} ${JSON.stringify(first.attrs)}>` : 'missing'}, not <meta charset="utf-8">`);
  const titles = head.filter((e) => e.name === 'title');
  if (titles.length !== 1) f.push(`${what}: title: the head holds ${titles.length} <title> elements, not one`);
  const at = new Map<string, El>();
  for (const [key, value] of Object.entries(want)) {
    const found = head.filter((e) => keyOf(e) === key);
    if (found.length !== 1) { f.push(`${what}: ${key}: the head holds ${found.length} such tags, not one`); continue; }
    const el = found[0]!;
    at.set(key, el);
    if (key !== 'title' && !(attrFor(key) in el.attrs)) f.push(`${what}: ${key}: written on ${JSON.stringify(el.attrs)}, not as <meta ${attrFor(key)}="${key}" content>`);
    if (valueOf(el) !== value) f.push(`${what}: ${key} is ${JSON.stringify(valueOf(el))}, not ${JSON.stringify(value)}`);
  }
  const image = at.get('og:image');
  if (image && !/^https:\/\/[^/]+\//.test(valueOf(image))) f.push(`${what}: og:image ${JSON.stringify(valueOf(image))} is not an absolute https address`);
  for (const key of absent) if (head.some((e) => keyOf(e) === key)) f.push(`${what}: ${key}: the head carries it, and it should not`);
  const pos = (k: string): number => at.get(k)?.at ?? -1;
  const before = (a: string, b: string): void => { if (pos(a) >= 0 && pos(b) >= 0 && pos(a) > pos(b)) f.push(`${what}: ${a} comes after ${b}`); };
  before('title', 'description');
  for (const og of OG) { before('description', og); before(og, 'twitter:card'); }
  before('og:image', 'og:image:width');
  before('og:image', 'og:image:height');
  const last = Math.max(...[...at.values()].map((e) => e.at));
  const early = head.filter((e) => e.at < last && (e.name === 'script' || e.name === 'style' || (e.name === 'link' && /stylesheet/i.test(e.attrs['rel'] ?? ''))));
  for (const e of early) f.push(`${what}: a <${e.name}> at byte ${e.at} comes before the card's last tag (byte ${last})`);
  return f;
}

export interface MadeByList { found: boolean; at: number; text: string; entries: { sha256: string; text: string }[]; lastCardTag: number }
export function madeByOf(html: string): MadeByList {
  const all = parseHtml(html);
  const card = headOf(all).filter((e) => { const k = keyOf(e); return k !== null && k !== 'charset'; });
  const lastCardTag = card.length ? Math.max(...card.map((e) => e.at)) : -1;
  const list = all.find((e) => 'data-deep-made-by' in e.attrs);
  if (!list) return { found: false, at: -1, text: '', entries: [], lastCardTag };
  const entries = all.filter((e) => 'data-deep-asset' in e.attrs && within(e, list)).map((e) => ({ sha256: e.attrs['data-deep-asset']!, text: textOf(e) }));
  return { found: true, at: list.at, text: textOf(list).trim(), entries, lastCardTag };
}

export interface Crawl { log: string[]; read: number; head: string; card: Record<string, string>; image: { status: number; type: string; sha256: string } | null }

export async function crawl(page: string, served: string, origin: string, limit = 16 * 1024): Promise<Crawl> {
  const log: string[] = [];
  const res = await fetch(page);
  const reader = res.body!.getReader();
  const chunks: Buffer[] = [];
  let read = 0;
  while (read < limit) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(Buffer.from(value));
    read += value.length;
  }
  await reader.cancel().catch(() => undefined);
  const head = Buffer.concat(chunks).subarray(0, limit);
  log.push(`GET ${page} ${res.status} ${res.headers.get('content-type') ?? '-'} read ${head.length} bytes`);
  const card: Record<string, string> = {};
  for (const e of headOf(parseHtml(head.toString('utf8')))) { const k = keyOf(e); if (k && !(k in card)) card[k] = valueOf(e); }
  const address = card['og:image'];
  if (!address) { log.push('no og:image in the bytes read'); return { log, read: head.length, head: head.toString('utf8'), card, image: null }; }
  const target = address.startsWith(served) ? origin + address.slice(served.length) : address;
  if (!/^http:\/\/127\.0\.0\.1:/.test(target)) { log.push(`og:image ${address} is not under ${served}: not fetched`); return { log, read: head.length, head: head.toString('utf8'), card, image: null }; }
  const img = await fetch(target);
  const body = Buffer.from(await img.arrayBuffer());
  const image = { status: img.status, type: img.headers.get('content-type') ?? '', sha256: sha256(body) };
  log.push(`GET ${target} (for ${address}) ${image.status} ${image.type} ${body.length} bytes sha256 ${image.sha256}`);
  return { log, read: head.length, head: head.toString('utf8'), card, image };
}

import { FIELD_TRIGGERS, fieldRanges, type Range } from '../../reference/fields.js';
import { loadRules, type Rule } from '../../reference/patterns.js';

export interface Run { env?: Readonly<Record<string, string>>; held?: readonly string[] }

const MASK = '[REDACTED]';
const SECRET_NAME = /TOKEN|KEY|SECRET|PASSWORD|AUTH/i;

const MULTILINE_WINDOW = 65_536;
const FOLD = Uint8Array.from({ length: 256 }, (_, c) => (c >= 65 && c <= 90 ? c | 32 : c));

interface Needle { match(text: Buffer, at: number, latin: string): number; rules?: Rule[]; field?: true }

function add(bits: Uint8Array, byKey: Map<number, Needle[]>, head: Uint8Array, needle: Needle): void {
  const key = FOLD[head[0]!]! << 16 | FOLD[head[1]!]! << 8 | FOLD[head[2]!]!;
  const at = slot(key);
  bits[at >>> 3]! |= 1 << (at & 7);
  const list = byKey.get(key);
  if (list) list.push(needle);
  else byKey.set(key, [needle]);
}

const slot = (key: number) => Math.imul(key, 0x9e3779b1) >>> 12;
const marked = (bits: Uint8Array, key: number) => { const at = slot(key); return (bits[at >>> 3]! & (1 << (at & 7))) !== 0; };

const rules = loadRules();
const keywordBits = new Uint8Array(1 << 17);
const keywords = new Map<number, Needle[]>();
const folded = (bytes: Buffer) => (text: Buffer, at: number) => {
  for (let j = 0; j < bytes.length; j++) if (FOLD[text[at + j]!] !== bytes[j]) return -1;
  return at + bytes.length;
};

const byKeyword = new Map<string, Rule[]>();
for (const rule of rules) for (const keyword of new Set(rule.keywords)) {
  const group = byKeyword.get(keyword);
  if (group) group.push(rule);
  else byKeyword.set(keyword, [rule]);
}
for (const [keyword, rules] of byKeyword) {
  const bytes = Buffer.from(keyword.toLowerCase(), 'latin1');
  const needle: Needle = { match: folded(bytes), rules };
  if (bytes.length >= 3) add(keywordBits, keywords, bytes, needle);

  else for (let next = 0; next < 256; next++) if (FOLD[next] === next) add(keywordBits, keywords, Buffer.from([...bytes, next]), needle);
}

for (const word of FIELD_TRIGGERS) { const bytes = Buffer.from(word, 'latin1'); add(keywordBits, keywords, bytes, { match: folded(bytes), field: true }); }

export function scrubList(run: Run | undefined): string[] {
  const values = [...(run?.held ?? [])];
  for (const [name, value] of Object.entries(run?.env ?? {})) {
    const longWord = /^\S{16,}$/.test(value) && !value.split(':').every((part) => part.includes('/'));
    if (value && (SECRET_NAME.test(name) || longWord || !scrub(Buffer.from(value), []).equals(Buffer.from(value)))) values.push(value);
  }
  return values.filter(Boolean);
}

interface Tables { bits: Uint8Array; byValue: Map<number, Needle[]>; short: Buffer[] }
const NO_VALUES: Tables = { bits: keywordBits, byValue: new Map(), short: [] };

const cached = new Map<string, Tables>();
const CACHED = 4;

function tablesFor(values: readonly string[]): Tables {
  if (!values.length) return NO_VALUES;
  const key = JSON.stringify(values);
  const found = cached.get(key);
  if (found) return found;
  const tables: Tables = { bits: keywordBits.slice(), byValue: new Map(), short: [] };
  for (const value of values) {
    for (const form of forms(Buffer.from(value, 'utf8'))) {
      if (form.length >= 3) add(tables.bits, tables.byValue, form, { match: (t, at) => (t.subarray(at, at + form.length).equals(form) ? at + form.length : -1) });
      else tables.short.push(form);
    }
    const url = urlForm(Buffer.from(value, 'utf8'));
    if (url) add(tables.bits, tables.byValue, Buffer.from(url.head, 'latin1'), { match: (_, at, latin) => { url.regex.lastIndex = at; return url.regex.test(latin) ? url.regex.lastIndex : -1; } });
  }
  if (cached.size >= CACHED) cached.delete(cached.keys().next().value!);
  cached.set(key, tables);
  return tables;
}

export function scrub(text: Buffer, values: readonly string[], patterns = true): Buffer {
  const { latin, masks, fields, matches } = masksOf(text, values, patterns);
  let out = '';
  let at = 0;
  for (const [from, to, replacement = MASK] of merge([...masks, ...fields, ...matches])) { out += latin.slice(at, from) + replacement; at = to; }
  return Buffer.from(out + latin.slice(at), 'latin1');
}

export const scrubReach = (values: readonly string[]): number => Math.max(MULTILINE_WINDOW, ...values.map((v) => Buffer.byteLength(v) * 3));

export function scrubPrefix(text: Buffer, values: readonly string[], target: number, final: boolean | 'stable' | 'growing', from = 0): { end: number; bytes: Buffer; continuable: boolean; stale?: true; matches: { at: number; match: string; field: boolean }[] } {
  const lookahead = scrubReach(values);
  const scanned = masksOf(text, values, true);
  const opening = final ? openingAt(text, values, scanned) : text.length;
  let safe = final ? Math.min(opening, text.lastIndexOf(10) + 1) : Math.max(0, text.length - lookahead);
  for (const at of scanned.unfinished) safe = Math.min(safe, at ? text.lastIndexOf(10, at - 1) + 1 : 0);
  const whole = final === true || (final === 'stable' && opening === text.length);
  const ceiling = whole ? text.length : final === 'stable' ? opening : safe;
  const none = { end: 0, bytes: Buffer.alloc(0), continuable: false, matches: [] };
  const { latin, masks, fields, matches } = scanned;
  const found = matched(text, fields, matches);
  const ranges = merge([...masks, ...fields, ...matches]);
  const render = (start: number, stop: number): Buffer => {
    let out = '', at = start;
    for (const [open, close, replacement = MASK] of ranges) {
      if (close <= start) continue;
      if (open >= stop) break;
      out += latin.slice(at, open) + replacement; at = close;
    }
    return Buffer.from(out + latin.slice(at, stop), 'latin1');
  };

  if (from && (ranges.some(([open, close]) => open < from && close > from) || !scrub(text.subarray(0, from), values).equals(render(0, from)))) return { ...none, stale: true };
  if (ceiling <= from) return none;
  const limit = Math.min(from + target, ceiling);
  let end = limit > 0 ? text.lastIndexOf(10, limit - 1) + 1 : 0;

  if (end <= from) {
    const newline = text.indexOf(10, from);
    if (newline >= 0 && newline < ceiling) end = newline + 1;
    else if (whole) end = text.length;
    else return none;
  }

  let forward = false;
  for (;;) {
    const crossing = end < text.length ? ranges.find(([open, close]) => open < end && close >= end) : undefined;
    if (!crossing) break;
    const [open, close] = crossing;

    const before = open ? text.lastIndexOf(10, open - 1) + 1 : 0;
    if (!forward && before > from) { end = before; continue; }
    forward = true;
    const after = text.indexOf(10, close);
    if (after >= 0 && after < ceiling) end = after + 1;
    else if (whole) end = text.length;
    else return none;
  }
  return { end, bytes: render(from, end), continuable: end <= safe, matches: found.flatMap(([match, field]) => {
    const at = match.byteOffset - text.byteOffset;
    return at >= from && at + match.length <= end ? [{ at: at - from, match: match.toString('utf8'), field }] : [];
  }) };
}

function openingAt(bytes: Buffer, values: readonly string[], scanned: ReturnType<typeof masksOf>): number {
  let end = bytes.length;
  const lineOf = (at: number) => at ? bytes.lastIndexOf(10, at - 1) + 1 : 0;

  for (const value of values) {
    const b = Buffer.from(value);
    for (let at = bytes.indexOf(b[0]!, Math.max(0, bytes.length - b.length + 1)); at >= 0; at = bytes.indexOf(b[0]!, at + 1)) {
      if (bytes.subarray(at).equals(b.subarray(0, bytes.length - at))) { end = Math.min(end, lineOf(at)); break; }
    }
  }
  const { latin, hits } = scanned;
  for (const [at, candidates] of hits) {
    const start = lineOf(at);
    if (start >= end || bytes.length - start >= MULTILINE_WINDOW) continue;
    const nl = latin.indexOf('\n', at);
    if (nl >= 0) {

      try { JSON.parse(latin.slice(start, nl)); continue; } catch { }
    }
    const window = latin.slice(start, start + MULTILINE_WINDOW);
    for (const rule of candidates) if (rule.multiline && ![...window.matchAll(rule.regex)].some((m) => m.index! <= at - start && m.index! + m[0].length > at - start)) {
      end = Math.min(end, start); break;
    }
  }
  return end;
}

export function patternMatches(text: Buffer): [match: Buffer, field: boolean][] {
  const { fields, matches } = masksOf(text, [], true);
  return matched(text, fields, matches);
}
function matched(text: Buffer, fields: Range[], matches: Range[]): [match: Buffer, field: boolean][] {

  const covered = merge(fields);
  const found: [Buffer, boolean][] = [];
  let last: Range | undefined;
  for (const range of matches.sort((a, b) => a[0] - b[0] || a[1] - b[1])) {
    if (last && range[0] === last[0] && range[1] === last[1]) continue;
    last = range;
    let [low, high] = [0, covered.length];
    while (low < high) { const mid = (low + high) >> 1; if (covered[mid]![1] <= range[0]) low = mid + 1; else high = mid; }
    found.push([text.subarray(range[0], range[1]), low < covered.length && covered[low]![0] < range[1]]);
  }
  return found;
}

function masksOf(text: Buffer, values: readonly string[], patterns: boolean): { latin: string; masks: Range[]; fields: Range[]; matches: Range[]; hits: [number, Rule[]][]; unfinished: number[] } {
  const latin = text.toString('latin1');
  const { bits, byValue, short } = tablesFor(values);
  const masks: Range[] = [];
  const hits: [number, Rule[]][] = [];
  const fields: number[] = [];
  let key = FOLD[text[0] ?? 0]! << 8 | FOLD[text[1] ?? 0]!;

  for (let i = 2; i < text.length; i++) {
    key = (key << 8 | FOLD[text[i]!]!) & 0xffffff;
    if (!marked(bits, key)) continue;

    if (patterns) for (const needle of keywords.get(key) ?? []) if (needle.match(text, i - 2, latin) > 0) { if (needle.field) fields.push(i - 2); else hits.push([i - 2, needle.rules!]); }
    for (const needle of byValue.get(key) ?? []) { const end = needle.match(text, i - 2, latin); if (end > 0) masks.push([i - 2, end]); }
  }
  for (const form of short) for (let at = text.indexOf(form); at >= 0; at = text.indexOf(form, at + 1)) masks.push([at, at + form.length]);

  const unfinished: number[] = [];
  return { latin, masks, fields: patterns ? fieldRanges(latin, fields, MASK, unfinished) : [], matches: patterns ? patternRanges(latin, hits) : [], hits, unfinished };
}

function forms(value: Buffer): Buffer[] {
  const out = new Set([value.toString('latin1')]);
  for (const lead of [0, 1]) {
    const b64 = Buffer.concat([Buffer.alloc(lead), value]).toString('base64');
    const core = b64.slice(Math.ceil((8 * lead) / 6), Math.floor((8 * (lead + value.length)) / 6));
    if (core) out.add(core).add(core.replaceAll('+', '-').replaceAll('/', '_'));
  }
  return [...out].map((form) => Buffer.from(form, 'latin1'));
}

const URL_BYTE = Array.from({ length: 256 }, (_, b) => {
  const c = String.fromCharCode(b);
  if (/[A-Za-z0-9\-_.~]/.test(c)) return { lower: c.toLowerCase(), source: c === '.' ? '\\.' : c };
  const hex = b.toString(16).padStart(2, '0');
  return { lower: `%${hex}`, source: `%${hex.replace(/[a-f]/g, (h) => `[${h}${h.toUpperCase()}]`)}` };
});

function urlForm(value: Buffer): { head: string; regex: RegExp } | undefined {
  if (value.every((b) => URL_BYTE[b]!.lower.length === 1)) return undefined;
  const head = [...value.subarray(0, 3)].map((b) => URL_BYTE[b]!.lower).join('').slice(0, 3);
  if (head.length < 3) return undefined;
  return { head, regex: new RegExp([...value].map((b) => URL_BYTE[b]!.source).join(''), 'y') };
}

function merge(ranges: Range[]): Range[] {

  ranges.sort((a, b) => a[0] - b[0] || b[1] - a[1] || Number(b[2] !== undefined) - Number(a[2] !== undefined));
  const merged: Range[] = [];
  for (const [from, to, replacement] of ranges) {
    const last = merged.at(-1);

    if (last && from <= last[1]) { if (to > last[1]) [last[1], last[2]] = [to, undefined]; }
    else merged.push([from, to, replacement]);
  }
  return merged;
}

function patternRanges(text: string, hits: [number, Rule[]][]): Range[] {
  const windows = new Map<number, Set<Rule>>();
  for (const [at, found] of hits) {
    const start = at > 0 ? text.lastIndexOf('\n', at - 1) + 1 : 0;
    const set = windows.get(start) ?? new Set();
    for (const rule of found) set.add(rule);
    windows.set(start, set);
  }
  const ranges: Range[] = [];
  for (const [start, found] of windows) {
    const lineEnd = text.indexOf('\n', start);
    for (const rule of found) {
      const end = rule.multiline ? Math.min(text.length, start + MULTILINE_WINDOW) : lineEnd < 0 ? text.length : lineEnd;
      for (const m of text.slice(start, end).matchAll(rule.regex)) {
        const group = rule.group === 'first' ? m.findIndex((g, n) => n > 0 && g) : rule.group;
        const [from, to] = m.indices![group > 0 ? group : 0]!;

        const quoted = to - from > 1 && text[start + from] === '"' && text[start + to - 1] === '"' ? 1 : 0;
        ranges.push([start + from + quoted, start + to - quoted]);
      }
    }
  }
  return ranges;
}

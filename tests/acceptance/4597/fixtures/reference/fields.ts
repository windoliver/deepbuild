// The header, field-name and auth-scheme rules are ported from makecindy/cindy
// apps/desktop/src/main/log-upload/redact.ts at commit 82d44ec3eedb923e268ae963114a09849ee62655.
//
// Copyright 2026 XD Inc.
// Licensed under the Apache License, Version 2.0 (the "License"); you may not use this file except in
// compliance with the License. You may obtain a copy of the License at
// http://www.apache.org/licenses/LICENSE-2.0
// Unless required by applicable law or agreed to in writing, software distributed under the License is
// distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and limitations under the License.
//
// Changed from the original: names are split into parts and a secret word must be a whole part, so
// `input_tokens` keeps its value; the rules are a scan from keyword hits instead of regexes, and keep the
// field name and quotes with the value masked; Cindy's email, home-path and URL-query rules are not ported.

export const FIELD_TRIGGERS = ['passw', 'pwd', 'secret', 'token', 'key', 'credential', 'authorization', 'cookie'];

const WORDS = new Set(['password', 'passwd', 'pwd', 'secret', 'token', 'credential', 'credentials', 'authorization', 'cookie']);

const PAIRS = [['api', 'key'], ['access', 'key'], ['client', 'secret'], ['private', 'key'], ['session', 'key']];
for (const [a, b] of PAIRS) WORDS.add(a! + b!);
const HEADERS = new Set(['authorization', 'proxy-authorization', 'cookie', 'set-cookie', 'x-api-key']);
const SCHEME = /(?:bearer|basic|digest|negotiate|ntlm|token|bot|apikey|aws4-hmac-sha256)(?=[ \t\r\n]|$)/iy;
const JSON_LITERAL = /(?:-?\d[\d.eE+-]*|true|false|null)(?=[\s,}\]\\]|$)/y;

const JSON_WORD = /[-\dtfn]/;
const JSON_ESCAPE = /^(?:[bfnrt]|u[\da-f]{4})/i;

const MAX_TYPE = 256;

const TYPE_WORDS = 3;

const FILE_TYPES = new Set(['c', 'cc', 'cfg', 'cjs', 'conf', 'cpp', 'cs', 'css', 'dart', 'ex', 'exs', 'go', 'h', 'hpp', 'html', 'ini',
  'java', 'js', 'json', 'jsx', 'kt', 'log', 'lua', 'md', 'mjs', 'php', 'pl', 'proto', 'py', 'rb', 'rs', 'scala', 'sh', 'sql', 'svelte',
  'swift', 'tf', 'toml', 'ts', 'tsx', 'txt', 'vue', 'xml', 'yaml', 'yml', 'zig']);

const POSITION = /\d+(?::\d+)?(?![\w.])/y;

const OPERATOR = '#<>=!|&?-+*/%^~:';

const COMPOUND = /(?:\?\?|\|\||[?+])(?==)|:{1,2}(?=:=)/y;
const STRING_PREFIX = /[bfru]{1,2}(?=\\*["'])/iy;
const sticky = (regex: RegExp, text: string, at: number) => { regex.lastIndex = at; return regex.test(text) ? regex.lastIndex : -1; };
const isQuote = (c: string | undefined) => c === '"' || c === "'" || c === '`';

export type Range = [from: number, to: number, replacement?: string | undefined];

const NAME = Uint8Array.from({ length: 128 }, (_, c) => Number(/[A-Za-z0-9_.-]/.test(String.fromCharCode(c))));
const isNameChar = (c: string | undefined) => c !== undefined && NAME[c.charCodeAt(0)] === 1;
const WORD = /\w/;

const MAX_ESCAPE = 15;

const layered = (n: number) => (n & (n + 1)) === 0;

const SPACED_KEY = 64;
const CLOSERS: Record<string, string> = { ')': '(', ']': '[', '}': '{' };

const named = new Map<string, boolean>();

function secretName(name: string): boolean {
  const known = named.get(name);
  if (known !== undefined) return known;
  const parts = name.split(/[_. :-]+/).flatMap((part) => part.split(/(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])/)).map((part) => part.toLowerCase());
  const secret = parts.some((part, i) => WORDS.has(part) || PAIRS.some(([a, b]) => part === a && parts[i + 1] === b));
  if (named.size >= 4096) named.clear();
  named.set(name, secret);
  return secret;
}

export function fieldRanges(text: string, hits: readonly number[], mask: string, unfinished?: number[]): Range[] {
  const ranges: Range[] = [];
  let read = 0;
  const line = new Line(text);
  const brackets = new Brackets(text);
  const push = (range: Range) => { if (range[1] > range[0] || range[2]) ranges.push(range); read = Math.max(read, range[1]); };
  for (const hit of hits) {
    if (hit < read) continue;
    let start = hit;

    while (start > read && isNameChar(text[start - 1]) && !(text[start - 2] === '\\' && text[start - 1] !== 'u' && escaped(text, start - 1, (line.end(hit), line.escape)))) start--;
    let at = hit;

    while (isNameChar(text[at]) || (text[at] === ':' && text[at + 1] === ':' && isNameChar(text[at + 2]))) at += text[at] === ':' ? 2 : 1;
    if (text[start - 1] === ' ' || text[at] === ' ') [start, at] = spacedKey(text, start, at, read);
    read = at;
    let name = text.slice(start, at);

    if (text[start - 1] === '\\') {
      const skip = JSON_ESCAPE.exec(name)?.[0].length ?? 0;
      if (skip && secretName(name.slice(skip))) [start, name] = [start + skip, name.slice(skip)];
    }
    if (!secretName(name)) continue;

    const ldif = text.startsWith('::', at) && (text[at + 2] === ' ' || text[at + 2] === '\t');
    if (ldif) at++;
    else if (text.startsWith('::', at) && !'=:'.includes(text[at + 2] ?? '=')) continue;

    const before = text[start - 1];
    let slashes = 0;
    if (isQuote(before)) while (slashes < MAX_ESCAPE && text[start - 2 - slashes] === '\\') slashes++;
    const keyQuote = isQuote(before) && layered(slashes) ? '\\'.repeat(slashes) + before : '';
    const quotedKey = keyQuote !== '' && text.startsWith(keyQuote, at);
    if (quotedKey) at += keyQuote.length;

    const member = !quotedKey && (text[at] === '?' || text[at] === '!') && text[at + 1] === ':';
    if (member) at++;
    const spaced = text[at] === ' ' || text[at] === '\t';
    at = skipBlanks(text, at);

    if (!quotedKey) at = Math.max(at, sticky(COMPOUND, text, at));
    const separator = text[at];
    if (separator !== ':' && separator !== '=') continue;

    if (separator === ':' && FILE_TYPES.has(name.slice(name.lastIndexOf('.') + 1).toLowerCase()) && sticky(POSITION, text, at + 1) > 0) continue;

    if (separator === '=' && text[at + 1] === '=') continue;

    const colon = separator === ':' && (text[at + 1] === ' ' || text[at + 1] === '\t');
    const arrow = separator === '=' && text[at + 1] === '>';
    if (arrow || (separator === ':' && text[at + 1] === '=')) at++;

    if (separator === '=' && !spaced && (text[at + 1] === ' ' || text[at + 1] === '\t')) continue;
    at = skipBlanks(text, at + 1);
    const eol = line.end(at);
    if (at >= eol) continue;

    if (!quotedKey && separator === ':' && HEADERS.has(name.toLowerCase())) { ranges.push([at, eol]); continue; }

    if (ldif) {
      let end = eol;
      for (;;) {
        const next = text.startsWith('\r\n', end) ? end + 2 : text[end] === '\n' ? end + 1 : -1;
        if (next < 0 || text[next] !== ' ' || text[next + 1] === ' ') break;
        const newline = text.indexOf('\n', next);
        end = newline < 0 ? text.length : text[newline - 1] === '\r' ? newline - 1 : newline;
      }
      push([at, end]);
      continue;
    }

    const url = text.startsWith('://', start - 3) || text.startsWith(':\\/\\/', start - 5);

    if (!quotedKey && !url && !ldif && separator === ':') {
      const type = annotationEnd(text, at, eol);
      if (type > 0) { push([at, type]); at = skipBlanks(text, skipBlanks(text, type) + 1); } else if (member) continue;
      if (at >= eol) continue;
    }

    let tagged = false;

    if (colon) {

      const limit = Math.min(eol, at + MAX_TYPE);
      let v = at;
      let tags = at;
      let count = 0;

      while (v < limit && (text[v] === '!' || text[v] === '&') && !holdsField(text, hits, v, eol)) {
        while (v < limit && text[v] !== ' ' && text[v] !== '\t' && !isQuote(text[v])) v++;
        if (isQuote(text[v])) { v = at; break; }
        tags = v;
        count++;
        v = skipBlanks(text, v);
      }
      let q = v;
      while (q - v < MAX_ESCAPE && text[q] === '\\') q++;

      const opens = v > at && v < eol && isQuote(text[q]) && !' \t);,}]'.includes(text[q + 1] ?? ' ') && text[q + 1] !== text[q];
      const quote = text.slice(v, q + 1);
      const [close, closed] = opens ? closingQuote(text, q + 1, eol, quote) : [0, false];
      if (closed) {
        push([at, tags]);

        if (':='.includes(text[skipBlanks(text, close + quote.length)] ?? '.')) continue;
        at = v;
      } else if (count > 1 && v < eol && !isQuote(text[q])) {

        push([at, tags]);
        if (holdsField(text, hits, v, eol)) continue;
        [at, tagged] = [v, true];
      } else if (v === at && text[at] === '&' && holdsField(text, hits, at, eol)) continue;

    }

    const prefix = sticky(STRING_PREFIX, text, at);
    if (prefix > 0) at = prefix;

    let quoteAt = at;
    while (quoteAt - at < MAX_ESCAPE && text[quoteAt] === '\\') quoteAt++;
    const valueQuote = isQuote(text[quoteAt]) && layered(quoteAt - at) ? text.slice(at, quoteAt + 1) : '';
    if (arrow && !valueQuote) continue;

    const triple = valueQuote.repeat(3);
    if (valueQuote && text.startsWith(triple, at)) {
      const close = text.indexOf(triple, at + triple.length);
      push([at + triple.length, close < 0 || close > eol ? eol : close]);
      continue;
    }

    if (valueQuote && !quotedKey && ');,'.includes(text[quoteAt + 1] ?? '\n')) continue;
    if (valueQuote) {
      const from = at + valueQuote.length;

      push([from, closingQuote(text, from, eol, valueQuote)[0]]);
      continue;
    }
    if (sticky(SCHEME, text, at) > 0) { push([at, eol]); continue; }

    const json = quotedKey && keyQuote.endsWith('"') ? `${keyQuote}${mask}${keyQuote}` : undefined;

    let scan = at;
    if (!tagged && (text[at] === '{' || text[at] === '[')) {

      let escape = keyQuote.slice(0, -1);

      if (!quotedKey) {
        let quote = skipBlanks(text, at + 1);

        for (let k = quote; text[k] === '\\'; quote = k = skipBlanks(text, k + 1)) {
          while (text[k] === '\\') k++;
          if (!'ntr'.includes(text[k]!)) break;
        }
        let after = quote;
        while (after - quote < MAX_ESCAPE && text[after] === '\\') after++;
        if (after > quote && text[after] === '"' && layered(after - quote)) escape = text.slice(quote, after);
      }
      const [far, closed] = json && !escape && !line.quoted ? brackets.end(at) : [-1, false];
      if (closed) { push([at, far, json]); continue; }

      if (far >= 0 && (far >= text.length || /^\s*$/.test(text.slice(far)))) unfinished?.push(start);
      const [end, ended] = nestedEnd(text, at, escape && (json || !quotedKey) ? line.newline : eol, escape);

      let next = end;
      while (text[next] === '\\') next++;
      if (!(ended && !quotedKey && end < eol && !isQuote(text[next]) && !' \t\r\f\v;,.)]}'.includes(text[end]!))) {
        push(ended ? [at, end, json] : [at, Math.max(end, far)]);
        continue;
      }
      scan = end;
    }

    const words = colon && !url;
    const nextWord = (end: number) => {
      const next = skipBlanks(text, end);
      if (next >= eol || OPERATOR.includes(text[next]!) || ' \t\r\f\v;,"\'`)]}\\'.includes(text[next]!)) return -1;
      return holdsField(text, hits, next, eol) ? -1 : next;
    };
    const literal = json ? sticky(JSON_LITERAL, text, at) : -1;
    const after = literal > 0 && words && (text[literal] === ' ' || text[literal] === '\t') ? nextWord(literal) : -1;
    if (literal > 0 && after < 0) { push([at, literal, json]); continue; }

    const query = text[start - 1] === '?' || text[start - 1] === '&' || (text.startsWith('u0026', start - 5) && text[start - 6] === '\\');

    const stops = url ? ' \t\r\f\v"\'`<>' : ' \t\r\f\v;,"\'`';
    const open: string[] = [];
    let end = scan;
    for (;;) {
      if (words && (text[end] === ' ' || text[end] === '\t')) {
        const next = nextWord(end);
        if (next >= 0) end = next;
      }
      if (!(end < eol && !stops.includes(text[end]!) && !(text[end] === '&' && (query || (end === at && !words))))) break;
      const c = text[end]!;
      if ((url && '/?#'.includes(c)) || (query && c === '#')) break;
      if (c in CLOSERS && open.at(-1) !== CLOSERS[c]) {

        let next = end;
        while (next < eol && ')]}.!?:'.includes(text[next]!)) next++;
        if (next === eol || ' \t\r\f\v;,"\''.includes(text[next]!)) break;
        end = next;
        continue;
      }
      if (c in CLOSERS) open.pop();
      else if (c === '(' || c === '[' || c === '{') open.push(c);
      if (c !== '\\') { end++; continue; }

      let j = end;
      while (j < eol && text[j] === '\\') j++;
      const n = j - end;
      const p = line.escape;
      if ((query && text.startsWith('u0026', j)) || (url && text[j] === '/')) break;
      if (words && (j >= eol || text[j] === '"')) break;
      if (j < eol && text[j] === '"') {
        const kind = layer(n, p);
        if (kind !== 'outer') end = j - (kind === 'quote' ? p : 2 * p + 1);
        break;
      }

      if (j < eol && text[j] === "'") { end += n - (n % (p ? p + 1 : 2)); break; }
      end = Math.min(j + 1, eol);
    }

    if (url) {
      const value = text.slice(at, end);
      const host = value.lastIndexOf('@');
      if (host >= 0) end = at + host;
      else if (/^\d+(?:[.,;:!?)\]]|$)/.test(value)) continue;
    }

    while (end > at && '.!?:'.includes(text[end - 1]!) && (end === eol || ' \t\r\n'.includes(text[end]!))) end--;
    push([at, end]);
  }
  return ranges;
}

function firstHit(hits: readonly number[], at: number): number {
  let [lo, hi] = [0, hits.length];
  while (lo < hi) { const mid = (lo + hi) >> 1; if (hits[mid]! < at) lo = mid + 1; else hi = mid; }
  return lo;
}

function holdsField(text: string, hits: readonly number[], from: number, eol: number): boolean {
  let h = firstHit(hits, from);
  for (let k = from; k < eol && text[k] !== ' ' && text[k] !== '\t' && h < hits.length;) {
    if (!isNameChar(text[k])) { k++; continue; }
    const name = k;
    while (isNameChar(text[k])) k++;
    let hit = false;
    for (; h < hits.length && hits[h]! < k; h++) hit ||= hits[h]! >= name;
    if (hit && fieldAt(text, name, k)) return true;
  }
  return false;
}

function fieldAt(text: string, start: number, end: number): boolean {
  const name = text.slice(start, end);
  const skip = text[start - 1] === '\\' ? JSON_ESCAPE.exec(name)?.[0].length ?? 0 : 0;
  if (!secretName(name) && !(skip && secretName(name.slice(skip)))) return false;

  let close = end;
  while (close - end < MAX_ESCAPE && text[close] === '\\') close++;
  const at = skipBlanks(text, isQuote(text[close]) ? close + 1 : end);
  const c = text[at];
  return c === ':' || c === '=' || sticky(COMPOUND, text, at) > 0 || ((c === '?' || c === '!') && text[at + 1] === ':');
}

function spacedKey(text: string, start: number, at: number, read: number): [number, number] {
  let from = start;
  let to = at;
  while (from > read && start - from < SPACED_KEY && (isNameChar(text[from - 1]) || text[from - 1] === ' ')) from--;
  while (to - at < SPACED_KEY && (isNameChar(text[to]) || text[to] === ' ')) to++;
  const separator = text[skipBlanks(text, to + 1)];
  return isQuote(text[from - 1]) && text[to] === text[from - 1] && (separator === ':' || separator === '=') ? [from, to] : [start, at];
}

function escaped(text: string, at: number, p: number): boolean {
  let n = 0;
  while (text[at - 1 - n] === '\\') n++;
  return n % (p + 1) === 0 && (n / (p + 1)) % 2 === 1;
}

class Line {

  newline = -1;
  private start = 0;
  private json = false;
  private apostrophes = false;
  private pos = 0;

  private open: [quote: number, stop: number, from: number][] = [];

  get quoted(): boolean { return this.json && this.open.length > 0; }

  escape = 0;
  constructor(private readonly text: string) {}

  end(at: number): number {
    const text = this.text;
    if (this.newline < at) {
      this.start = text.lastIndexOf('\n', at - 1) + 1;
      this.newline = Math.min(text.indexOf('\n', at) >>> 0, text.length);

      let first = skipBlanks(text, this.start);
      const second = text[skipBlanks(text, first + 1)];
      this.json = (text[first] === '{' && second !== undefined && '"\'}'.includes(second)) || (text[first] === '[' && second !== undefined && '{["\']'.includes(second))
        || (text[first] === '"' && prettyLine(text, first, this.newline));
      this.apostrophes = second === "'";

      for (let k = first; !this.json && k < this.newline - 1; k++) {
        if ((text[k] === '{' && text[k + 1] === '"') || (text[k] === '[' && (text[k + 1] === '{' || text[k + 1] === '"'))) [first, this.json] = [k, true];
      }
      [this.pos, this.open] = [this.json ? first : this.start, []];
    }
    const eol = this.newline - (text[this.newline - 1] === '\r' ? 1 : 0);
    this.escape = 0;
    if (!this.json) return eol;
    const open = this.open;
    while (this.pos < at) {
      const c = text[this.pos]!;
      const top = open.at(-1)?.[0];
      if (top === -1) {
        if (c === "'") open.pop();
        this.pos += c === '\\' ? 2 : 1;
        continue;
      }
      if (c === "'" && top === undefined && this.apostrophes) { open.push([-1, -1, this.pos + 1]); this.pos++; continue; }
      if (c !== '\\' && c !== '"') { this.pos++; continue; }
      let j = this.pos;
      while (j < eol && text[j] === '\\') j++;
      const run = this.pos;
      const n = j - run;
      this.pos = j + 1;
      if (text[j] !== '"') continue;

      if (top === undefined) { if (n % 2 === 0) open.push([0, -1, this.pos]); }
      else if (layer(n, top) === 'quote') open.pop();
      else if (layer(n, 2 * top + 1) === 'quote') { if (stringStarts(text, run, open.at(-1)![2])) open.push([2 * top + 1, -1, this.pos]); }
      else if (layer(n, top) === 'outer') while (open.length && layer(n, open.pop()![0]) !== 'quote');
    }

    for (let level = open.length - 1; level >= 0; level--) {
      const string = open[level]!;
      if (string[1] < at) string[1] = stringEnd(text, Math.max(at, this.pos), eol, string[0]);

      let quote = at;
      while (text[quote] === '\\') quote++;
      const own = string[0] < 0 ? text[at] === "'" : text[quote] === '"' && layer(quote - at, string[0]) === 'quote';
      const after = string[1] === at && own ? skipBlanks(text, quote + 1) : -1;

      const newline = string[1] === at && quote > at && (text[quote] === 'n' || text[quote] === 'r');
      if (string[1] > at || newline || (after >= 0 && (after >= eol || ',}]:'.includes(text[after]!)))) { this.escape = Math.max(string[0], 0); return string[1]; }
    }
    this.escape = 0;
    return eol;
  }
}

function stringStarts(text: string, run: number, from: number): boolean {
  let k = run - 1;
  while (k >= from) {
    if (text[k] === ' ' || text[k] === '\t') k--;

    else if ('ntr'.includes(text[k]!) && text[k - 1] === '\\') { k--; while (k >= from && text[k] === '\\') k--; }
    else break;
  }
  return k >= from && '{[,:'.includes(text[k]!);
}

function prettyLine(text: string, first: number, newline: number): boolean {
  let i = first + 1;
  while (i < newline && text[i] !== '"') i += text[i] === '\\' ? 2 : 1;
  if (i >= newline) return false;
  let next = skipBlanks(text, i + 1);
  if (text[next] === ':') return true;
  if (text[next] === ',') next = skipBlanks(text, next + 1);
  if (text[next] === '\r') next++;
  return next >= newline;
}

function stringEnd(text: string, from: number, eol: number, p: number): number {
  let i = from;
  if (p < 0) {
    while (i < eol && text[i] !== "'" && !(text[i] === '\\' && (text[i + 1] === 'n' || text[i + 1] === 'r'))) i += text[i] === '\\' ? 2 : 1;
    return Math.min(i, eol);
  }
  while (i < eol) {
    if (text[i] !== '\\' && text[i] !== '"') { i++; continue; }
    let j = i;
    while (j < eol && text[j] === '\\') j++;
    const n = j - i;

    if (text[j] === '"') {
      const kind = layer(n, p);
      if (kind === 'quote') return j - p;
      if (kind === 'outer') return i;

    } else if (n && (text[j] === 'n' || text[j] === 'r') && (n % (p + 1) || (n / (p + 1)) % 2)) return n % (p + 1) ? i : j - p - 1;
    i = j + 1;
  }
  return Math.min(i, eol);
}

function annotationEnd(text: string, at: number, eol: number): number {
  const limit = Math.min(eol, at + MAX_TYPE);
  const open: string[] = [];

  let [words, word, member, end] = [0, false, false, at];
  for (let i = at; i < limit; i++) {
    const c = text[i]!;
    if (c === ' ' || c === '\t') { word = false; continue; }
    const top = open.length === 0;
    if (top && !word && !'|&='.includes(c) && !(c === '-' && text[i + 1] === '>')) {
      if (member) [words, member] = [0, false];
      if (++words > TYPE_WORDS) return -1;
    }
    word = true;

    let q = i;
    while (q < limit && text[q] === '\\') q++;
    if (q > i && !isQuote(text[q])) return -1;
    if (isQuote(text[q]) && !(text[q] === "'" && (text[i - 1] === '&' || text[i - 1] === '<'))) {
      const quote = text.slice(i, q + 1);
      const close = text.slice(q + 1, limit).indexOf(quote);
      if (close < 0) return -1;
      i = q + close + quote.length;
      end = i + 1;
      continue;
    }

    if ((c === '=' || c === '-') && text[i + 1] === '>') { i++; word = false; end = i + 1; continue; }

    if (c === '=' && top) {
      const valued = skipBlanks(text, i + 1) < eol || text[i - 1] === ' ' || text[i - 1] === '\t';
      return end > at && text[i + 1] !== '=' && !'!<>'.includes(text[i - 1]!) && valued ? end : -1;
    }
    if (c === '[' || c === '(' || c === '{' || c === '<') {
      if (c === '<' && text[i + 1] === '=') return -1;
      open.push(c);
    } else if (c === ']' || c === ')' || c === '}' || c === '>') {
      if (open.pop() !== { ']': '[', ')': '(', '}': '{', '>': '<' }[c]) return -1;
    } else if (top && (c === ',' || c === ';' || c === '#' || (c === '/' && text[i + 1] === '/'))) return -1;
    if (c === '|' || c === '&') [word, member] = [false, member || top];
    end = i + 1;
  }
  return -1;
}

function skipBlanks(text: string, at: number): number {
  while (text[at] === ' ' || text[at] === '\t') at++;
  return at;
}

function nestedEnd(text: string, from: number, limit: number, escape: string): [number, boolean] {
  let depth = 0;
  for (let i = from; i < limit; i++) {
    const c = text[i]!;
    if (c === '\\' || c === '"' || (!escape && isQuote(c))) {
      let j = i;
      while (j < limit && text[j] === '\\') j++;
      const quote = text[j];
      if (j >= limit || !(quote === '"' || (!escape && isQuote(quote)))) { i = j; continue; }
      const kind = layer(j - i, escape.length);
      if (kind === 'outer') return [i, false];
      if (kind === 'escaped') { i = j; continue; }
      const [close, closed] = closingQuote(text, j + 1, limit, escape + quote);
      if (!closed) return [close, false];
      i = close + escape.length;
    } else if (c === '{' || c === '[') depth++;
    else if ((c === '}' || c === ']') && --depth === 0) return [i + 1, true];
  }
  return [limit, false];
}

function closingQuote(text: string, from: number, end: number, quote: string): [number, boolean] {
  const p = quote.length - 1;
  const q = quote[p]!;
  for (let i = from; i < end; i++) {
    if (text[i] !== '\\' && text[i] !== q) continue;

    if (!p && q === "'" && text[i] === q && text[i + 1] === q && i > from && i + 2 < end && WORD.test(text[i - 1]!) && WORD.test(text[i + 2]!)) { i++; continue; }
    let j = i;
    while (j < end && text[j] === '\\') j++;
    if (j >= end || text[j] !== q) { i = j; continue; }
    const kind = layer(j - i, p);
    if (kind === 'outer') return [i, false];
    if (kind === 'quote') return [j - p, true];
    i = j;
  }
  return [end, false];
}

function layer(n: number, p: number): 'quote' | 'escaped' | 'outer' {
  if (n < p || (n - p) % (p + 1)) return 'outer';
  return ((n - p) / (p + 1)) % 2 ? 'escaped' : 'quote';
}

class Brackets {
  private pos = 0;
  private readonly closer = new Map<number, number>();
  constructor(private readonly text: string) {}

  end(at: number): [number, boolean] {
    if (at < this.pos) { const close = this.closer.get(at); return close === undefined ? [-1, false] : [close, true]; }
    const text = this.text;
    const open: number[] = [];

    let good = at;

    let expect: 'key' | 'colon' | 'value' | 'after' = 'value';
    let empty = false;
    for (this.pos = at; this.pos < text.length; this.pos++) {
      const c = text[this.pos]!;
      if (c === ' ' || c === '\t' || c === '\r' || c === '\n') continue;
      if (c === ',') {
        if (expect !== 'after') return [good, false];
        [expect, good] = [text[open.at(-1)!] === '{' ? 'key' : 'value', this.pos + 1];
        continue;
      }
      if (c === ':') { if (expect !== 'colon') return [good, false]; [expect, good] = ['value', this.pos + 1]; continue; }
      if (c === '}' || c === ']') {
        const opener = open.pop()!;
        if ((expect !== 'after' && !empty) || text[opener] !== (c === '}' ? '{' : '[')) return [good, false];
        this.closer.set(opener, this.pos + 1);
        if (opener === at) return [++this.pos, true];
        [expect, empty, good] = ['after', false, this.pos + 1];
        continue;
      }
      if (expect === 'key' ? c !== '"' : expect !== 'value') return [good, false];
      if (c === '{' || c === '[') { open.push(this.pos); [expect, empty, good] = [c === '{' ? 'key' : 'value', true, this.pos + 1]; continue; }
      empty = false;
      if (c === '"') {

        let i = this.pos + 1;
        while (i < text.length && text[i] !== '"' && text[i] !== '\n') i += text[i] === '\\' && text[i + 1] !== '\n' ? 2 : 1;
        if (text[i] !== '"') { this.pos = i; return [i, false]; }
        this.pos = i;
        if (expect === 'key') expect = 'colon';
        else [expect, good] = ['after', i + 1];
        continue;
      }
      const word = JSON_WORD.test(c) ? sticky(JSON_LITERAL, text, this.pos) : -1;
      if (word < 0) return [good, false];
      [this.pos, expect, good] = [word - 1, 'after', word];
    }
    return [this.pos, false];
  }
}

import { inflateSync } from 'node:zlib';

export type P2 = [number, number];
export interface Subpath { points: P2[]; closed: boolean }
export interface PdfPath { item: string | null; subpaths: Subpath[]; fill: boolean; stroke: boolean; width: number; join: number; order: number }
export interface PdfImage { item: string | null; pixels: [number, number]; size: [number, number]; dpi: number; order: number }
export interface PdfPage { mediaBox: [number, number, number, number]; paths: PdfPath[]; images: PdfImage[]; texts: { item: string | null; order: number }[] }

export const MM_PER_PT = 25.4 / 72;

class Ref { readonly num: number; constructor(num: number) { this.num = num; } }
class Name { readonly name: string; constructor(name: string) { this.name = name; } }
class Op { readonly op: string; constructor(op: string) { this.op = op; } }
type Value = number | boolean | null | string | Name | Ref | Op | Value[] | Dict;
interface Dict { [key: string]: Value }
interface Stream { dict: Dict; data: Buffer }

const WHITE = new Set([0, 9, 10, 12, 13, 32]);
const DELIM = new Set('()<>[]{}/%'.split('').map((c) => c.charCodeAt(0)));

class Lexer {
  at: number;
  readonly b: Buffer;
  constructor(b: Buffer, at = 0) { this.b = b; this.at = at; }
  skip(): void {
    for (;;) {
      while (this.at < this.b.length && WHITE.has(this.b[this.at]!)) this.at++;
      if (this.b[this.at] !== 0x25) return;
      while (this.at < this.b.length && this.b[this.at] !== 10 && this.b[this.at] !== 13) this.at++;
    }
  }
  token(): Value | undefined {
    this.skip();
    if (this.at >= this.b.length) return undefined;
    const c = this.b[this.at]!;
    if (c === 0x2f) {
      let s = '';
      this.at++;
      while (this.at < this.b.length && !WHITE.has(this.b[this.at]!) && !DELIM.has(this.b[this.at]!)) {
        if (this.b[this.at] === 0x23) { s += String.fromCharCode(parseInt(this.b.toString('latin1', this.at + 1, this.at + 3), 16)); this.at += 3; } else s += String.fromCharCode(this.b[this.at++]!);
      }
      return new Name(s);
    }
    if (c === 0x28) return this.literal();
    if (c === 0x3c && this.b[this.at + 1] === 0x3c) { this.at += 2; return this.dict(); }
    if (c === 0x3c) {
      const end = this.b.indexOf(0x3e, this.at);
      const hex = this.b.toString('latin1', this.at + 1, end).replace(/\s+/g, '');
      this.at = end + 1;
      return Buffer.from(hex.length % 2 ? `${hex}0` : hex, 'hex').toString('latin1');
    }
    if (c === 0x5b) { this.at++; return this.array(); }
    if (c === 0x5d || c === 0x3e || c === 0x7b || c === 0x7d) { this.at += c === 0x3e ? 2 : 1; return new Op(String.fromCharCode(c)); }
    let s = '';
    while (this.at < this.b.length && !WHITE.has(this.b[this.at]!) && !DELIM.has(this.b[this.at]!)) s += String.fromCharCode(this.b[this.at++]!);
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(s)) return Number(s);
    if (s === 'true' || s === 'false') return s === 'true';
    if (s === 'null') return null;
    return new Op(s);
  }
  literal(): string {
    let depth = 0, s = '';
    this.at++;
    for (; this.at < this.b.length; this.at++) {
      const c = this.b[this.at]!;
      if (c === 0x5c) {
        const n = this.b[++this.at]!;
        const map: Record<number, string> = { 110: '\n', 114: '\r', 116: '\t', 98: '\b', 102: '\f', 40: '(', 41: ')', 92: '\\' };
        if (map[n] !== undefined) s += map[n];
        else if (n >= 0x30 && n <= 0x37) {
          let oct = '';
          while (oct.length < 3 && this.b[this.at]! >= 0x30 && this.b[this.at]! <= 0x37) oct += String.fromCharCode(this.b[this.at++]!);
          this.at--;
          s += String.fromCharCode(parseInt(oct, 8));
        } else if (n === 13 && this.b[this.at + 1] === 10) this.at++;
        continue;
      }
      if (c === 0x28) depth++;
      if (c === 0x29 && depth-- === 0) { this.at++; return s; }
      s += String.fromCharCode(c);
    }
    return s;
  }
  value(): Value | undefined {
    const t = this.token();
    if (typeof t !== 'number') return t;
    const save = this.at;
    const g = this.token();
    const r = this.token();
    if (typeof g === 'number' && r instanceof Op && r.op === 'R') return new Ref(t);
    this.at = save;
    return t;
  }
  array(): Value[] {
    const out: Value[] = [];
    for (;;) {
      const v = this.value();
      if (v === undefined || (v instanceof Op && v.op === ']')) return out;
      out.push(v);
    }
  }
  dict(): Dict {
    const out: Dict = {};
    for (;;) {
      const k = this.value();
      if (k === undefined || (k instanceof Op && k.op === '>')) return out;
      if (!(k instanceof Name)) continue;
      const v = this.value();
      if (v === undefined) return out;
      out[k.name] = v;
    }
  }
}

function decode(s: Stream, label: string): Buffer {
  const f = s.dict['Filter'];
  const filters = f === undefined ? [] : Array.isArray(f) ? f : [f];
  let data = s.data;
  for (const one of filters) {
    if (!(one instanceof Name) || one.name !== 'FlateDecode') throw Error(`${label}: its filter ${one instanceof Name ? one.name : String(one)} is not read here; this reader decodes FlateDecode`);
    data = inflateSync(data);
  }
  return data;
}

class Doc {
  objects = new Map<number, Value | Stream>();
  constructor(b: Buffer) {
    const text = b.toString('latin1');
    const heads = [...text.matchAll(/(?<![0-9])(\d+)\s+(\d+)\s+obj\b/g)];
    const pending: { num: number; dict: Dict; start: number }[] = [];
    for (const m of heads) {
      const lex = new Lexer(b, m.index! + m[0].length);
      const v = lex.value();
      if (v === undefined) continue;
      const save = lex.at;
      const next = lex.token();
      if (next instanceof Op && next.op === 'stream' && isDict(v)) {
        let start = lex.at;
        if (b[start] === 13) start++;
        if (b[start] === 10) start++;
        pending.push({ num: Number(m[1]), dict: v, start });
        this.objects.set(Number(m[1]), { dict: v, data: Buffer.alloc(0) });
      } else {
        lex.at = save;
        this.objects.set(Number(m[1]), v);
      }
    }
    for (const p of pending) {
      const len = this.resolve(p.dict['Length']);
      const n = typeof len === 'number' ? len : b.indexOf('endstream', p.start) - p.start;
      this.objects.set(p.num, { dict: p.dict, data: b.subarray(p.start, p.start + n) });
    }
    for (const [, o] of [...this.objects]) {
      if (!isStream(o) || nameOf(o.dict['Type']) !== 'ObjStm') continue;
      const data = decode(o, 'an object stream');
      const first = Number(o.dict['First']);
      const lex = new Lexer(data);
      const index: [number, number][] = [];
      for (let k = 0; k < Number(o.dict['N']); k++) index.push([Number(lex.token()), Number(lex.token())]);
      for (const [num, off] of index) {
        if (this.objects.has(num)) continue;
        const v = new Lexer(data, first + off).value();
        if (v !== undefined) this.objects.set(num, v);
      }
    }
  }
  resolve(v: Value | Stream | undefined): Value | Stream | undefined {
    let out = v;
    for (let k = 0; out instanceof Ref && k < 32; k++) out = this.objects.get(out.num);
    return out;
  }
  dictOf(v: Value | Stream | undefined): Dict {
    const r = this.resolve(v);
    return isStream(r) ? r.dict : isDict(r) ? r : {};
  }
}

const isStream = (v: unknown): v is Stream => typeof v === 'object' && v !== null && 'dict' in v && 'data' in v && Buffer.isBuffer((v as Stream).data);
const isDict = (v: unknown): v is Dict => typeof v === 'object' && v !== null && !Array.isArray(v) && !(v instanceof Name) && !(v instanceof Ref) && !(v instanceof Op) && !isStream(v);
const nameOf = (v: unknown): string | null => (v instanceof Name ? v.name : null);

type M = [number, number, number, number, number, number];
const times = (a: M, b: M): M => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]];
const apply = (m: M, x: number, y: number): P2 => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

interface Gs { ctm: M; width: number; join: number }

function bezier(p0: P2, p1: P2, p2: P2, p3: P2): P2[] {
  const out: P2[] = [];
  for (let k = 1; k <= 16; k++) {
    const t = k / 16, u = 1 - t;
    out.push([u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0], u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]]);
  }
  return out;
}

function pagesOf(doc: Doc): Dict[] {
  const catalogs = [...doc.objects.values()].filter((o) => isDict(o) && nameOf(o['Type']) === 'Catalog') as Dict[];
  const root = catalogs[catalogs.length - 1];
  if (!root) throw Error('the PDF has no catalog');
  const out: Dict[] = [];
  const walk = (node: Dict, inherited: Dict): void => {
    const own: Dict = { ...inherited };
    for (const key of ['MediaBox', 'Resources']) if (node[key] !== undefined) own[key] = node[key]!;
    if (nameOf(node['Type']) === 'Page') { out.push({ ...node, ...own }); return; }
    const kids = doc.resolve(node['Kids']);
    if (Array.isArray(kids)) for (const k of kids) walk(doc.dictOf(k), own);
  };
  walk(doc.dictOf(root['Pages']), {});
  return out;
}

export function readPdf(file: Buffer): PdfPage[] {
  if (file.toString('latin1', 0, 5) !== '%PDF-') throw Error('not a PDF: it does not start with %PDF-');
  const doc = new Doc(file);
  return pagesOf(doc).map((page, n) => {
    const box = doc.resolve(page['MediaBox']);
    if (!Array.isArray(box) || box.length !== 4) throw Error(`page ${n + 1} has no MediaBox`);
    const mediaBox = box.map((v) => Number(doc.resolve(v))) as [number, number, number, number];
    const top = mediaBox[3];
    const toMm = ([x, y]: P2): P2 => [(x - mediaBox[0]) * MM_PER_PT, (top - y) * MM_PER_PT];
    const out: PdfPage = { mediaBox, paths: [], images: [], texts: [] };
    let order = 0;
    const run = (content: Buffer, resources: Dict, start: M, tags: (string | null)[]): void => {
      const lex = new Lexer(content);
      const stack: Gs[] = [];
      let gs: Gs = { ctm: start, width: 1, join: 0 };
      let args: Value[] = [];
      let subpaths: Subpath[] = [];
      let current = null as P2 | null;
      const item = (): string | null => [...tags].reverse().find((t) => t !== null) ?? null;
      const add = (p: P2): void => { subpaths[subpaths.length - 1]!.points.push(toMm(apply(gs.ctm, p[0], p[1]))); current = p; };
      const paint = (fill: boolean, stroke: boolean, close: boolean): void => {
        if (close && subpaths.length) subpaths[subpaths.length - 1]!.closed = true;
        const scale = Math.sqrt(Math.abs(gs.ctm[0] * gs.ctm[3] - gs.ctm[1] * gs.ctm[2]));
        if ((fill || stroke) && subpaths.some((s) => s.points.length)) out.paths.push({ item: item(), subpaths: subpaths.filter((s) => s.points.length), fill, stroke, width: gs.width * scale * MM_PER_PT, join: gs.join, order: order++ });
        subpaths = [];
        current = null;
      };
      const nums = (): number[] => args.map((a) => Number(a));
      for (;;) {
        const t = lex.value();
        if (t === undefined) break;
        if (!(t instanceof Op)) { args.push(t); continue; }
        const a = nums();
        switch (t.op) {
          case 'q': stack.push({ ...gs }); break;
          case 'Q': gs = stack.pop() ?? gs; break;
          case 'cm': gs = { ...gs, ctm: times(a as M, gs.ctm) }; break;
          case 'w': gs = { ...gs, width: a[0]! }; break;
          case 'j': gs = { ...gs, join: a[0]! }; break;
          case 'm': subpaths.push({ points: [], closed: false }); add([a[0]!, a[1]!]); break;
          case 'l': if (!subpaths.length) subpaths.push({ points: [], closed: false }); add([a[0]!, a[1]!]); break;
          case 'c': case 'v': case 'y': {
            const from: P2 = current ?? [0, 0];
            const [p1, p2, p3]: P2[] = t.op === 'c' ? [[a[0]!, a[1]!], [a[2]!, a[3]!], [a[4]!, a[5]!]] : t.op === 'v' ? [from, [a[0]!, a[1]!], [a[2]!, a[3]!]] : [[a[0]!, a[1]!], [a[2]!, a[3]!], [a[2]!, a[3]!]];
            if (!subpaths.length) subpaths.push({ points: [], closed: false });
            for (const p of bezier(from, p1!, p2!, p3!)) subpaths[subpaths.length - 1]!.points.push(toMm(apply(gs.ctm, p[0], p[1])));
            current = p3!;
            break;
          }
          case 'h': if (subpaths.length) subpaths[subpaths.length - 1]!.closed = true; break;
          case 're': {
            const [x, y, w, h] = a as [number, number, number, number];
            subpaths.push({ points: [], closed: true });
            for (const p of [[x, y], [x + w, y], [x + w, y + h], [x, y + h]] as P2[]) add(p);
            break;
          }
          case 'S': paint(false, true, false); break;
          case 's': paint(false, true, true); break;
          case 'f': case 'F': case 'f*': paint(true, false, true); break;
          case 'B': case 'B*': paint(true, true, false); break;
          case 'b': case 'b*': paint(true, true, true); break;
          case 'n': subpaths = []; current = null; break;
          case 'BDC': {
            const props = args[1];
            const d = isDict(props) ? props : doc.dictOf(isDict(resources['Properties']) && props instanceof Name ? (resources['Properties'] as Dict)[props.name] : undefined);
            const id = d['ID'];
            tags.push(typeof id === 'string' ? id : null);
            break;
          }
          case 'BMC': tags.push(null); break;
          case 'EMC': tags.pop(); break;
          case 'Tj': case 'TJ': case "'": case '"': out.texts.push({ item: item(), order: order++ }); break;
          case 'BI': {
            const inline: Dict = {};
            for (;;) {
              const k = lex.value();
              if (k instanceof Op && k.op === 'ID') break;
              if (k === undefined) break;
              inline[(k as Name).name] = lex.value() as Value;
            }
            const end = content.indexOf('EI', lex.at);
            lex.at = end < 0 ? content.length : end + 2;
            const w = Number(inline['W'] ?? inline['Width']), h = Number(inline['H'] ?? inline['Height']);
            image([w, h]);
            break;
          }
          case 'Do': {
            const name = nameOf(args[0]);
            const xobjects = doc.dictOf(resources['XObject']);
            const x = name === null ? undefined : doc.resolve(xobjects[name]);
            if (!isStream(x)) break;
            const sub = nameOf(x.dict['Subtype']);
            if (sub === 'Image') image([Number(doc.resolve(x.dict['Width'])), Number(doc.resolve(x.dict['Height']))]);
            if (sub === 'Form') {
              const matrix = (Array.isArray(x.dict['Matrix']) ? (x.dict['Matrix'] as Value[]).map(Number) : [1, 0, 0, 1, 0, 0]) as M;
              run(decode(x, `form ${name}`), isDict(doc.resolve(x.dict['Resources'])) ? doc.dictOf(x.dict['Resources']) : resources, times(matrix, gs.ctm), [...tags]);
            }
            break;
          }
          default: break;
        }
        args = [];
      }
      function image(pixels: [number, number]): void {
        const [a, b, c, d] = gs.ctm;
        const wide = Math.hypot(a, b), high = Math.hypot(c, d);
        out.images.push({ item: item(), pixels, size: [wide * MM_PER_PT, high * MM_PER_PT], dpi: Math.min(pixels[0] / (wide / 72), pixels[1] / (high / 72)), order: order++ });
      }
    };
    const contents = doc.resolve(page['Contents']);
    const streams = (Array.isArray(contents) ? contents.map((c) => doc.resolve(c)) : [contents]).filter(isStream);
    const content = Buffer.concat(streams.flatMap((s, k) => [decode(s, `page ${n + 1}'s content ${k + 1}`), Buffer.from('\n')]));
    run(content, doc.dictOf(page['Resources']), [1, 0, 0, 1, 0, 0], []);
    return out;
  });
}

export function boundsOf(points: P2[]): [number, number, number, number] {
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

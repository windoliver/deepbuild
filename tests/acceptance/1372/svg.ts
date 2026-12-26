import { readPng } from './png.ts';
import type { P2, Subpath } from './pdf.ts';

export interface SvgPath { item: string | null; subpaths: Subpath[]; fill: string | null; evenOdd: boolean; stroke: string | null; width: number; join: string; order: number }
export interface SvgImage { item: string | null; pixels: [number, number]; size: [number, number]; dpi: number; order: number }
export interface SvgPage { size: [number, number]; paths: SvgPath[]; images: SvgImage[]; texts: { item: string | null; order: number }[] }

interface Node { name: string; attrs: Record<string, string>; children: Node[] }

const UNIT_MM: Record<string, number> = { mm: 1, cm: 10, in: 25.4, pt: 25.4 / 72, pc: 25.4 / 6, px: 25.4 / 96, '': 25.4 / 96 };
const HIDDEN = new Set(['defs', 'clipPath', 'mask', 'symbol', 'pattern', 'linearGradient', 'radialGradient', 'marker', 'title', 'desc', 'metadata', 'style', 'filter']);

function parseXml(text: string): Node {
  const root: Node = { name: '#root', attrs: {}, children: [] };
  const stack: Node[] = [root];
  const tag = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<![^>]*>|<\?[\s\S]*?\?>|<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g;
  for (const m of text.matchAll(tag)) {
    if (!m[2]) continue;
    if (m[1]) { if (stack.length > 1) stack.pop(); continue; }
    const attrs: Record<string, string> = {};
    for (const a of (m[3] ?? '').matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[a[1]!] = (a[2] ?? a[3] ?? '').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
    const node: Node = { name: m[2], attrs, children: [] };
    stack[stack.length - 1]!.children.push(node);
    if (!m[4]) stack.push(node);
  }
  return root;
}

type M = [number, number, number, number, number, number];
const times = (a: M, b: M): M => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
const apply = (m: M, [x, y]: P2): P2 => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const numbers = (s: string): number[] => (s.match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) ?? []).map(Number);

function transformOf(s: string | undefined): M {
  let m: M = [1, 0, 0, 1, 0, 0];
  for (const t of (s ?? '').matchAll(/(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g)) {
    const n = numbers(t[2]!);
    let step: M = [1, 0, 0, 1, 0, 0];
    if (t[1] === 'matrix') step = n.slice(0, 6) as M;
    if (t[1] === 'translate') step = [1, 0, 0, 1, n[0] ?? 0, n[1] ?? 0];
    if (t[1] === 'scale') step = [n[0] ?? 1, 0, 0, n[1] ?? n[0] ?? 1, 0, 0];
    if (t[1] === 'rotate') {
      const r = ((n[0] ?? 0) * Math.PI) / 180, [cx, cy] = [n[1] ?? 0, n[2] ?? 0];
      step = times(times([1, 0, 0, 1, cx, cy], [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0]), [1, 0, 0, 1, -cx, -cy]);
    }
    if (t[1] === 'skewX') step = [1, 0, Math.tan(((n[0] ?? 0) * Math.PI) / 180), 1, 0, 0];
    if (t[1] === 'skewY') step = [1, Math.tan(((n[0] ?? 0) * Math.PI) / 180), 0, 1, 0, 0];
    m = times(m, step);
  }
  return m;
}

function lengthMm(s: string | undefined): number | null {
  const m = /^\s*([-+]?(?:\d+\.?\d*|\.\d+))\s*(mm|cm|in|pt|pc|px)?\s*$/.exec(s ?? '');
  return m ? Number(m[1]) * UNIT_MM[m[2] ?? '']! : null;
}

function pathData(d: string): Subpath[] {
  const out: Subpath[] = [];
  const tokens = d.match(/[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) ?? [];
  let k = 0, cmd = '', cur: P2 = [0, 0], start: P2 = [0, 0], ctrl: P2 | null = null, quad: P2 | null = null;
  const next = (): number => Number(tokens[k++]);
  const push = (p: P2): void => { if (!out.length) out.push({ points: [cur], closed: false }); out[out.length - 1]!.points.push(p); cur = p; };
  const curve = (p0: P2, p1: P2, p2: P2, p3: P2): void => {
    for (let s = 1; s <= 16; s++) {
      const t = s / 16, u = 1 - t;
      push([u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0], u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]]);
    }
  };
  while (k < tokens.length) {
    if (/[a-zA-Z]/.test(tokens[k]!)) cmd = tokens[k++]!;
    const rel = cmd === cmd.toLowerCase();
    const at = (x: number, y: number): P2 => (rel ? [cur[0] + x, cur[1] + y] : [x, y]);
    const c = cmd.toUpperCase();
    if (c === 'Z') { if (out.length) { out[out.length - 1]!.closed = true; cur = start; } ctrl = quad = null; continue; }
    if (c === 'M') { const p = at(next(), next()); out.push({ points: [p], closed: false }); cur = start = p; cmd = rel ? 'l' : 'L'; ctrl = quad = null; continue; }
    if (c === 'L') { push(at(next(), next())); ctrl = quad = null; continue; }
    if (c === 'H') { const x = next(); push([rel ? cur[0] + x : x, cur[1]]); ctrl = quad = null; continue; }
    if (c === 'V') { const y = next(); push([cur[0], rel ? cur[1] + y : y]); ctrl = quad = null; continue; }
    if (c === 'C' || c === 'S') {
      const p1: P2 = c === 'C' ? at(next(), next()) : ctrl ? [2 * cur[0] - ctrl[0], 2 * cur[1] - ctrl[1]] : cur;
      const p2 = at(next(), next()), p3 = at(next(), next());
      curve(cur, p1, p2, p3); ctrl = p2; quad = null; continue;
    }
    if (c === 'Q' || c === 'T') {
      const q: P2 = c === 'Q' ? at(next(), next()) : quad ? [2 * cur[0] - quad[0], 2 * cur[1] - quad[1]] : cur;
      const p = at(next(), next());
      const from = cur;
      curve(from, [from[0] + (2 / 3) * (q[0] - from[0]), from[1] + (2 / 3) * (q[1] - from[1])], [p[0] + (2 / 3) * (q[0] - p[0]), p[1] + (2 / 3) * (q[1] - p[1])], p);
      quad = q; ctrl = null; continue;
    }
    if (c === 'A') { next(); next(); next(); next(); next(); push(at(next(), next())); ctrl = quad = null; continue; }
    k++;
  }
  return out;
}

function shapeOf(n: Node): Subpath[] {
  const a = (k: string): number => Number(numbers(n.attrs[k] ?? '0')[0] ?? 0);
  if (n.name === 'path') return pathData(n.attrs['d'] ?? '');
  if (n.name === 'rect') { const [x, y, w, h] = [a('x'), a('y'), a('width'), a('height')]; return [{ points: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], closed: true }]; }
  if (n.name === 'line') return [{ points: [[a('x1'), a('y1')], [a('x2'), a('y2')]], closed: false }];
  if (n.name === 'polygon' || n.name === 'polyline') {
    const v = numbers(n.attrs['points'] ?? '');
    return [{ points: Array.from({ length: Math.floor(v.length / 2) }, (_, i) => [v[2 * i]!, v[2 * i + 1]!] as P2), closed: n.name === 'polygon' }];
  }
  if (n.name === 'circle' || n.name === 'ellipse') {
    const [cx, cy] = [a('cx'), a('cy')];
    const [rx, ry] = n.name === 'circle' ? [a('r'), a('r')] : [a('rx'), a('ry')];
    return [{ points: Array.from({ length: 64 }, (_, i) => [cx + rx * Math.cos((i * Math.PI) / 32), cy + ry * Math.sin((i * Math.PI) / 32)] as P2), closed: true }];
  }
  return [];
}

function styleOf(n: Node): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of ['fill', 'stroke', 'stroke-width', 'stroke-linejoin', 'fill-rule', 'paint-order', 'display', 'visibility']) if (n.attrs[k] !== undefined) out[k] = n.attrs[k]!;
  for (const part of (n.attrs['style'] ?? '').split(';')) {
    const [k, v] = part.split(':').map((s) => s.trim());
    if (k && v) out[k] = v;
  }
  return out;
}

export function readSvg(text: string, items: ReadonlySet<string>, beside: (name: string) => Buffer): SvgPage {
  const root = parseXml(text);
  const svg = root.children.find((c) => c.name === 'svg');
  if (!svg) throw Error('the file has no <svg> root');
  const wide = lengthMm(svg.attrs['width']), high = lengthMm(svg.attrs['height']);
  if (wide === null || high === null) throw Error(`the <svg> root's width and height (${svg.attrs['width']}, ${svg.attrs['height']}) are not lengths`);
  const vb = numbers(svg.attrs['viewBox'] ?? '');
  const base: M = vb.length === 4 ? [wide / vb[2]!, 0, 0, high / vb[3]!, (-vb[0]! * wide) / vb[2]!, (-vb[1]! * high) / vb[3]!] : [UNIT_MM['px']!, 0, 0, UNIT_MM['px']!, 0, 0];
  const byId = new Map<string, Node>();
  const index = (n: Node): void => { if (n.attrs['id']) byId.set(n.attrs['id'], n); n.children.forEach(index); };
  index(svg);
  const out: SvgPage = { size: [wide, high], paths: [], images: [], texts: [] };
  let order = 0;
  const walk = (n: Node, m: M, item: string | null, inherited: Record<string, string>, depth: number): void => {
    if (depth > 64) return;
    const style = { ...inherited, ...styleOf(n) };
    if (style['display'] === 'none') return;
    const id = n.attrs['id'];
    const mine = id !== undefined && items.has(id) ? id : item;
    const here = times(m, transformOf(n.attrs['transform']));
    if (n.name === 'use') {
      const ref = byId.get((n.attrs['href'] ?? n.attrs['xlink:href'] ?? '').replace(/^#/, ''));
      const moved = times(here, [1, 0, 0, 1, Number(n.attrs['x'] ?? 0), Number(n.attrs['y'] ?? 0)]);
      if (ref) walk(ref.name === 'symbol' ? { ...ref, name: 'g' } : ref, moved, mine, style, depth + 1);
      return;
    }
    if (n.name === 'text') { out.texts.push({ item: mine, order: order++ }); return; }
    if (n.name === 'image') {
      const href = n.attrs['href'] ?? n.attrs['xlink:href'] ?? '';
      const bytes = href.startsWith('data:') ? Buffer.from(href.slice(href.indexOf(',') + 1), 'base64') : beside(href);
      const png = readPng(bytes);
      const corner = (x: number, y: number): P2 => apply(here, [Number(n.attrs['x'] ?? 0) + x, Number(n.attrs['y'] ?? 0) + y]);
      const [w, h] = [Number(n.attrs['width'] ?? 0), Number(n.attrs['height'] ?? 0)];
      const o = corner(0, 0), ex = corner(w, 0), ey = corner(0, h);
      const size: [number, number] = [Math.hypot(ex[0] - o[0], ex[1] - o[1]), Math.hypot(ey[0] - o[0], ey[1] - o[1])];
      out.images.push({ item: mine, pixels: [png.width, png.height], size, dpi: Math.min(png.width / (size[0] / 25.4), png.height / (size[1] / 25.4)), order: order++ });
      return;
    }
    if (HIDDEN.has(n.name)) return;
    const shape = shapeOf(n);
    if (shape.length) {
      const fill = style['fill'] ?? 'black';
      const stroke = style['stroke'] ?? 'none';
      const scale = Math.sqrt(Math.abs(here[0] * here[3] - here[1] * here[2]));
      const path: SvgPath = {
        item: mine, subpaths: shape.map((s) => ({ points: s.points.map((p) => apply(here, p)), closed: s.closed })),
        fill: fill === 'none' ? null : fill, evenOdd: style['fill-rule'] === 'evenodd', stroke: stroke === 'none' ? null : stroke,
        width: Number(numbers(style['stroke-width'] ?? '1')[0] ?? 1) * scale, join: style['stroke-linejoin'] ?? 'miter', order: order++,
      };
      if (path.fill !== null && path.stroke !== null && (style['paint-order'] ?? '').trim().startsWith('stroke')) out.paths.push({ ...path, fill: null }, { ...path, stroke: null, order: order++ });
      else out.paths.push(path);
      return;
    }
    for (const c of n.children) walk(c, here, mine, style, depth + 1);
  };
  for (const c of svg.children) walk(c, base, null, {}, 0);
  return out;
}

export function rgbOf(color: string | null): [number, number, number] | null {
  if (!color) return null;
  const s = color.trim().toLowerCase();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(s);
  if (hex) {
    const h = hex[1]!.length === 3 ? hex[1]!.split('').map((c) => c + c).join('') : hex[1]!;
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  const rgb = /^rgba?\(([^)]*)\)$/.exec(s);
  if (rgb) {
    const parts = rgb[1]!.split(/[\s,/]+/).filter(Boolean).slice(0, 3);
    return parts.map((p) => (p.endsWith('%') ? (Number(p.slice(0, -1)) * 255) / 100 : Number(p))) as [number, number, number];
  }
  if (s === 'black') return [0, 0, 0];
  if (s === 'white') return [255, 255, 255];
  return null;
}

export function rasterizeFills(page: SvgPage, dpi: number, classify: (rgb: [number, number, number] | null) => number): { width: number; height: number; cls: Uint8Array } {
  const perMm = dpi / 25.4;
  const width = Math.round(page.size[0] * perMm), height = Math.round(page.size[1] * perMm);
  const cls = new Uint8Array(width * height);
  for (const path of [...page.paths].sort((a, b) => a.order - b.order)) {
    if (path.fill === null) continue;
    const label = classify(rgbOf(path.fill));
    const edges: [number, number, number, number, number][] = [];
    for (const s of path.subpaths) {
      const pts = s.points;
      for (let i = 0; i < pts.length; i++) {
        const [x0, y0] = pts[i]!, [x1, y1] = pts[(i + 1) % pts.length]!;
        if (y0 !== y1) edges.push([x0 * perMm, y0 * perMm, x1 * perMm, y1 * perMm, y1 > y0 ? 1 : -1]);
      }
    }
    for (let y = 0; y < height; y++) {
      const sy = y + 0.5;
      const hits: [number, number][] = [];
      for (const [x0, y0, x1, y1, dir] of edges) if ((sy >= Math.min(y0, y1)) && (sy < Math.max(y0, y1))) hits.push([x0 + ((sy - y0) * (x1 - x0)) / (y1 - y0), dir]);
      if (!hits.length) continue;
      hits.sort((a, b) => a[0] - b[0]);
      let winding = 0;
      for (let h = 0; h + 1 < hits.length; h++) {
        winding = path.evenOdd ? winding ^ 1 : winding + hits[h]![1];
        if (winding === 0) continue;
        const from = Math.max(0, Math.ceil(hits[h]![0] - 0.5)), to = Math.min(width - 1, Math.ceil(hits[h + 1]![0] - 0.5) - 1);
        for (let x = from; x <= to; x++) cls[y * width + x] = label;
      }
    }
  }
  return { width, height, cls };
}

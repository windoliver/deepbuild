import { reachOf, type Card, type FoldKind, type Mechanism, type P2, type Reach } from './folds.ts';

export type MarkKind = 'cut' | FoldKind | 'glue';
export interface Mark { kind: MarkKind; points: P2[]; closed: boolean; look: string }
export interface Label { text: string; at: P2 }
export interface Art { corners: P2[]; pixels: [number, number]; clip: P2[] | null }
export interface Sheet { size: [number, number]; marks: Mark[]; labels: Label[]; art: Art[] }
export interface GlueArea { area: P2[]; to: string; line: [P2, P2] }
export interface Piece { sheet: number; name: string; outline: P2[]; folds: { line: [P2, P2]; kind: FoldKind }[]; glue: GlueArea[]; art: Art[] }
export interface Laid { name: string; outline: P2[]; folds: { line: [P2, P2]; kind: FoldKind }[]; tabs: GlueArea[] }
export interface Refolded { name: string; laid: Laid; mechanism: Mechanism; gutterX: number; pages: string[] }

export const NEAR = 0.1;
const MARKS: readonly MarkKind[] = ['cut', 'valley', 'mountain', 'glue'];
const MM_PER: Record<string, number> = { mm: 1, cm: 10, in: 25.4, pt: 25.4 / 72, pc: 25.4 / 6, px: 25.4 / 96, '': 25.4 / 96 };

type Matrix = [number, number, number, number, number, number];
const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];
const times = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];
const through = (m: Matrix, [x, y]: P2): P2 => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const numbers = (text: string): number[] => (text.match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) ?? []).map(Number);

function transformOf(text: string | undefined): Matrix {
  let matrix = IDENTITY;
  for (const [, name, inside] of (text ?? '').matchAll(/([a-zA-Z]+)\s*\(([^)]*)\)/g)) {
    const n = numbers(inside!);
    const turn = (degrees: number): Matrix => { const r = (degrees * Math.PI) / 180; return [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0]; };
    if (name === 'matrix' && n.length === 6) matrix = times(matrix, n as Matrix);
    else if (name === 'translate' && n.length >= 1) matrix = times(matrix, [1, 0, 0, 1, n[0]!, n[1] ?? 0]);
    else if (name === 'scale' && n.length >= 1) matrix = times(matrix, [n[0]!, 0, 0, n[1] ?? n[0]!, 0, 0]);
    else if (name === 'rotate' && n.length === 1) matrix = times(matrix, turn(n[0]!));
    else if (name === 'rotate' && n.length === 3) matrix = times(times(times(matrix, [1, 0, 0, 1, n[1]!, n[2]!]), turn(n[0]!)), [1, 0, 0, 1, -n[1]!, -n[2]!]);
    else throw Error(`the sheet uses a transform this reader doesn't read: ${name}(${inside})`);
  }
  return matrix;
}

function subpathsOf(d: string): { points: P2[]; closed: boolean }[] {
  const out: { points: P2[]; closed: boolean }[] = [];
  let at: P2 = [0, 0];
  let current: { points: P2[]; closed: boolean } | null = null;
  for (const [, command, rest] of d.matchAll(/([a-zA-Z])([^a-zA-Z]*)/g)) {
    const n = numbers(rest!);
    const relative = command === command!.toLowerCase();
    const letter = command!.toUpperCase();
    if (letter === 'Z') { if (current) { current.closed = true; at = current.points[0]!; } continue; }
    const per = letter === 'H' || letter === 'V' ? 1 : 2;
    if (!'MLHV'.includes(letter) || n.length === 0 || n.length % per !== 0) throw Error(`the sheet draws a path with ${command}${rest}, and this reader reads straight edges written with M, L, H, V and Z`);
    for (let k = 0; k < n.length; k += per) {
      const [x, y] = letter === 'H' ? [n[k]! + (relative ? at[0] : 0), at[1]] : letter === 'V' ? [at[0], n[k]! + (relative ? at[1] : 0)] : [n[k]! + (relative ? at[0] : 0), n[k + 1]! + (relative ? at[1] : 0)];
      at = [x!, y!];
      if (letter === 'M' && k === 0) { current = { points: [at], closed: false }; out.push(current); } else current?.points.push(at);
    }
  }
  return out;
}

function tidy(points: P2[], closed: boolean): P2[] {
  const kept = points.filter((p, k) => k === 0 || Math.hypot(p[0] - points[k - 1]![0], p[1] - points[k - 1]![1]) > 1e-6);
  if (closed && kept.length > 1 && Math.hypot(kept[0]![0] - kept[kept.length - 1]![0], kept[0]![1] - kept[kept.length - 1]![1]) <= 1e-6) kept.pop();
  return kept;
}

function pngSize(bytes: Uint8Array): [number, number] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 24 || view.getUint32(0) !== 0x89504e47 || view.getUint32(12) !== 0x49484452) throw Error('a piece\'s art is not a PNG');
  return [view.getUint32(16), view.getUint32(20)];
}

export function readSheet(svg: string, fileBeside: (name: string) => Uint8Array): Sheet {
  const body = svg.replace(/<!--[\s\S]*?-->/g, '').replace(/<\?[\s\S]*?\?>/g, '').replace(/<!DOCTYPE[^>]*>/gi, '');
  const tags = [...body.matchAll(/<(\/?)([A-Za-z][\w:.-]*)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g)];
  const attributesOf = (text: string): Record<string, string> =>
    Object.fromEntries([...text.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map(([, name, double, single]) => [name!, double ?? single ?? '']));
  const clips = new Map<string, P2[]>();
  let clipId: string | null = null;
  for (const [, closing, name, attributeText] of tags) {
    const a = attributesOf(attributeText!);
    if (name === 'clipPath') clipId = closing ? null : a['id'] ?? null;
    else if (clipId && name === 'path' && !closing) clips.set(clipId, subpathsOf(a['d'] ?? '').flatMap((s) => s.points.map((p) => through(transformOf(a['transform']), p))));
    else if (clipId && name === 'rect' && !closing) {
      const [x, y, w, h] = ['x', 'y', 'width', 'height'].map((k) => Number(a[k] ?? 0)) as [number, number, number, number];
      clips.set(clipId, ([[x, y], [x + w, y], [x + w, y + h], [x, y + h]] as P2[]).map((p) => through(transformOf(a['transform']), p)));
    }
  }

  const sheet: Sheet = { size: [0, 0], marks: [], labels: [], art: [] };
  const stack: { matrix: Matrix; clip: P2[] | null; name: string }[] = [];
  let root: Matrix | null = null;
  let hidden = 0;
  for (const tag of tags) {
    const [whole, closing, name, attributeText, selfClosing] = tag;
    const a = attributesOf(attributeText!);
    if (closing) {
      if (name === 'defs' || name === 'clipPath') hidden -= 1;
      else if (name === 'svg' || name === 'g') stack.pop();
      continue;
    }
    if (name === 'defs' || name === 'clipPath') { if (!selfClosing) hidden += 1; continue; }
    if (hidden > 0) continue;
    const above = stack[stack.length - 1];
    const matrix = times(above?.matrix ?? IDENTITY, transformOf(a['transform']));
    const clipName = /url\(\s*#([^)\s]+)\s*\)/.exec(a['clip-path'] ?? '')?.[1];
    const clipHere = clipName ? clips.get(clipName) : undefined;
    if (clipName && !clipHere) throw Error(`the sheet clips by #${clipName}, which it doesn't define as a clipPath of straight edges`);
    const clip = clipHere ? clipHere.map((p) => through(matrix, p)) : above?.clip ?? null;
    if (name === 'svg') {
      if (root) throw Error('the sheet nests an svg element, which this reader doesn\'t read');
      const length = (text: string | undefined, what: string): number => {
        const m = /^\s*([-+]?(?:\d+\.?\d*|\.\d+))\s*([a-z]*)\s*$/.exec(text ?? '');
        if (!m || MM_PER[m[2]!] === undefined) throw Error(`the sheet's ${what} is ${JSON.stringify(text)}, not a length`);
        return Number(m[1]) * MM_PER[m[2]!]!;
      };
      sheet.size = [length(a['width'], 'width'), length(a['height'], 'height')];
      const box = numbers(a['viewBox'] ?? '');
      root = box.length === 4 ? times([sheet.size[0] / box[2]!, 0, 0, sheet.size[1] / box[3]!, 0, 0], [1, 0, 0, 1, -box[0]!, -box[1]!]) : [MM_PER['px']!, 0, 0, MM_PER['px']!, 0, 0];
      if (!selfClosing) stack.push({ matrix: root, clip: null, name });
      continue;
    }
    if (!root) throw Error(`the sheet draws ${name} outside its svg element`);
    if (name === 'g') { if (!selfClosing) stack.push({ matrix, clip, name }); continue; }
    if (name === 'path') {
      const kind = (a['class'] ?? '').split(/\s+/).find((word): word is MarkKind => (MARKS as readonly string[]).includes(word));
      if (!kind) continue;
      const look = JSON.stringify([a['stroke'] ?? '', a['stroke-dasharray'] ?? '', a['fill'] ?? '']);
      for (const s of subpathsOf(a['d'] ?? '')) sheet.marks.push({ kind, closed: s.closed, look, points: tidy(s.points.map((p) => through(matrix, p)), s.closed) });
    } else if (name === 'text') {
      const end = body.indexOf('</text>', tag.index! + whole.length);
      const text = selfClosing || end < 0 ? '' : body.slice(tag.index! + whole.length, end).replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
      sheet.labels.push({ text, at: through(matrix, [numbers(a['x'] ?? '0')[0] ?? 0, numbers(a['y'] ?? '0')[0] ?? 0]) });
    } else if (name === 'image') {
      const [x, y, w, h] = ['x', 'y', 'width', 'height'].map((k) => Number(a[k] ?? 0)) as [number, number, number, number];
      const href = a['href'] ?? a['xlink:href'] ?? '';
      const data = /^data:image\/png;base64,(.*)$/s.exec(href);
      const bytes = data ? Buffer.from(data[1]!, 'base64') : fileBeside(href);
      sheet.art.push({ corners: ([[x, y], [x + w, y], [x + w, y + h], [x, y + h]] as P2[]).map((p) => through(matrix, p)), pixels: pngSize(bytes), clip });
    }
  }
  if (!root) throw Error('the sheet has no svg element');
  return sheet;
}

export function distanceToSegment(p: P2, a: P2, b: P2): number {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const span = dx * dx + dy * dy;
  const t = span === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / span));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}
export const distanceToEdge = (p: P2, polygon: P2[]): number => Math.min(...polygon.map((a, k) => distanceToSegment(p, a, polygon[(k + 1) % polygon.length]!)));
export function inside(p: P2, polygon: P2[]): boolean {
  let within = false;
  for (let k = 0, j = polygon.length - 1; k < polygon.length; j = k++) {
    const [a, b] = [polygon[k]!, polygon[j]!];
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) within = !within;
  }
  return within;
}
export const within = (p: P2, polygon: P2[], slack = NEAR): boolean => inside(p, polygon) || distanceToEdge(p, polygon) <= slack;
export function along(polygon: P2[], every: number): P2[] {
  return polygon.flatMap((a, k) => {
    const b = polygon[(k + 1) % polygon.length]!;
    const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / every));
    return Array.from({ length: steps }, (_, s): P2 => [a[0] + ((b[0] - a[0]) * s) / steps, a[1] + ((b[1] - a[1]) * s) / steps]);
  });
}
export const apart = (one: P2[], other: P2[]): number =>
  Math.max(...along(one, 1).map((p) => distanceToEdge(p, other)), ...along(other, 1).map((p) => distanceToEdge(p, one)));
function crossing(a: P2, b: P2, c: P2, d: P2): boolean {
  const side = (p: P2, q: P2, r: P2): number => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
}
export function overlap(one: P2[], other: P2[]): boolean {
  const edges = (polygon: P2[]): [P2, P2][] => polygon.map((a, k) => [a, polygon[(k + 1) % polygon.length]!]);
  if (edges(one).some(([a, b]) => edges(other).some(([c, d]) => crossing(a, b, c, d)))) return true;
  const deepInside = (points: P2[], polygon: P2[]): boolean => points.some((p) => inside(p, polygon) && distanceToEdge(p, polygon) > NEAR);
  return deepInside(one, other) || deepInside(other, one);
}

const GLUE_LABEL = /^glue (\S+) (-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)$/;
export const glueLabel = (to: string, [[x1, y1], [x2, y2]]: [P2, P2]): string => `glue ${to} ${[x1, y1, x2, y2].map((n) => String(Math.round(n * 1000) / 1000)).join(' ')}`;

export function piecesOf(sheet: Sheet, number: number): { pieces: Piece[]; problems: string[] } {
  const problems: string[] = [];
  const pieces: Piece[] = [];
  const outlines = sheet.marks.filter((m) => m.kind === 'cut' && m.closed && m.points.length >= 3);
  for (const m of sheet.marks.filter((mark) => mark.kind === 'cut' && !outlines.includes(mark))) problems.push(`sheet ${number}: a cut line of ${m.points.length} points isn't a closed outline`);
  for (const cut of outlines) {
    const mine = (points: P2[]): boolean => points.every((p) => within(p, cut.points));
    const labels = sheet.labels.filter((l) => within(l.at, cut.points));
    const names = labels.filter((l) => !l.text.startsWith('glue'));
    const name = names.length === 1 ? names[0]!.text : '';
    const where = `sheet ${number}, piece ${name || `at ${cut.points[0]!.map((n) => n.toFixed(1)).join(', ')} mm`}`;
    if (names.length !== 1) problems.push(`${where}: its outline holds ${names.length} name labels (${names.map((l) => JSON.stringify(l.text)).join(', ') || 'none'}), not one`);
    const folds = sheet.marks.filter((m) => (m.kind === 'valley' || m.kind === 'mountain') && mine(m.points));
    for (const fold of folds.filter((f) => f.points.length !== 2 || f.closed)) problems.push(`${where}: a ${fold.kind} mark of ${fold.points.length} points isn't one straight fold line`);
    const glue: GlueArea[] = [];
    for (const area of sheet.marks.filter((m) => m.kind === 'glue' && mine(m.points))) {
      if (!area.closed || area.points.length < 3) { problems.push(`${where}: a glue mark isn't a closed area`); continue; }
      const said = labels.filter((l) => l.text.startsWith('glue') && within(l.at, area.points));
      const read = said.length === 1 ? GLUE_LABEL.exec(said[0]!.text) : null;
      if (!read) { problems.push(`${where}: a glue area carries ${said.length === 1 ? `the label ${JSON.stringify(said[0]!.text)}, which isn't "glue <to> <x1> <y1> <x2> <y2>"` : `${said.length} glue labels, not one`}`); continue; }
      glue.push({ area: area.points, to: read[1]!, line: [[Number(read[2]), Number(read[3])], [Number(read[4]), Number(read[5])]] });
    }
    pieces.push({
      sheet: number, name, outline: cut.points, glue,
      folds: folds.filter((f) => f.points.length === 2 && !f.closed).map((f) => ({ line: [f.points[0]!, f.points[1]!], kind: f.kind as FoldKind })),
      art: sheet.art.filter((image) => cut.points.every((p) => within(p, image.corners))),
    });
  }
  return { pieces, problems };
}

export function marksLookAlike(sheets: Sheet[]): string[] {
  const looks = new Map<MarkKind, Set<string>>();
  for (const mark of sheets.flatMap((s) => s.marks)) looks.set(mark.kind, (looks.get(mark.kind) ?? new Set()).add(mark.look));
  const problems: string[] = [];
  for (const kind of MARKS) {
    const own = looks.get(kind);
    if (!own) problems.push(`no ${kind} mark is on any sheet`);
    else if (own.size !== 1) problems.push(`the ${kind} marks are drawn ${own.size} ways (${[...own].join(' and ')}), so a ${kind} mark has no look of its own`);
  }
  for (const [k, kind] of MARKS.entries()) for (const other of MARKS.slice(k + 1)) {
    const same = [...(looks.get(kind) ?? [])].filter((look) => looks.get(other)?.has(look));
    if (same.length) problems.push(`${kind} and ${other} marks are drawn alike (stroke, stroke-dasharray, fill ${same[0]}), so they can't be told apart on paper`);
  }
  return problems;
}

const onTheLine = (p: P2, [a, b]: [P2, P2]): boolean => distanceToSegment(p, a, b) <= NEAR;
function hingeOf(piece: Piece, tab: GlueArea): [P2, P2] | null {
  const span = Math.hypot(tab.line[1][0] - tab.line[0][0], tab.line[1][1] - tab.line[0][1]);
  const found = piece.folds.filter(({ line }) => line.every((p) => distanceToEdge(p, tab.area) <= NEAR) && Math.abs(Math.hypot(line[1][0] - line[0][0], line[1][1] - line[0][1]) - span) <= NEAR);
  return found.length === 1 ? found[0]!.line : null;
}

export function laidOnItsSpread(piece: Piece): { laid: Laid | null; problems: string[] } {
  const who = `card ${piece.name || '(unnamed)'}`;
  if (piece.glue.length < 2) return { laid: null, problems: [`${who}: the sheet gives it ${piece.glue.length} labelled glue areas, and a glued fold needs two`] };
  const hinges = piece.glue.map((tab) => hingeOf(piece, tab));
  const missing = piece.glue.filter((_, k) => !hinges[k]);
  if (missing.length) return { laid: null, problems: missing.map((tab) => `${who}: no fold line as long as its glue line runs along the edge of its glue area for ${tab.to}`) };
  const motions = [0, 1].map((flip) => {
    const [from, to] = [hinges[0]!, piece.glue[0]!.line];
    const [p, q] = flip ? [from[1], from[0]] : from;
    const turn = Math.atan2(to[1][1] - to[0][1], to[1][0] - to[0][0]) - Math.atan2(q[1] - p[1], q[0] - p[0]);
    const move = (point: P2): P2 => {
      const [dx, dy] = [point[0] - p[0], point[1] - p[1]];
      return [to[0][0] + dx * Math.cos(turn) - dy * Math.sin(turn), to[0][1] + dx * Math.sin(turn) + dy * Math.cos(turn)];
    };
    const off = Math.max(...piece.glue.map((tab, k) => Math.max(...hinges[k]!.map((end) => distanceToSegment(move(end), tab.line[0], tab.line[1])), ...tab.line.map((end) => distanceToSegment(end, move(hinges[k]![0]), move(hinges[k]![1]))))));
    return { move, off };
  });
  const best = motions[0]!.off <= motions[1]!.off ? motions[0]! : motions[1]!;
  if (best.off > NEAR) return { laid: null, problems: [`${who}: laid with one glue area's fold on its labelled line, another's fold is ${best.off.toFixed(2)} mm off its own`] };
  return {
    problems: [],
    laid: {
      name: piece.name, outline: piece.outline.map(best.move),
      folds: piece.folds.map((f) => ({ kind: f.kind, line: [best.move(f.line[0]), best.move(f.line[1])] })),
      tabs: piece.glue.map((tab) => ({ ...tab, area: tab.area.map(best.move) })),
    },
  };
}

const lineThrough = ([a, b]: [P2, P2]): { point: P2; direction: P2 } => {
  const span = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return { point: a, direction: [(b[0] - a[0]) / span, (b[1] - a[1]) / span] };
};
const upright = (line: [P2, P2]): boolean => Math.abs(lineThrough(line).direction[0]) <= 1e-4;
function meet(one: [P2, P2], other: [P2, P2]): P2 | null {
  const [a, b] = [lineThrough(one), lineThrough(other)];
  const turn = a.direction[0] * b.direction[1] - a.direction[1] * b.direction[0];
  if (Math.abs(turn) < 1e-9) return null;
  const t = ((b.point[0] - a.point[0]) * b.direction[1] - (b.point[1] - a.point[1]) * b.direction[0]) / turn;
  return [a.point[0] + t * a.direction[0], a.point[1] + t * a.direction[1]];
}

export function refold(cards: Laid[]): { refolded: Refolded[]; problems: string[] } {
  const problems: string[] = [];
  const solved = new Map<string, Refolded>();
  const names = new Set(cards.map((c) => c.name));
  const waiting = [...cards];
  const asMarked = (card: Laid, hinges: [P2, P2][], crest: { line: [P2, P2]; kind: FoldKind }): void => {
    for (const fold of card.folds) {
      const want: FoldKind | null = fold === crest ? 'mountain' : hinges.some((h) => fold.line.every((p) => onTheLine(p, h))) ? 'valley' : null;
      const said = `(${fold.line.map((p) => p.map((n) => n.toFixed(1)).join(', ')).join(') to (')})`;
      if (!want) problems.push(`card ${card.name}: the fold from ${said} is neither a glue area's fold nor the one fold between them`);
      else if (fold.kind !== want) problems.push(`card ${card.name}: the fold from ${said} is marked ${fold.kind} on its sheet and folds as a ${want} when the card stands between what it is glued to`);
    }
  };
  for (let round = 0; waiting.length && round <= cards.length; round++) {
    for (const card of [...waiting]) {
      const bases = card.tabs.map((tab) => tab.to).filter((to) => names.has(to));
      if (bases.some((base) => !solved.has(base))) continue;
      waiting.splice(waiting.indexOf(card), 1);
      if (card.tabs.length !== 2) { problems.push(`card ${card.name}: ${card.tabs.length} glue areas; this reader folds a card glued along two lines`); continue; }
      const [first, second] = card.tabs[0]!.line[0][0] + card.tabs[0]!.line[1][0] <= card.tabs[1]!.line[0][0] + card.tabs[1]!.line[1][0] ? [card.tabs[0]!, card.tabs[1]!] : [card.tabs[1]!, card.tabs[0]!];
      const between = card.folds.filter((f) => !card.tabs.some((tab) => f.line.every((p) => onTheLine(p, tab.line))));
      if (between.length !== 1) { problems.push(`card ${card.name}: ${between.length} fold lines between its two glue lines; a parallel fold and a V-fold each have one`); continue; }
      const crest = between[0]!;
      const pages = [first.to, second.to].filter((to) => !names.has(to));
      if (upright(first.line) && upright(second.line) && upright(crest.line)) {
        const [leftX, rightX, crestX] = [first.line[0][0], second.line[0][0], crest.line[0][0]];
        const base = [first.to, second.to].map((to) => solved.get(to)).find((b) => b !== undefined);
        if (base && base.mechanism.kind !== 'parallel') { problems.push(`card ${card.name}: glued to ${base.name}, a V-fold; this reader folds a card on a page or on a parallel fold`); continue; }
        const corners = base ? base.laid.folds.map((f) => f.line[0][0]).filter((x) => x > leftX + NEAR && x < rightX - NEAR) : [leftX + rightX - crestX];
        if (corners.length !== 1) { problems.push(`card ${card.name}: ${corners.length} fold lines of ${base?.name} lie between its two glue lines, so the corner it stands across can't be told`); continue; }
        const cornerX = corners[0]!;
        const gutterX = base ? base.gutterX : cornerX;
        const corner: Reach = base ? reachOf(base.mechanism, base.gutterX, [cornerX, (first.line[0][1] + first.line[1][1]) / 2], 90) : { left: 0, right: 0, along: 0 };
        const mechanism: Mechanism = { kind: 'parallel', cornerLeft: corner.left, cornerRight: corner.right, leftReach: cornerX - leftX, rightReach: rightX - cornerX };
        if (Math.abs(leftX + mechanism.rightReach - crestX) > NEAR) problems.push(`card ${card.name}: its fold between the glue lines is at ${crestX.toFixed(2)} mm, and a parallelogram on these glue lines folds at ${(leftX + mechanism.rightReach).toFixed(2)} mm`);
        asMarked(card, [first.line, second.line], crest);
        solved.set(card.name, { name: card.name, laid: card, mechanism, gutterX, pages: base ? base.pages : pages });
        continue;
      }
      const apex = meet(first.line, second.line);
      if (!apex || pages.length !== 2 || !upright(crest.line) || Math.abs(crest.line[0][0] - apex[0]) > NEAR) { problems.push(`card ${card.name}: its glue lines are neither parallel to its middle fold nor meet on it at one point of the gutter between two pages`); continue; }
      const farEnd = first.line.reduce((far, p) => (Math.hypot(p[0] - apex[0], p[1] - apex[1]) > Math.hypot(far[0] - apex[0], far[1] - apex[1]) ? p : far));
      const opens = farEnd[1] > apex[1] ? 1 : -1;
      const halfAngle = Math.atan2(Math.abs(farEnd[0] - apex[0]), opens * (farEnd[1] - apex[1]));
      const otherEnd = second.line.reduce((far, p) => (Math.hypot(p[0] - apex[0], p[1] - apex[1]) > Math.hypot(far[0] - apex[0], far[1] - apex[1]) ? p : far));
      const otherAngle = Math.atan2(Math.abs(otherEnd[0] - apex[0]), opens * (otherEnd[1] - apex[1]));
      if (Math.abs(halfAngle - otherAngle) > 1e-3) problems.push(`card ${card.name}: its glue lines meet the gutter at ${((halfAngle * 180) / Math.PI).toFixed(2)}° and ${((otherAngle * 180) / Math.PI).toFixed(2)}°; this reader folds a V-fold whose two lines meet it at one angle`);
      asMarked(card, [first.line, second.line], crest);
      solved.set(card.name, { name: card.name, laid: card, mechanism: { kind: 'v', apexY: apex[1], opens, halfAngle }, gutterX: apex[0], pages });
    }
  }
  for (const card of waiting) problems.push(`card ${card.name}: what it is glued to (${card.tabs.map((t) => t.to).join(', ')}) was never refolded`);
  return { refolded: cards.map((c) => solved.get(c.name)).filter((c): c is Refolded => c !== undefined), problems };
}

export interface Placement { card: Card; at: P2; quarterTurns: 0 | 1 | 2 | 3; art: Uint8Array }
export interface Spoiled { swappedFold?: string; droppedGlueLabel?: string; scale?: number }
const LOOKS: Record<MarkKind, string> = {
  cut: 'fill="none" stroke="#000000"', valley: 'fill="none" stroke="#000000" stroke-dasharray="4 2"',
  mountain: 'fill="none" stroke="#000000" stroke-dasharray="6 2 1 2"', glue: 'fill="#d8d8d8" stroke="none"',
};
export function exampleSheet([wide, high]: [number, number], placements: Placement[], bleed: number, spoiled: Spoiled = {}): string {
  const d = (points: P2[], closed: boolean): string => `M ${points.map(([x, y]) => `${x} ${y}`).join(' L ')}${closed ? ' Z' : ''}`;
  const middle = (points: P2[]): P2 => [points.reduce((sum, p) => sum + p[0], 0) / points.length, points.reduce((sum, p) => sum + p[1], 0) / points.length];
  const pieces = placements.map(({ card, at, quarterTurns, art }) => {
    const xs = card.outline.map(([x]) => x);
    const ys = card.outline.map(([, y]) => y);
    const [x0, y0, x1, y1] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    const swap = (kind: FoldKind): FoldKind => (kind === 'valley' ? 'mountain' : 'valley');
    const name = middle(card.parts[1]!);
    return [
      `<g transform="translate(${at[0]} ${at[1]}) rotate(${90 * quarterTurns}) scale(${spoiled.scale ?? 1}) translate(${-x0} ${-y0})">`,
      `<image x="${x0 - bleed}" y="${y0 - bleed}" width="${x1 - x0 + 2 * bleed}" height="${y1 - y0 + 2 * bleed}" href="data:image/png;base64,${Buffer.from(art).toString('base64')}"/>`,
      `<path class="cut" d="${d(card.outline, true)}" ${LOOKS.cut}/>`,
      ...card.folds.map((fold, k) => { const kind = spoiled.swappedFold === `${card.id}/${k}` ? swap(fold.kind) : fold.kind; return `<path class="${kind}" d="${d(fold.line, false)}" ${LOOKS[kind]}/>`; }),
      ...card.tabs.map((tab) => `<path class="glue" d="${d(tab.path, true)}" ${LOOKS.glue}/>`),
      `<text x="${name[0]}" y="${name[1]}">${card.id}</text>`,
      ...card.tabs.filter((_, k) => spoiled.droppedGlueLabel !== card.id || k > 0).map((tab) => { const [x, y] = middle(tab.path); return `<text x="${x}" y="${y}">${glueLabel(tab.to, tab.line)}</text>`; }),
      '</g>',
    ].join('\n');
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${wide}mm" height="${high}mm" viewBox="0 0 ${wide} ${high}">\n${pieces.join('\n')}\n</svg>\n`;
}

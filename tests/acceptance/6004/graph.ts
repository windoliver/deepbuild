export type Cmp = 'eq' | 'ne' | 'lt' | 'le' | 'gt' | 'ge';
export type Effect = { value: number; op: 'set' | 'add'; by: number } | { objective: number; to: 'open' | 'done' | 'failed' };
export interface When { value: number; cmp: Cmp; to: number }
export interface Choice { text: number; when?: When[]; then?: Effect[]; to: number | 'end' }
export interface Node { speaker: number; line: number; take?: number; length: number; next?: number; choices?: Choice[]; then?: Effect[]; ending?: number }
export interface Bark { situation: number; speaker: number; lines: number[]; priority: number; cooldown: number; wait?: number }
export type Source = { speaker: number } | { node: number } | { item: number } | 'none';
export interface Objective { source: Source; hint: number; opens?: number[] }
export interface Graph {
  speakers: { name: number; voice?: number }[];
  values: { min: number; max: number; start: number }[];
  starts: number[];
  nodes: Node[];
  barks: Bark[];
  objectives: Objective[];
  endings: number[];
}

const CMP: Record<Cmp, number> = { eq: 0, ne: 1, lt: 2, le: 3, gt: 4, ge: 5 };
const TO = { open: 1, done: 2, failed: 3 } as const;
const NODE = 984, BARK = 96, OBJECTIVE = 32, CHOICE = 112;
const padded = (n: number): number => 8 * Math.ceil(n / 8);

export interface Sections { values: number; starts: number; nodes: number; barks: number; objectives: number; endings: number; end: number }
export function sectionsOf(g: Graph): Sections {
  const values = 64 + 8 * g.speakers.length;
  const starts = values + 16 * g.values.length;
  const nodes = starts + padded(4 * g.starts.length);
  const barks = nodes + NODE * g.nodes.length;
  const objectives = barks + BARK * g.barks.length;
  const endings = objectives + OBJECTIVE * g.objectives.length;
  return { values, starts, nodes, barks, objectives, endings, end: endings + padded(4 * g.endings.length) };
}
export const nodeOffset = (g: Graph, node: number): number => sectionsOf(g).nodes + NODE * node;
export const choiceToOffset = (g: Graph, node: number, choice: number): number => nodeOffset(g, node) + 88 + CHOICE * choice + 4;
export const sourceOffset = (g: Graph, objective: number): number => sectionsOf(g).objectives + OBJECTIVE * objective;

export function encode(g: Graph): Buffer {
  const at = sectionsOf(g);
  const b = Buffer.alloc(at.end);
  const i32 = (o: number, v: number): void => { b.writeInt32LE(v, o); };
  const u32 = (o: number, v: number): void => { b.writeUInt32LE(v, o); };
  const effects = (o: number, es: Effect[]): void => es.forEach((e, i) => {
    const p = o + 12 * i;
    if ('objective' in e) { u32(p, 2); i32(p + 4, e.objective); i32(p + 8, TO[e.to]); } else { u32(p, e.op === 'set' ? 0 : 1); i32(p + 4, e.value); i32(p + 8, e.by); }
  });
  b.write('STG1', 0, 'latin1');
  [1, g.speakers.length, g.values.length, g.starts.length, g.nodes.length, g.barks.length, g.objectives.length, g.endings.length].forEach((n, i) => u32(4 + 4 * i, n));
  g.speakers.forEach((s, i) => { i32(64 + 8 * i, s.name); i32(68 + 8 * i, s.voice ?? -1); });
  g.values.forEach((v, i) => { const p = at.values + 16 * i; i32(p, v.min); i32(p + 4, v.max); i32(p + 8, v.start); });
  g.starts.forEach((n, i) => i32(at.starts + 4 * i, n));
  g.nodes.forEach((n, i) => {
    const p = at.nodes + NODE * i;
    const choices = n.choices ?? [], then = n.then ?? [];
    [n.speaker, n.line, n.take ?? -1, n.next ?? -1].forEach((v, j) => i32(p + 4 * j, v));
    b.writeDoubleLE(n.length, p + 16);
    i32(p + 24, n.ending ?? -1);
    u32(p + 28, choices.length);
    u32(p + 32, then.length);
    effects(p + 40, then);
    choices.forEach((c, j) => {
      const q = p + 88 + CHOICE * j;
      const when = c.when ?? [], does = c.then ?? [];
      i32(q, c.text);
      i32(q + 4, c.to === 'end' ? -1 : c.to);
      u32(q + 8, when.length);
      u32(q + 12, does.length);
      when.forEach((w, k) => { i32(q + 16 + 12 * k, w.value); u32(q + 20 + 12 * k, CMP[w.cmp]); i32(q + 24 + 12 * k, w.to); });
      effects(q + 64, does);
    });
  });
  g.barks.forEach((r, i) => {
    const p = at.barks + BARK * i;
    [r.situation, r.speaker, r.priority, r.lines.length].forEach((v, j) => u32(p + 4 * j, v));
    b.writeDoubleLE(r.cooldown, p + 16);
    b.writeDoubleLE(r.wait ?? 1, p + 24);
    r.lines.forEach((n, j) => i32(p + 32 + 4 * j, n));
  });
  g.objectives.forEach((o, i) => {
    const p = at.objectives + OBJECTIVE * i;
    const [kind, index] = o.source === 'none' ? [0, 0] : 'speaker' in o.source ? [1, o.source.speaker] : 'node' in o.source ? [2, o.source.node] : [3, o.source.item];
    u32(p, kind);
    i32(p + 4, index);
    i32(p + 8, o.hint);
    u32(p + 12, (o.opens ?? []).length);
    (o.opens ?? []).forEach((n, j) => i32(p + 16 + 4 * j, n));
  });
  g.endings.forEach((k, i) => i32(at.endings + 4 * i, k));
  return b;
}

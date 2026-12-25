export const STATE = {
  seed: 8, node: 20, speaker: 24, line: 28, listed: 32, choices: 36, ended: 68, dropped: 72, posted: 76, saying: 80, said: 336,
  values: 592, objectives: 1616, journal: 2640, entered: 3664, endingsEntered: 7760,
};
const CMP = ['eq', 'ne', 'lt', 'le', 'gt', 'ge'];
const MOVES = { open: 1, done: 2, failed: 3 };
const SOURCES = ['none', 'speaker', 'node', 'item'];
const even = (n) => 8 * Math.ceil(n / 2);

export function storyGraph({ speakers = [], values = [], starts = [], nodes = [], barks = [], objectives = [], endings = [] }) {
  const counts = [speakers, values, starts, nodes, barks, objectives, endings].map((rows) => rows.length);
  const [S, V, T, N, B, O, E] = counts;
  const b = Buffer.alloc(64 + 8 * S + 16 * V + even(T) + 984 * N + 96 * B + 32 * O + even(E));
  const ints = (at, list) => list.forEach((v, i) => b.writeInt32LE(v, at + 4 * i));
  b.write('STG1', 0, 'latin1');
  ints(4, [1, ...counts]);
  let at = 64;
  const rows = (list, size, write) => { list.forEach((row, i) => write(row, at + size * i)); at += size * list.length; };
  const effects = (from, list) => list.forEach(([op, index, by], i) => ints(from + 12 * i, op in MOVES ? [2, index, MOVES[op]] : [op === 'add' ? 1 : 0, index, by]));
  rows(speakers, 8, (s, p) => ints(p, [s.name, s.voice ?? -1]));
  rows(values, 16, (v, p) => ints(p, [v.min, v.max, v.start]));
  ints(at, starts);
  at += even(T);
  rows(nodes, 984, (n, p) => {
    const { choices = [], then = [] } = n;
    ints(p, [n.speaker, n.line, n.take ?? -1, n.next ?? -1]);
    b.writeDoubleLE(n.length, p + 16);
    ints(p + 24, [n.ending ?? -1, choices.length, then.length]);
    effects(p + 40, then);
    choices.forEach((c, i) => {
      const q = p + 88 + 112 * i, { when = [], then: does = [] } = c;
      ints(q, [c.text, c.to ?? -1, when.length, does.length]);
      when.forEach(([value, cmp, to], j) => ints(q + 16 + 12 * j, [value, CMP.indexOf(cmp), to]));
      effects(q + 64, does);
    });
  });
  rows(barks, 96, (r, p) => {
    ints(p, [r.situation, r.speaker, r.priority, r.lines.length]);
    b.writeDoubleLE(r.cooldown, p + 16);
    b.writeDoubleLE(r.wait ?? 1, p + 24);
    ints(p + 32, r.lines);
  });
  rows(objectives, 32, (o, p) => {
    const [[kind, index]] = Object.entries(o.source ?? { none: 0 });
    ints(p, [SOURCES.indexOf(kind), index, o.hint, (o.opens ?? []).length, ...(o.opens ?? [])]);
  });
  ints(at, endings);
  return b;
}

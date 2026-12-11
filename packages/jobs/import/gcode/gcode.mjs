import { readGcode, Refused } from './read.mjs';

const PLANT = process.env.DEEP_473_PLANT;

const meters = (p) => [p.X / 1000, p.Z / 1000, -p.Y / 1000].map((v) => v + 0);

function tableOf(rows) {
  const lines = ['line,x,y,z,kind,feed'];
  for (const r of rows) lines.push([r.line, ...meters(r.to), r.kind, r.feed ?? ''].join(','));
  return `${lines.join('\n')}\n`;
}

function fragmentOf(rows) {
  const drawn = rows.some((r) => r.kind === 'extrude') ? 'extrude' : 'feed';
  const points = rows.filter((r) => r.kind === drawn).flatMap((r) => [meters(r.from), meters(r.to)]);
  if (!points.length) throw new Refused('gcode_nothing_drawn', 'the file makes no extrude or feed move, so no line draws it');
  return {
    drawn,
    document: {
      format: 1, id: 'gcode', profile: 'scene', title: 'G-code toolpath',
      description: `The ${drawn} moves of a G-code file as line segments, in m with +Y up.`,
      size: [800, 600],
      layers: { main: { writer: 'import', title: 'G-code import', order: 'a0' } },
      items: { toolpath: { id: 'toolpath', kind: 'mark.line@1', layer: 'main', name: 'Toolpath', order: 'a0', params: { points, mode: 'segments', paint: { fill: { role: 'ink' } } } } },
    },
  };
}

function convert(params, file) {
  if (params?.from !== 'gcode') throw new Refused('gcode_params', `from is ${JSON.stringify(params?.from)}, and this tool imports gcode`);
  const { rows, unread } = readGcode(file.toString('utf8'), PLANT);
  const { drawn, document } = fragmentOf(rows);
  return {
    table: Buffer.from(tableOf(rows)),
    fragment: Buffer.from(JSON.stringify(document)),
    report: Buffer.from(JSON.stringify({ moves: rows.length, drawn, unread })),
  };
}

function answer(line) {
  try {
    const { params, inputs } = JSON.parse(line);
    const out = convert(params ?? {}, Buffer.from(String(inputs?.file ?? ''), 'base64'));
    return `${JSON.stringify({ outputs: Object.fromEntries(Object.entries(out).map(([n, b]) => [n, b.toString('base64')])) })}\n`;
  } catch (e) {
    return `${JSON.stringify({ refused: `${e instanceof Refused ? e.code : 'gcode_unreadable'}: ${e.message}` })}\n`;
  }
}

if (import.meta.main) {
  let held = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => {
    held += chunk;
    for (let i = held.indexOf('\n'); i >= 0; i = held.indexOf('\n')) {
      const line = held.slice(0, i);
      held = held.slice(i + 1);
      if (line.trim()) process.stdout.write(answer(line));
    }
  });
  process.stdin.on('end', () => {
    if (held.trim()) process.stdout.write(answer(held));
  });
}

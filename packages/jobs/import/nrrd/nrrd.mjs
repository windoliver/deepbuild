import { readNrrd, Refused } from './read.mjs';

const PLANT = process.env.DEEP_479_PLANT;

function convert(params, file) {
  if (params?.from !== 'nrrd') throw new Refused('nrrd_params', `from is ${JSON.stringify(params?.from)}, and this tool imports nrrd`);
  const { dims, dtype, spacing, grid } = readNrrd(file, PLANT);
  const size = dims.map((d, k) => (d * spacing[k]) / 1000);
  return { grid, report: Buffer.from(JSON.stringify({ dims, dtype, size })) };
}

function answer(line) {
  try {
    const { params, inputs } = JSON.parse(line);
    const out = convert(params ?? {}, Buffer.from(String(inputs?.file ?? ''), 'base64'));
    return `${JSON.stringify({ outputs: Object.fromEntries(Object.entries(out).map(([n, b]) => [n, b.toString('base64')])) })}\n`;
  } catch (e) {
    return `${JSON.stringify({ refused: `${e instanceof Refused ? e.code : 'nrrd_unreadable'}: ${e.message}` })}\n`;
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

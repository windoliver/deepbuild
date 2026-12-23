import { denseOf, openVdb, Refused } from './read.mjs';
import { LAYOUT, packSparse, readSparse } from './sparse.mjs';

const PLANT = process.env.DEEP_479_PLANT;
const SPARSE_PLANT = process.env.DEEP_4000_PLANT;
const MAX_BYTES = 128 * 1024 * 1024;

const refuse = (reason) => { throw new Refused('vdb_params', reason); };

function convert({ from, grid: wanted, layout, max_bytes: cap }, file) {
  if (from === LAYOUT) {
    if (wanted !== undefined || layout !== undefined || cap !== undefined) refuse(`a ${LAYOUT} file names its own layout and max_bytes and holds one grid, so none is given with it`);
    return readSparse(file, SPARSE_PLANT);
  }
  if (from !== 'vdb') refuse(`from is ${JSON.stringify(from)}, and this tool takes vdb or ${LAYOUT}`);
  if (layout !== undefined && layout !== LAYOUT) refuse(`layout is ${JSON.stringify(layout)}, and this tool writes ${LAYOUT} or, with none, a dense grid`);
  if (cap !== undefined && layout === undefined) refuse(`max_bytes caps a ${LAYOUT} asset, and no layout is given`);
  if (cap !== undefined && !(Number.isSafeInteger(cap) && cap > 0)) refuse(`max_bytes is ${JSON.stringify(cap)}, not a whole count of bytes above 0`);
  const tree = openVdb(file, wanted);
  if (layout === LAYOUT) return packSparse(tree, cap ?? MAX_BYTES, SPARSE_PLANT);
  const { name, dims, dtype, spacing, center, grid } = denseOf(tree, PLANT);
  return { grid, report: { grid: name, dims, dtype, size: dims.map((d, k) => d * spacing[k]), center } };
}

function answer(line) {
  try {
    const { params, inputs } = JSON.parse(line);
    const { grid, report } = convert(params ?? {}, Buffer.from(String(inputs?.file ?? ''), 'base64'));
    return `${JSON.stringify({ outputs: { grid: grid.toString('base64'), report: Buffer.from(JSON.stringify(report)).toString('base64') } })}\n`;
  } catch (e) {
    return `${JSON.stringify({ refused: `${e instanceof Refused ? e.code : 'vdb_unreadable'}: ${e.message}` })}\n`;
  }
}

if (import.meta.main) {
  let held = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => {
    const [rest, ...lines] = chunk.split('\n');
    held += rest;
    for (const line of lines) {
      if (held.trim()) process.stdout.write(answer(held));
      held = line;
    }
  });
  process.stdin.on('end', () => {
    if (held.trim()) process.stdout.write(answer(held));
  });
}

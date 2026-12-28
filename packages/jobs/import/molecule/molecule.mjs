import { createHash } from 'node:crypto';
import { INSTANCES_MAX, radiiBonds } from './bonds.mjs';
import { fragmentOf, lookOf, scaleOf } from './draw.mjs';
import { readMolecule, Refused } from './read.mjs';

const PLANT = process.env.DEEP_517_PLANT;
const PROTOTYPES_MAX = 64;

const cell = (text) => (/[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text);

function atomsTable(format, atoms) {
  const named = format === 'pdb';
  const head = named ? 'element,x,y,z,name,residue,chain\n' : 'element,x,y,z\n';
  return head + atoms.map((a) => `${[a.element, a.x, a.y, a.z].join(',')}${named ? `,${cell(a.name)},${cell(a.residue)},${cell(a.chain)}` : ''}\n`).join('');
}

const bondsTable = (records, pairs) => `a,b,order,from\n${records.map((r) => `${r.a},${r.b},${r.order},file\n`).join('')}${pairs.map((p) => `${p.a},${p.b},1,radii\n`).join('')}`;

const tooLarge = (count, what) => new Refused('molecule_too_large', `the file holds ${count} ${what}, past the ${INSTANCES_MAX} one instance@1 item holds`);

function convert(params, file) {
  if (params.from !== 'molecule') throw new Refused('molecule_params', `from is ${JSON.stringify(params.from)}, and this tool imports molecule`);
  const scale = scaleOf(params);
  if (!(typeof scale === 'number' && Number.isFinite(scale) && scale > 0)) throw new Refused('molecule_params', `scale is ${JSON.stringify(scale)}, and must be metres per ångström above 0`);
  const { format, atoms, records: given, models } = readMolecule(file, PLANT);
  if (atoms.length > INSTANCES_MAX) throw tooLarge(atoms.length, 'atoms');
  const elements = new Set(atoms.map((a) => a.element));
  if (elements.size > PROTOTYPES_MAX) throw new Refused('molecule_elements', `the file holds ${elements.size} elements, past the ${PROTOTYPES_MAX} prototypes one instance@1 item holds`);
  const records = PLANT === 'radii-for-bond-block' ? [] : given;
  const radii = radiiBonds(atoms, records, PLANT);
  if (records.length + radii.count > INSTANCES_MAX) throw tooLarge(records.length + radii.count, 'bonds');
  const look = lookOf([...elements]);
  return {
    atoms: Buffer.from(atomsTable(format, atoms), 'utf8'),
    bonds: Buffer.from(bondsTable(records, radii.pairs), 'utf8'),
    fragment: fragmentOf(atoms, [...records, ...radii.pairs], scale, createHash('sha256').update(look).digest('hex')),
    look,
    report: Buffer.from(JSON.stringify({ format, atoms: atoms.length, bonds: { file: records.length, radii: radii.count }, scale, models }), 'utf8'),
  };
}

function answer(line) {
  try {
    const { params, inputs } = JSON.parse(line);
    const out = convert(params ?? {}, Buffer.from(String(inputs?.file ?? ''), 'base64'));
    return `${JSON.stringify({ outputs: Object.fromEntries(Object.entries(out).map(([n, b]) => [n, b.toString('base64')])) })}\n`;
  } catch (e) {
    return `${JSON.stringify({ refused: `${e instanceof Refused ? e.code : 'molecule_unreadable'}: ${e.message}` })}\n`;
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

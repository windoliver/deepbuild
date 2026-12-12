import { createHash } from 'node:crypto';
import { tableProbe } from '../table/probe.mjs';
import { cutoffOf, radiiBonds } from './bonds.mjs';
import { scaleOf } from './draw.mjs';
import { readMolecule } from './read.mjs';

const TOLERANCE = 1e-9;

function csvRows(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(cell);
      cell = '';
    } else if (c === '\n') {
      rows.push([...row, cell]);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell || row.length) rows.push([...row, cell]);
  return rows;
}

function tableOf(bytes, columns) {
  const [head, ...rows] = csvRows(bytes.toString('utf8'));
  const at = columns.map((c) => head.indexOf(c));
  const missing = columns.find((c, n) => at[n] < 0);
  return missing ? { missing } : { rows: rows.map((r) => Object.fromEntries(columns.map((c, n) => [c, r[at[n]]]))) };
}

const round = (n) => Number(n.toFixed(3));
const apart = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);

function turned([x, y, z, w], v) {
  const t = [2 * (y * v[2] - z * v[1]), 2 * (z * v[0] - x * v[2]), 2 * (x * v[1] - y * v[0])];
  return [v[0] + w * t[0] + (y * t[2] - z * t[1]), v[1] + w * t[1] + (z * t[0] - x * t[2]), v[2] + w * t[2] + (x * t[1] - y * t[0])];
}

function elementFault(atoms, rows) {
  if (rows.length !== atoms.length) return `the atoms table holds ${rows.length} rows where the file's first model holds ${atoms.length} atoms`;
  for (const [k, atom] of atoms.entries()) {
    if (rows[k].element === atom.element) continue;
    const said = atom.byName ? `its name gives ${atom.element}` : `its element field says ${atom.element}`;
    return `atom ${k}${atom.name === undefined ? '' : ` (${atom.name})`} is ${rows[k].element} where ${said}`;
  }
  return undefined;
}

function bondFault(atoms, records, rows) {
  const label = (r) => `atoms ${r.a} (${atoms[r.a].element}) and ${r.b} (${atoms[r.b].element})`;
  const other = rows.findIndex((r) => r.from !== 'file' && r.from !== 'radii');
  if (other >= 0) return `bond row ${other} is from ${JSON.stringify(rows[other].from)}, neither file nor radii`;
  const fromFile = rows.filter((r) => r.from === 'file');
  const held = new Set(fromFile.map((r) => `${r.a} ${r.b} ${r.order}`));
  const missing = records.find((r) => !held.has(`${r.a} ${r.b} ${r.order}`));
  if (missing) {
    const instead = rows.find((r) => r.a === String(missing.a) && r.b === String(missing.b));
    return `the file's bond between ${label(missing)}, order ${missing.order}, is missing from bonds${instead ? `, which hold it as order ${instead.order} from ${instead.from}` : ''}`;
  }
  const recorded = new Set(records.map((r) => `${r.a} ${r.b} ${r.order}`));
  const invented = fromFile.find((r) => !recorded.has(`${r.a} ${r.b} ${r.order}`));
  if (invented) return `bonds hold atoms ${invented.a} and ${invented.b}, order ${invented.order}, from file, and the file records no such bond`;
  const expected = radiiBonds(atoms, records).pairs;
  const wanted = new Set(expected.map((p) => `${p.a} ${p.b}`));
  const named = new Set(records.flatMap((r) => [r.a, r.b]));
  const given = rows.filter((r) => r.from === 'radii').map((r) => ({ a: Number(r.a), b: Number(r.b), order: r.order }));
  const bonded = new Set();
  for (const p of given) {
    const key = `${p.a} ${p.b}`;
    if (!atoms[p.a] || !atoms[p.b] || p.a >= p.b) return `bonds hold a radii bond between rows ${p.a} and ${p.b}, which aren't two atoms in order`;
    if (bonded.has(key)) return `bonds hold ${label(p)} twice by radii`;
    bonded.add(key);
    if (p.order !== '1') return `${label(p)} are bonded by radii at order ${p.order}, not 1`;
    if (wanted.has(key)) continue;
    if (named.has(p.a) || named.has(p.b)) return `${label(p)} are bonded by radii, and a record of the file names atom ${named.has(p.a) ? p.a : p.b}`;
    const d = apart([atoms[p.a].x, atoms[p.a].y, atoms[p.a].z], [atoms[p.b].x, atoms[p.b].y, atoms[p.b].z]);
    return `${label(p)} are bonded at ${round(d)} Å, past their ${round(cutoffOf(atoms[p.a].element, atoms[p.b].element))} Å cutoff`;
  }
  const unbonded = expected.find((p) => !bonded.has(`${p.a} ${p.b}`));
  if (unbonded) {
    const d = apart([atoms[unbonded.a].x, atoms[unbonded.a].y, atoms[unbonded.a].z], [atoms[unbonded.b].x, atoms[unbonded.b].y, atoms[unbonded.b].z]);
    return `${label(unbonded)} stand ${round(d)} Å apart, within their ${round(cutoffOf(atoms[unbonded.a].element, atoms[unbonded.b].element))} Å cutoff, and aren't bonded`;
  }
  return undefined;
}

function fragmentFault(doc, lookSha, atomRows, bondRows, scale) {
  if (doc?.look?.asset !== 'molecule@1' || doc.assets?.molecule?.sha256 !== lookSha) return `the fragment's look is no molecule@1 whose asset is the look output's hash, ${lookSha}`;
  const centers = atomRows.map((r) => [Number(r.x) * scale, Number(r.y) * scale, Number(r.z) * scale]);
  const balls = doc.items?.atoms?.params;
  if (doc.items?.atoms?.kind !== 'instance@1' || !Array.isArray(balls?.pos) || balls.pos.length !== centers.length) return `the fragment's atoms item is no instance@1 of ${centers.length} balls`;
  for (const [k, row] of atomRows.entries()) {
    const ball = balls.of?.[balls.proto?.[k]];
    if (ball !== `ball_${row.element.toLowerCase()}`) return `atoms#${k} (${row.element}) draws ${ball}, not ball_${row.element.toLowerCase()}`;
    const off = apart(balls.pos[k], centers[k]);
    if (!(off <= TOLERANCE)) return `atoms#${k} (${row.element}) stands ${off} m from its atom's position × scale`;
  }
  if (!bondRows.length) return doc.items.bonds === undefined ? undefined : 'the fragment draws a bonds item, and bonds hold none';
  const sticks = doc.items?.bonds?.params;
  if (doc.items?.bonds?.kind !== 'instance@1' || !['pos', 'rot', 'scale'].every((c) => Array.isArray(sticks?.[c]) && sticks[c].length === bondRows.length)) return `the fragment's bonds item is no instance@1 of ${bondRows.length} sticks with pos, rot and scale`;
  for (const [k, row] of bondRows.entries()) {
    const ends = `${atomRows[row.a]?.element}–${atomRows[row.b]?.element}`;
    if (sticks.of?.[sticks.proto?.[k]] !== 'stick') return `bonds#${k} (${ends}) draws ${sticks.of?.[sticks.proto?.[k]]}, not stick`;
    const start = sticks.pos[k];
    const reach = turned(sticks.rot[k], [0, sticks.scale[k][1], 0]);
    const end = start.map((s, i) => s + reach[i]);
    const from = apart(start, centers[row.a]);
    if (!(from <= TOLERANCE)) return `bonds#${k} (${ends}) starts ${from} m from atom ${row.a}'s center`;
    const to = apart(end, centers[row.b]);
    if (!(to <= TOLERANCE)) return `bonds#${k} (${ends}) ends ${to} m from atom ${row.b}'s center`;
  }
  return undefined;
}

export function moleculeOutputs(file, outputs, params) {
  const bytes = (n) => Buffer.from(String(outputs[n] ?? ''), 'base64');
  for (const name of ['atoms', 'bonds']) {
    const fault = tableProbe(bytes(name));
    if (fault) return `the table probe, at ${name}: ${fault}`;
  }
  let molecule;
  try {
    molecule = readMolecule(file);
  } catch (e) {
    return `the import wrote outputs for a file its reader refuses: ${e.code ?? 'molecule_unreadable'}: ${e.message}`;
  }
  const atomTable = tableOf(bytes('atoms'), ['element', 'x', 'y', 'z']);
  if (atomTable.missing) return `the atoms table has no ${atomTable.missing} column`;
  const bondTable = tableOf(bytes('bonds'), ['a', 'b', 'order', 'from']);
  if (bondTable.missing) return `the bonds table has no ${bondTable.missing} column`;
  const fault = elementFault(molecule.atoms, atomTable.rows) ?? bondFault(molecule.atoms, molecule.records, bondTable.rows);
  if (fault) return fault;
  let doc;
  try {
    doc = JSON.parse(bytes('fragment').toString('utf8'));
  } catch (e) {
    return `the fragment isn't JSON: ${e.message}`;
  }
  const lookSha = createHash('sha256').update(bytes('look')).digest('hex');
  const bondRows = bondTable.rows.map((r) => ({ a: Number(r.a), b: Number(r.b) }));
  try {
    return fragmentFault(doc, lookSha, atomTable.rows, bondRows, scaleOf(params));
  } catch (e) {
    return `the fragment doesn't hold the items the check reads: ${e.message}`;
  }
}

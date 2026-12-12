import { elementOf, spelled, symbolNumbered } from './elements.mjs';

export class Refused extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

const NUMBER = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
const unreadable = (k, what) => new Refused('molecule_unreadable', `line ${k + 1} ${what}`);

function numberAt(text, k, what) {
  const t = text.trim();
  if (!NUMBER.test(t)) throw unreadable(k, `holds no number for ${what}: ${JSON.stringify(t)}`);
  return Number(t);
}

function wholeAt(text, k, what) {
  const t = text.trim();
  if (!/^\d+$/.test(t)) throw unreadable(k, `holds no whole number for ${what}: ${JSON.stringify(t)}`);
  return Number(t);
}

function known(symbol, k) {
  if (!elementOf(symbol)) throw new Refused('molecule_element', `line ${k + 1} names the element ${JSON.stringify(symbol)}, which has no covalent radius in Cordero 2008 (elements 1 to 96)`);
  return symbol;
}

function xyzSymbol(token, k) {
  if (!/^\d+$/.test(token)) return known(spelled(token), k);
  const symbol = symbolNumbered(Number(token));
  if (!symbol) throw new Refused('molecule_element', `line ${k + 1} names atomic number ${token}, which has no covalent radius in Cordero 2008 (elements 1 to 96)`);
  return symbol;
}

function readXyz(lines) {
  const frames = [];
  for (let k = 0; k < lines.length;) {
    if (!lines[k].trim()) {
      k += 1;
      continue;
    }
    const count = wholeAt(lines[k], k, 'its frame\'s atom count');
    if (k + 1 + count >= lines.length) throw unreadable(k, `declares ${count} atoms, and the file ends first`);
    frames.push({ k, count });
    k += count + 2;
  }
  const first = frames[0];
  const atoms = [];
  for (let k = first.k + 2; k < first.k + 2 + first.count; k += 1) {
    const [token, x, y, z] = lines[k].trim().split(/\s+/);
    if (z === undefined) throw unreadable(k, 'holds no element, x, y and z');
    atoms.push({ element: xyzSymbol(token, k), x: numberAt(x, k, 'x'), y: numberAt(y, k, 'y'), z: numberAt(z, k, 'z') });
  }
  return { atoms, records: [], models: frames.slice(1).map((f, n) => ({ model: n + 2, atoms: f.count })) };
}

const ORDERS = { 1: 1, 2: 2, 3: 3, 4: 1.5 };

function orderOf(type, k) {
  if (!ORDERS[type]) throw unreadable(k, `holds bond type ${type}, none of 1, 2, 3 or 4 (aromatic)`);
  return ORDERS[type];
}

function bondOf(a, b, order, k) {
  if (a === b) throw unreadable(k, 'bonds an atom to itself');
  return { a: Math.min(a, b), b: Math.max(a, b), order };
}

function readV2000(lines, s, end) {
  const na = wholeAt(lines[s + 3].slice(0, 3), s + 3, 'the atom count');
  const nb = wholeAt(lines[s + 3].slice(3, 6), s + 3, 'the bond count');
  if (s + 4 + na + nb > end) throw unreadable(s + 3, `declares ${na} atoms and ${nb} bonds, and the record ends first`);
  const atoms = [];
  for (let k = s + 4; k < s + 4 + na; k += 1) {
    const line = lines[k];
    atoms.push({ element: known(spelled(line.slice(31, 34).trim()), k), x: numberAt(line.slice(0, 10), k, 'x'), y: numberAt(line.slice(10, 20), k, 'y'), z: numberAt(line.slice(20, 30), k, 'z') });
  }
  const records = [];
  for (let k = s + 4 + na; k < s + 4 + na + nb; k += 1) {
    const line = lines[k];
    const [a, b] = [wholeAt(line.slice(0, 3), k, 'the first atom'), wholeAt(line.slice(3, 6), k, 'the second atom')];
    const outside = [a, b].find((n) => n < 1 || n > na);
    if (outside !== undefined) throw new Refused('molecule_bond_atom', `line ${k + 1} bonds atom ${outside}, and the record holds ${na} atoms`);
    records.push(bondOf(a - 1, b - 1, orderOf(wholeAt(line.slice(6, 9), k, 'the bond type'), k), k));
  }
  return { atoms, records };
}

function v3000Lines(lines, s, end) {
  const joined = [];
  let held;
  for (let k = s + 4; k < end; k += 1) {
    if (!lines[k].startsWith('M  V30 ')) continue;
    const text = lines[k].slice(7);
    if (held) held.text += text;
    else held = { k, text };
    if (held.text.endsWith('-')) held.text = held.text.slice(0, -1);
    else {
      joined.push(held);
      held = undefined;
    }
  }
  return joined;
}

function block(joined, name) {
  const from = joined.findIndex((j) => j.text.trim() === `BEGIN ${name}`);
  if (from < 0) return [];
  const to = joined.findIndex((j, n) => n > from && j.text.trim() === `END ${name}`);
  if (to < 0) throw unreadable(joined[from].k, `begins the ${name} block, which never ends`);
  return joined.slice(from + 1, to).map((j) => ({ k: j.k, tokens: j.text.trim().split(/\s+/) }));
}

function readV3000(lines, s, end) {
  const joined = v3000Lines(lines, s, end);
  const rows = new Map();
  const atoms = block(joined, 'ATOM').map(({ k, tokens: [index, type, x, y, z] }, row) => {
    if (z === undefined) throw unreadable(k, 'holds no index, type, x, y and z');
    rows.set(index, row);
    return { element: known(spelled(type), k), x: numberAt(x, k, 'x'), y: numberAt(y, k, 'y'), z: numberAt(z, k, 'z') };
  });
  const records = block(joined, 'BOND').map(({ k, tokens: [, type, a, b] }) => {
    if (b === undefined) throw unreadable(k, 'holds no index, type and two atoms');
    if (!rows.has(a) || !rows.has(b)) throw new Refused('molecule_bond_atom', `line ${k + 1} bonds atom ${rows.has(a) ? b : a}, which the record's atom block doesn't hold`);
    return bondOf(rows.get(a), rows.get(b), orderOf(Number(type), k), k);
  });
  return { atoms, records };
}

function v3000Count(lines, s, end) {
  const counts = v3000Lines(lines, s, end).find((j) => j.text.startsWith('COUNTS '));
  if (!counts) throw unreadable(s + 3, 'names V3000, and the record holds no COUNTS line');
  return wholeAt(counts.text.trim().split(/\s+/)[1] ?? '', counts.k, 'the atom count');
}

function readMol(lines) {
  const records = [];
  let s = 0;
  lines.forEach((line, k) => {
    if (!line.startsWith('$$$$')) return;
    records.push([s, k]);
    s = k + 1;
  });
  if (lines.slice(s).some((l) => l.trim())) records.push([s, lines.length]);
  const atomsIn = ([from, end]) => {
    if (from + 3 >= end) throw unreadable(from, 'begins a record that ends before its counts line');
    const counts = lines[from + 3];
    if (counts.includes('V3000')) return v3000Count(lines, from, end);
    if (counts.includes('V2000')) return wholeAt(counts.slice(0, 3), from + 3, 'the atom count');
    throw unreadable(from + 3, 'is a counts line naming neither V2000 nor V3000');
  };
  const [from, end] = records[0];
  const read = lines[from + 3].includes('V3000') ? readV3000(lines, from, end) : readV2000(lines, from, end);
  return { ...read, models: records.slice(1).map((r, n) => ({ model: n + 2, atoms: atomsIn(r) })) };
}

function elementFromNameColumns(name) {
  return name[0] === ' ' ? name[1] : name.replace(/\d/g, '');
}

function elementFromWholeName(name) {
  const letters = name.replace(/[^A-Za-z]/g, '');
  const two = spelled(letters.slice(0, 2));
  return elementOf(two) ? two : spelled(letters.slice(0, 1));
}

function pdbAtom(line, k, plant) {
  const [x, y, z] = [numberAt(line.slice(30, 38), k, 'x'), numberAt(line.slice(38, 46), k, 'y'), numberAt(line.slice(46, 54), k, 'z')];
  const name = line.slice(12, 16).trim();
  const field = line.slice(76, 78).trim();
  const symbol = plant === 'element-from-name' ? elementFromWholeName(name) : spelled(field || elementFromNameColumns(line.slice(12, 14)));
  return { element: known(symbol, k), x, y, z, name, residue: line.slice(17, 20).trim(), chain: line.slice(21, 22).trim(), serial: line.slice(6, 11).trim(), byName: !field };
}

function readPdb(lines, plant) {
  const atoms = [];
  const models = [];
  const conect = [];
  let opened = false;
  lines.forEach((line, k) => {
    const record = line.slice(0, 6).trim();
    if (record === 'MODEL') {
      if (opened) models.push({ model: wholeAt(line.slice(6), k, 'the model number'), atoms: 0 });
      opened = true;
    } else if (record === 'ATOM' || record === 'HETATM') {
      if (models.length) models.at(-1).atoms += 1;
      else atoms.push(pdbAtom(line, k, plant));
    } else if (record === 'CONECT') conect.push(k);
  });
  const rows = new Map();
  atoms.forEach((atom, row) => {
    if (!rows.has(atom.serial)) rows.set(atom.serial, row);
  });
  const seen = new Set();
  const records = [];
  for (const k of conect) {
    const [from, ...to] = [[6, 11], [11, 16], [16, 21], [21, 26], [26, 31]].map(([s, e]) => lines[k].slice(s, e).trim());
    for (const serial of [from, ...to.filter(Boolean)]) {
      if (!rows.has(serial)) throw new Refused('molecule_bond_atom', `line ${k + 1} bonds atom serial ${JSON.stringify(serial)}, which the file's first model doesn't hold`);
    }
    for (const serial of to.filter(Boolean)) {
      const bond = bondOf(rows.get(from), rows.get(serial), 1, k);
      const key = `${bond.a} ${bond.b}`;
      if (seen.has(key)) continue;
      seen.add(key);
      records.push(bond);
    }
  }
  return { atoms, records, models };
}

function formatOf(lines) {
  if (/V[23]000/.test(lines[3] ?? '')) return lines.some((l) => l.startsWith('$$$$')) ? 'sdf' : 'mol';
  if (/^\s*\d+\s*$/.test(lines[0])) return 'xyz';
  if (lines.some((l) => /^(ATOM  |HETATM)/.test(l))) return 'pdb';
  throw new Refused('molecule_format', 'the file is none of PDB (no ATOM or HETATM record), SDF or MOL (no V2000 or V3000 on its counts line, line 4) or XYZ (no atom count on its first line)');
}

export function readMolecule(bytes, plant) {
  const lines = bytes.toString('latin1').split(/\r?\n/);
  const format = formatOf(lines);
  const read = format === 'xyz' ? readXyz(lines) : format === 'pdb' ? readPdb(lines, plant) : readMol(lines);
  return { format, ...read };
}

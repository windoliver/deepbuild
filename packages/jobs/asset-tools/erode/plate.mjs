import { decodeGrey16 } from './png16.mjs';

export const CAP = 4097;

export class Refused extends Error {}

const FUNCTIONS = {
  max: [2, (a, b) => (Number.isNaN(a) ? b : Number.isNaN(b) ? a : Math.max(a, b))],
  min: [2, (a, b) => (Number.isNaN(a) ? b : Number.isNaN(b) ? a : Math.min(a, b))],
  abs: [1, Math.abs],
  sign: [1, (x) => (Number.isNaN(x) ? NaN : x > 0 ? 1 : x < 0 ? -1 : 0)],
  floor: [1, Math.floor],
  ceil: [1, Math.ceil],
  sqrt: [1, Math.sqrt],
};

function field(text) {
  const tokens = text.match(/\d+\.?\d*(?:[eE][-+]?\d+)?|\.\d+(?:[eE][-+]?\d+)?|[A-Za-z_][A-Za-z0-9_]*(?:\.[xyz])?|[-+*/(),]|\S/g) ?? [];
  let at = 0;
  const fail = (why) => { throw new Refused(`the plate's height ${JSON.stringify(text)} is no expression the erode job reads: ${why}`); };
  const take = (t) => (tokens[at] === t ? (at++, true) : false);
  const sum = () => {
    let left = product();
    for (;;) {
      if (take('+')) { const [l, r] = [left, product()]; left = (x, z) => l(x, z) + r(x, z); } else if (take('-')) { const [l, r] = [left, product()]; left = (x, z) => l(x, z) - r(x, z); } else return left;
    }
  };
  const product = () => {
    let left = unary();
    for (;;) {
      if (take('*')) { const [l, r] = [left, unary()]; left = (x, z) => l(x, z) * r(x, z); } else if (take('/')) { const [l, r] = [left, unary()]; left = (x, z) => l(x, z) / r(x, z); } else return left;
    }
  };
  const unary = () => {
    if (take('-')) { const v = unary(); return (x, z) => -v(x, z); }
    if (take('+')) return unary();
    return atom();
  };
  const atom = () => {
    const t = tokens[at++];
    if (t === undefined) fail('it ends early');
    if (t === '(') { const v = sum(); if (!take(')')) fail('a bracket is left open'); return v; }
    if (/^[\d.]/.test(t)) { const v = Number(t); return () => v; }
    if (t === 'position.x') return (x) => x;
    if (t === 'position.z') return (_x, z) => z;
    if (t === 'position.y') return () => 0;
    const f = FUNCTIONS[t];
    if (!f || !take('(')) fail(`it names ${t}`);
    const args = [sum()];
    while (take(',')) args.push(sum());
    if (!take(')') || args.length !== f[0]) fail(`${t} takes ${f[0]} arguments`);
    return args.length === 1 ? (x, z) => f[1](args[0](x, z)) : (x, z) => f[1](args[0](x, z), args[1](x, z));
  };
  const v = sum();
  if (at !== tokens.length) fail(`it runs on at ${tokens[at]}`);
  return v;
}

const capped = (cols, rows) => {
  if (cols > CAP || rows > CAP) throw new Refused(`the height field is ${cols} × ${rows} samples, past the cap of ${CAP} × ${CAP}`);
  if (cols < 2 || rows < 1) throw new Refused(`the height field is ${cols} × ${rows} samples; erode needs two or more along x`);
};

function fromPlate(doc) {
  const t = doc?.params?.terrain;
  if (doc?.kind !== 'plate@1' || !t) throw new Refused('`from` is neither a plate@1 item with a terrain nor a 16-bit greyscale PNG heightmap');
  if (typeof t.height !== 'string' && typeof t.height !== 'number') throw new Refused('the plate\'s height is no number or expression over position; erode its heightmap asset as `from`, with its range and spacing');
  const { size } = t;
  if (!Array.isArray(size) || size.length !== 2 || !size.every((v) => Number.isFinite(v) && v > 0)) throw new Refused('the plate\'s terrain size is no [x, z] in metres');
  const spacing = t.spacing ?? 1;
  if (!(Number.isFinite(spacing) && spacing > 0)) throw new Refused(`the plate's spacing ${spacing} is no positive number of metres`);
  const sides = size.map((s) => {
    const n = Math.round(s / spacing);
    if (n < 1 || Math.abs(s / spacing - n) > 1e-9 * n) throw new Refused(`the plate's size ${s} m is no whole number of ${spacing} m spacings, so erode can't keep its samples`);
    return n;
  });
  const [cols, rows] = [sides[0] + 1, sides[1] + 1];
  capped(cols, rows);
  const height = typeof t.height === 'number' ? () => t.height : field(t.height);
  const h = new Float64Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const v = height(size[0] * (c / (cols - 1) - 0.5), size[1] * (r / (rows - 1) - 0.5));
      if (!Number.isFinite(v)) throw new Refused(`the plate's height at sample [${c}, ${r}] is ${v}`);
      h[r * cols + c] = v;
    }
  }
  return { cols, rows, spacing, h };
}

function fromHeightmap(png, params) {
  const { range, spacing = 1 } = params;
  if (!Array.isArray(range) || range.length !== 2 || !range.every(Number.isFinite) || !(range[1] >= range[0])) throw new Refused('a heightmap `from` needs `range: [low m, high m]`');
  if (!(Number.isFinite(spacing) && spacing > 0)) throw new Refused(`the spacing ${spacing} is no positive number of metres`);
  let map;
  try { map = decodeGrey16(png); } catch (e) { throw new Refused(`the heightmap \`from\` can't be read: ${e.message}`); }
  capped(map.cols, map.rows);
  const step = (range[1] - range[0]) / 65535;
  const h = Float64Array.from(map.samples, (s) => range[0] + s * step);
  return { cols: map.cols, rows: map.rows, spacing, h };
}

function outletsOf(given = 'edges', cols, rows) {
  if (given === 'edges') {
    const out = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (r === 0 || c === 0 || r === rows - 1 || c === cols - 1) out.push(r * cols + c);
    return out;
  }
  if (!Array.isArray(given) || !given.length) throw new Refused('`outlets` is neither `edges` nor a list of [column, row] cells');
  return given.map((cell) => {
    if (!Array.isArray(cell) || cell.length !== 2 || !cell.every(Number.isInteger)) throw new Refused(`the outlet ${JSON.stringify(cell)} is no [column, row] cell`);
    const [c, r] = cell;
    if (c < 0 || r < 0 || c >= cols || r >= rows) throw new Refused(`the outlet [${c}, ${r}] is off the ${cols} × ${rows} grid`);
    return r * cols + c;
  });
}

export function readInput(from, params) {
  if (!from) throw new Refused('the job has no `from` input');
  const png = from.length > 8 && from[0] === 0x89 && from.toString('latin1', 1, 4) === 'PNG';
  let grid;
  if (png) grid = fromHeightmap(from, params);
  else {
    let doc;
    try { doc = JSON.parse(from.toString('utf8')); } catch { throw new Refused('`from` is neither a plate@1 item nor a 16-bit greyscale PNG heightmap'); }
    grid = fromPlate(doc);
  }
  return { ...grid, outlets: outletsOf(params.outlets, grid.cols, grid.rows) };
}

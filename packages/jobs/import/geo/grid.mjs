import { projection, projectionOfFile } from './heights.mjs';
import { Refused } from './rings.mjs';
import { georeferenced } from './tiff.mjs';

const DTYPES = ['u8', 'u16', 'i16', 'u32', 'i32', 'f32', 'f64'];
const WIDTH = { u8: 1, u16: 2, i16: 2, u32: 4, i32: 4, f32: 4, f64: 8 };
const WRITE = {
  u8: (b, v, o) => b.writeUInt8(v, o), u16: (b, v, o) => b.writeUInt16LE(v, o), i16: (b, v, o) => b.writeInt16LE(v, o),
  u32: (b, v, o) => b.writeUInt32LE(v, o), i32: (b, v, o) => b.writeInt32LE(v, o), f32: (b, v, o) => b.writeFloatLE(v, o), f64: (b, v, o) => b.writeDoubleLE(v, o),
};
const aligned = (at) => Math.ceil(at / 8) * 8;

function bits(flags) {
  const out = Buffer.alloc(Math.ceil(flags.length / 8));
  flags.forEach((on, k) => { if (on) out[k >> 3] |= 1 << (k & 7); });
  return out;
}

export function encodeGrid({ width, height, dtype, origin, cell, crs, unit, values, masked, outside }) {
  const text = [Buffer.from(crs, 'utf8'), Buffer.from(unit, 'utf8')];
  const valuesAt = aligned(64 + text[0].length + text[1].length);
  const maskAt = aligned(valuesAt + width * height * WIDTH[dtype]);
  const planes = outside ? [masked, outside] : [masked];
  const planeBytes = Math.ceil((width * height) / 8);
  const out = Buffer.alloc(aligned(maskAt + planeBytes) + (outside ? planeBytes : 0));
  out.write('GEOGRID1', 0, 'latin1');
  out.writeUInt32LE(outside ? 2 : 1, 8);
  out.writeUInt32LE(width, 12);
  out.writeUInt32LE(height, 16);
  out.writeUInt32LE(DTYPES.indexOf(dtype), 20);
  [origin[0], origin[1], cell[0], cell[1]].forEach((v, i) => out.writeDoubleLE(v, 24 + 8 * i));
  out.writeUInt32LE(text[0].length, 56);
  out.writeUInt32LE(text[1].length, 60);
  Buffer.concat(text).copy(out, 64);
  for (let k = 0; k < width * height; k++) WRITE[dtype](out, masked[k] || outside?.[k] ? 0 : values[k], valuesAt + k * WIDTH[dtype]);
  planes.forEach((plane, i) => bits(plane).copy(out, i ? aligned(maskAt + planeBytes) : maskAt));
  return out;
}

function crsOf(tiff, geo) {
  if (geo.geographic) return `EPSG:${tiff.keys.get(2048) ?? 4326}`;
  const code = tiff.keys.get(3072);
  if (code === undefined) throw new Refused('geo.crs_unsupported', 'its projected coordinates name no EPSG code (GeoKey 3072); reproject it onto a projection item with params.grid');
  return `EPSG:${code}`;
}

function sourceGrid(tiff) {
  const isMasked = (v) => Number.isNaN(v) || (tiff.nodata !== undefined && v === tiff.nodata);
  return { values: tiff.values, masked: Array.from(tiff.values, isMasked) };
}

function plainGrid(tiff, unit, plant) {
  const geo = georeferenced(tiff);
  const [x0, y0] = geo.toModel(-0.5, -0.5);
  const [x1, y1] = geo.toModel(tiff.width - 0.5, tiff.height - 0.5);
  const [cx, cy] = [(x1 - x0) / tiff.width, (y0 - y1) / tiff.height];
  const [ex, ey] = geo.toModel(tiff.width - 0.5, -0.5);
  if (!(cx > 0 && cy > 0) || Math.abs(ey - y0) > 1e-12 * Math.max(1, Math.abs(y0)) || Math.abs(ex - x1) > 1e-12 * Math.max(1, Math.abs(x1))) {
    throw new Refused('geo.grid_turned', 'its georeference turns or flips its cells; a data grid is north up, so reproject it onto a projection item with params.grid');
  }
  const { values, masked } = sourceGrid(tiff);
  const grid = { width: tiff.width, height: tiff.height, dtype: tiff.dtype, origin: [x0, y0], cell: [cx, cy], crs: crsOf(tiff, geo), unit, values, masked };
  return plant === 'fills_outside' ? ringed(grid) : grid;
}

function ringed(g) {
  const [w, h] = [g.width + 2, g.height + 2];
  const values = new Float64Array(w * h), masked = new Array(w * h).fill(true);
  for (let r = 0; r < g.height; r++) for (let c = 0; c < g.width; c++) {
    values[(r + 1) * w + c + 1] = g.values[r * g.width + c];
    masked[(r + 1) * w + c + 1] = g.masked[r * g.width + c];
  }
  return { ...g, width: w, height: h, origin: [g.origin[0] - g.cell[0], g.origin[1] + g.cell[1]], values, masked };
}

function projectionItem(id, documents) {
  if (typeof id !== 'string' || !id) throw new Refused('geo.params', 'grid needs projection, the item it reprojects onto');
  for (const b64 of documents) {
    const item = JSON.parse(Buffer.from(String(b64), 'base64').toString('utf8'))?.items?.[id];
    if (item) return item;
  }
  throw new Refused('geo.projection', `no document given holds the projection item \`${id}\``);
}

function reprojected(tiff, item, out, plant) {
  const p = item.params ?? {};
  const scale = Number(p.scale);
  if (!(scale > 0)) throw new Refused('geo.projection', `the projection item \`${item.id}\` has no scale above 0 u per km`);
  const cell = Number(out?.cell);
  const [w, h] = Array.isArray(out?.size) ? out.size.map(Number) : [];
  const origin = Array.isArray(out?.origin) ? out.origin.map(Number) : [];
  if (!(cell > 0) || !(Number.isInteger(w) && w > 0 && Number.isInteger(h) && h > 0) || !origin.every(Number.isFinite) || origin.length !== 2) {
    throw new Refused('geo.params', 'grid is {origin: [x, y], cell, size: [columns, rows]} in the document\'s units, x east and y south');
  }
  const at = [0, 1].map((i) => Number(item.at?.pos?.[i] ?? 0));
  const map = projection({ kind: p.kind, center: p.center, parallels: p.parallels });
  const geo = georeferenced(tiff);
  const file = geo.geographic ? null : projectionOfFile(tiff.keys);
  if (!geo.geographic && !file) throw new Refused('geo.crs_unsupported', `its coordinates are projected by transform ${tiff.keys.get(3075) ?? 'unnamed'}, which no geo.projection@1 entry names`);
  const theirs = file ? projection(file) : null;
  const source = sourceGrid(tiff);
  const samples = new Uint32Array(tiff.width * tiff.height);
  const values = new Float64Array(w * h), masked = new Array(w * h).fill(false), outside = new Array(w * h).fill(false);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = origin[0] + (i + 0.5) * cell - at[0], y = origin[1] + (j + 0.5) * cell - at[1];
    const [lon, lat] = map.fromKm(x / scale, -y / scale);
    const model = theirs ? theirs.toKm(lon, lat).map((v, k) => (v * 1000) / file.unit + file.offset[k]) : [lon, lat];
    const [u, v] = geo.toCell(model[0], model[1]).map((c) => Math.floor(c + 0.5));
    const k = j * w + i;
    if (!(u >= 0 && v >= 0 && u < tiff.width && v < tiff.height)) { outside[k] = true; continue; }
    const s = v * tiff.width + u;
    samples[s]++;
    values[k] = source.values[s];
    masked[k] = source.masked[s];
  }
  let never = 0, twice = 0;
  for (const n of samples) { if (n === 0) never++; else if (n >= 2) twice++; }
  if (plant === 'receipt_off_by_one') never++;
  const center = (k) => Number(p.center?.[k] ?? 0);
  const crs = `geo.projection@1:${p.kind}:${center(0)},${center(1)}:${(p.parallels ?? [0, 0]).join(',')}`;
  return {
    grid: { width: w, height: h, dtype: tiff.dtype, origin: [(origin[0] - at[0]) / scale, -(origin[1] - at[1]) / scale], cell: [cell / scale, cell / scale], crs, values, masked, outside },
    receipt: { never, twice, sum: never + twice, unit: 'count', cells: tiff.width * tiff.height },
  };
}

export function gridImport(tiff, params, documents, plant) {
  if (typeof params.unit !== 'string' || !params.unit) throw new Refused('geo.params', 'unit names no unit for the grid\'s values');
  const made = params.grid === undefined ? { grid: plainGrid(tiff, params.unit, plant) } : reprojected(tiff, projectionItem(params.projection, documents), params.grid, plant);
  const grid = { ...made.grid, unit: params.unit };
  const bytes = encodeGrid(grid);
  const report = {
    size: [grid.width, grid.height], dtype: grid.dtype, crs: grid.crs, unit: grid.unit, origin: grid.origin, cell: grid.cell,
    masked: grid.masked.filter((m, k) => m && !grid.outside?.[k]).length,
    ...(grid.outside ? { outside: grid.outside.filter(Boolean).length } : {}),
    ...(made.receipt ? { reprojection: made.receipt } : {}),
  };
  return { grid: bytes, report: Buffer.from(JSON.stringify(report)) };
}

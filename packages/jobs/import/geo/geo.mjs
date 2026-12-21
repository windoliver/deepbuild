import { createHash } from 'node:crypto';
import { gridImport } from './grid.mjs';
import { plateHeights } from './heights.mjs';
import { buildLayer } from './layer.mjs';
import { geojsonFeatures, topojsonFeatures } from './read.mjs';
import { Refused } from './rings.mjs';
import { encodeShapes } from './shapes.mjs';
import { readTiff } from './tiff.mjs';

const PLANT = process.env.DEEP_899_PLANT;
const GRID_PLANT = process.env.DEEP_1371_PLANT;

const sha256 = (b) => createHash('sha256').update(b).digest('hex');

const listed = (given) => (Array.isArray(given) ? given : given === undefined ? [] : [given]);

function filesOf(inputs) {
  const list = [...listed(inputs?.file), ...listed(inputs?.period)];
  return new Map(list.map((b64) => { const b = Buffer.from(String(b64), 'base64'); return [sha256(b), b]; }));
}

function projectionItem(id, inputs) {
  if (typeof id !== 'string' || !id) throw new Refused('geo.params', 'projection names no item');
  for (const b64 of listed(inputs?.document)) {
    const item = JSON.parse(Buffer.from(String(b64), 'base64').toString('utf8'))?.items?.[id];
    if (item) return item.params ?? {};
  }
  throw new Refused('geo.projection', `no document given holds the projection item \`${id}\``);
}

function csvCell(v) {
  const s = typeof v === 'number' && Number.isNaN(v) ? '' : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function placesOf(periods) {
  const points = periods.flatMap((p) => p.features.filter((f) => f.type === 'Point' || f.type === 'MultiPoint').flatMap((f) => (f.type === 'Point' ? [f.coordinates] : f.coordinates).map((c) => ({ c, f, p }))));
  const names = [...new Set(points.flatMap(({ f }) => Object.keys(f.properties ?? {})))].filter((n) => !['lon', 'lat', 'from', 'to'].includes(n)).sort();
  const lines = [['lon', 'lat', 'from', 'to', ...names].join(',')];
  for (const { c, f, p } of points) lines.push([c[0], c[1], p.from, p.to, ...names.map((n) => f.properties?.[n] ?? '')].map(csvCell).join(','));
  return `${lines.join('\n')}\n`;
}

function layerImport(params, inputs) {
  const files = filesOf(inputs);
  if (!Array.isArray(params.files) || !params.files.length) throw new Refused('geo.params', 'files names no file');
  if (typeof params.key !== 'string' || !params.key) throw new Refused('geo.params', 'key names no property');
  const read = params.from === 'topojson' ? topojsonFeatures : geojsonFeatures;
  const periods = params.files.map((entry, i) => {
    const bytes = files.get(entry.file);
    if (!bytes) throw new Refused('geo.input', `files[${i}] names ${entry.file}, which no input holds`);
    const label = `file ${i + 1} (${entry.from}–${entry.to})`;
    return { from: Number(entry.from), to: Number(entry.to), features: read(bytes.toString('utf8'), label) };
  });
  const layer = buildLayer({ periods, key: params.key, snap: Number(params.snap ?? 1e-7), groupBy: params.group_by ?? [], plant: PLANT });
  const anchorColumns = [{ name: 'anchor_lon', type: 'f64' }, { name: 'anchor_lat', type: 'f64' }];
  const groupColumns = layer.groups.length ? [...new Set(layer.groups.map((g) => g.column))].flatMap((c) => [{ name: `anchor_lon:${c}`, type: 'f64', group: c, i: 0 }, { name: `anchor_lat:${c}`, type: 'f64', group: c, i: 1 }]) : [];
  const columns = [...layer.columns.map((c) => ({ name: c.name, type: c.type })), ...anchorColumns, ...groupColumns];
  const groupAt = (column, value, period) => layer.groups.find((g) => g.column === column && g.value === value && g.period === period)?.at;
  const blank = columns.map((c) => (c.type === 'str' ? '' : NaN)).slice(layer.columns.length);
  const shapes = encodeShapes({
    arcs: layer.arcs,
    columns,
    lines: layer.lines.map((l) => ({
      key: l.key,
      refs: l.refs,
      rows: l.rows.map((r) => ({ from: r.from, to: r.to, cells: [...layer.columns.map((c) => c.of(r.f)), ...blank] })),
    })),
    regions: layer.entries.map((e, g) => ({
      key: e.key,
      polygons: e.refs,
      rows: e.rows.map((r) => ({
        from: r.from, to: r.to,
        cells: [
          ...layer.columns.map((c) => c.of(r.f)),
          layer.anchors[g][0], layer.anchors[g][1],
          ...groupColumns.map((gc) => groupAt(gc.group, String(layer.columns.find((c) => c.name === gc.group).of(r.f)), r.period)[gc.i]),
        ],
      })),
    })),
  });
  return {
    shapes,
    table: Buffer.from(placesOf(periods)),
    report: Buffer.from(JSON.stringify(layer.receipt)),
  };
}

function heightImport(params, inputs) {
  const files = filesOf(inputs);
  const bytes = files.get(params.file);
  if (!bytes) throw new Refused('geo.input', `file names ${params.file}, which no input holds`);
  const tiff = readTiff(bytes);
  const p = projectionItem(params.projection, inputs);
  const unitsPerKm = Number(p.placement?.plate?.scale);
  if (!(unitsPerKm > 0)) throw new Refused('geo.projection', `the projection item \`${params.projection}\` places its map on no plate, {placement: {plate: {plate, scale}}}`);
  const out = plateHeights(tiff, {
    projection: { kind: p.kind, center: p.center, parallels: p.parallels },
    unitsPerKm,
    size: params.plate?.size, spacing: Number(params.plate?.spacing ?? 1), nodata: params.nodata ?? 'refuse',
  });
  const heightmap = out.png;
  return {
    heightmap,
    report: Buffer.from(JSON.stringify({ sha256: sha256(heightmap), range: out.range, size: [out.cols, out.rows], source: out.source })),
  };
}

function dataImport(params, inputs) {
  const bytes = filesOf(inputs).get(params.file);
  if (!bytes) throw new Refused('geo.input', `file names ${params.file}, which no input holds`);
  return gridImport(readTiff(bytes, 'data'), params, listed(inputs?.document), GRID_PLANT);
}

function convert(params, inputs) {
  switch (params?.from) {
    case 'geojson': case 'topojson': return layerImport(params, inputs);
    case 'geotiff': return params.role === 'data' ? dataImport(params, inputs) : heightImport(params, inputs);
    default: throw new Refused('geo.params', `from is ${JSON.stringify(params?.from)}, and this tool imports geojson, topojson and geotiff`);
  }
}

function answer(line) {
  try {
    const { params, inputs } = JSON.parse(line);
    const out = convert(params ?? {}, inputs ?? {});
    return `${JSON.stringify({ outputs: Object.fromEntries(Object.entries(out).map(([n, b]) => [n, b.toString('base64')])) })}\n`;
  } catch (e) {
    return `${JSON.stringify({ refused: `${e instanceof Refused ? e.code : 'geo_unreadable'}: ${e.message}` })}\n`;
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

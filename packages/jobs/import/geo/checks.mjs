import { createHash } from 'node:crypto';
import { inside } from './rings.mjs';
import { decodeShapes } from './shapes.mjs';
import { DELIMITERS, Rows } from '../table/text.mjs';
import { periodName, periodsOf, regionRings, sampled, topologyFindings } from './topology.mjs';

const GROUP = /^anchor_lon:(.+)$/;

function periodAt(periods, at) {
  return periods.find((p) => p.at <= at && (at < p.to || Number.isNaN(p.to)));
}

function cellOf(shapes, column, row) {
  const c = shapes.columns.find((col) => col.name === column);
  return c ? String(c.cells[row]) : undefined;
}

const groupColumns = (shapes) => shapes.columns.map((c) => GROUP.exec(c.name)?.[1]).filter((c) => c !== undefined);

function ringsOf(shapes) {
  const cache = new Map();
  return (g) => { if (!cache.has(g)) cache.set(g, regionRings(shapes, g)); return cache.get(g); };
}

function tableRows(bytes) {
  const rows = [];
  const reader = new Rows(DELIMITERS.comma, (cells) => rows.push(cells.map((c) => c.toString('utf8'))));
  reader.push(bytes);
  reader.end();
  const [names = [], ...body] = rows;
  return body.map((cells) => Object.fromEntries(names.map((n, i) => [n, cells[i]])));
}

function withinFindings(shapes, table, columns, plant) {
  const periods = periodsOf(shapes).map((p) => ({ ...p, held: sampled(p.held, plant) }));
  const rings = ringsOf(shapes);
  const byGroup = columns.group !== undefined;
  const named = byGroup ? columns.group : columns.key;
  if (byGroup && !shapes.columns.some((c) => c.name === named)) return [`the layer has no column ${named} to group its regions by`];
  const out = [];
  tableRows(table).forEach((row, i) => {
    const [lon, lat, year] = [row[columns.lon], row[columns.lat], row[columns.period]].map(Number);
    const name = `row ${i + 1} (${columns.lon} ${lon}, ${columns.lat} ${lat}, ${columns.period} ${year})`;
    const p = periodAt(periods, year);
    if (!p) { out.push(`${name}: no period of the layer holds ${year}`); return; }
    const found = p.held.filter(([g]) => inside(rings(g), [lon, lat]));
    const got = [...new Set(found.flatMap(([g, r]) => (byGroup ? [cellOf(shapes, named, r)] : [shapes.regions[g].key])))];
    const want = row[named];
    if (!got.includes(want)) out.push(`${name} in ${periodName(p)}: expected \`${want}\` (${named}), found ${got.length ? got.map((v) => `\`${v}\``).join(', ') : 'none'}`);
  });
  return out;
}

function anchorsOf(shapes, periods) {
  const number = (column, row) => Number(cellOf(shapes, column, row));
  const regions = periods.flatMap((p) => p.held.map(([g, r]) => ({
    what: `region \`${shapes.regions[g].key}\` in ${periodName(p)}`, members: [g], at: [number('anchor_lon', r), number('anchor_lat', r)],
  })));
  const groups = groupColumns(shapes).flatMap((c) => periods.flatMap((p) => {
    const values = new Map();
    for (const [g, r] of p.held) {
      const v = cellOf(shapes, c, r);
      if (!values.has(v)) values.set(v, { what: `${c} \`${v}\` in ${periodName(p)}`, members: [], at: [number(`anchor_lon:${c}`, r), number(`anchor_lat:${c}`, r)] });
      values.get(v).members.push(g);
    }
    return [...values.values()];
  }));
  return [...regions, ...groups];
}

function labelsFindings(shapes, plant) {
  const periods = periodsOf(shapes).map((p) => ({ ...p, held: sampled(p.held, plant) }));
  if (!shapes.columns.some((c) => c.name === 'anchor_lon')) return ['the layer has no anchor_lon and anchor_lat columns, so no anchor is held to its region'];
  const rings = ringsOf(shapes);
  return anchorsOf(shapes, periods)
    .filter((a) => !a.members.some((g) => inside(rings(g), a.at)))
    .map((a) => `the anchor of ${a.what} at [${a.at.join(', ')}] lies outside it`);
}

function judged(name, failures) {
  return {
    outcome: failures.length ? 'failed' : 'passed', testsRun: 1, evidence: [], read: [], mask: null,
    failures: failures.map((message) => ({ test: name, file: 'geo/checks.mjs', line: 1, stack: null, assertion: true, message: `${name}: ${message}` })),
  };
}

function given(spec, name) {
  const sha = spec?.job?.params?.[name];
  const b64 = spec?.job?.inputs?.[name];
  if (typeof sha !== 'string' || typeof b64 !== 'string') throw Error(`${name} names no asset by its content key, with its bytes as the input ${name}`);
  const bytes = Buffer.from(b64, 'base64');
  const held = createHash('sha256').update(bytes).digest('hex');
  if (held !== sha) throw Error(`${name} names ${sha}, and the bytes given hash to ${held}`);
  return bytes;
}

const FINDINGS = {
  'geo.topology': (spec, plant) => {
    const { tiles = false, area = 0.01 } = spec.job.params;
    return topologyFindings(decodeShapes(given(spec, 'layer')), { tiles, area }, plant);
  },
  'geo.within': (spec, plant) => withinFindings(decodeShapes(given(spec, 'layer')), given(spec, 'table'), spec.job.params.rows, plant),
  'geo.labels': (spec, plant) => labelsFindings(decodeShapes(given(spec, 'layer')), plant),
};

export const GEO_CHECKS = Object.keys(FINDINGS);

export function geoCheck(name) {
  return async (spec) => {
    try {
      return judged(name, FINDINGS[name](spec, process.env.DEEP_899_PLANT));
    } catch (e) {
      return judged(name, [`its inputs don't read: ${e instanceof Error ? e.message : String(e)}`]);
    }
  };
}

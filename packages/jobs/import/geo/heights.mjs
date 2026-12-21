import { crc32 } from 'node:zlib';
import { deflated } from './deflate.mjs';
import { Refused } from './rings.mjs';
import { RADIUS_KM } from './topology.mjs';
import { georeferenced } from './tiff.mjs';

const RAD = Math.PI / 180, DEG = 180 / Math.PI;
const wrap = (d) => ((((d + 180) % 360) + 360) % 360) - 180;

export function projection({ kind, center, parallels = [0, 0] }) {
  const [lon0, lat0] = center;
  const [p1, p2] = parallels.map((p) => p * RAD);
  const phi0 = lat0 * RAD;
  const conic = (n, rho, r0) => ({
    forward: (dl, lat) => { const r = rho(lat * RAD); return [r * Math.sin(n * dl * RAD), r0 - r * Math.cos(n * dl * RAD)]; },
    dlon: (x, y) => (Math.atan2(Math.sign(n) * x, Math.sign(n) * (r0 - y)) / n) * DEG,
  });
  let f;
  switch (kind) {
    case 'equirectangular': {
      const c = Math.cos(phi0);
      f = { forward: (dl, lat) => [c * dl * RAD, (lat - lat0) * RAD], inverse: (x, y) => [(x / c) * DEG, lat0 + y * DEG] };
      break;
    }
    case 'mercator': {
      const c = Math.cos(phi0), psi0 = Math.asinh(Math.tan(phi0));
      f = { forward: (dl, lat) => [c * dl * RAD, c * (Math.asinh(Math.tan(lat * RAD)) - psi0)], inverse: (x, y) => [(x / c) * DEG, Math.atan(Math.sinh(y / c + psi0)) * DEG] };
      break;
    }
    case 'albers': {
      const n = (Math.sin(p1) + Math.sin(p2)) / 2;
      const k = Math.cos(p1) ** 2 + 2 * n * Math.sin(p1);
      const rho = (phi) => Math.sqrt(k - 2 * n * Math.sin(phi)) / n;
      const r0 = rho(phi0);
      const c = conic(n, rho, r0);
      f = { forward: c.forward, inverse: (x, y) => [c.dlon(x, y), Math.asin((k - n * n * (x * x + (r0 - y) ** 2)) / (2 * n)) * DEG] };
      break;
    }
    case 'lambert_conic': {
      const psi1 = Math.asinh(Math.tan(p1));
      const n = p1 === p2 ? Math.sin(p1) : Math.log(Math.cos(p1) / Math.cos(p2)) / (Math.asinh(Math.tan(p2)) - psi1);
      const F = (Math.cos(p1) * Math.exp(n * psi1)) / n;
      const rho = (phi) => F * Math.exp(-n * Math.asinh(Math.tan(phi)));
      const r0 = rho(phi0);
      const c = conic(n, rho, r0);
      f = { forward: c.forward, inverse: (x, y) => [c.dlon(x, y), Math.atan(Math.sinh(Math.log(Math.abs(F) / Math.hypot(x, r0 - y)) / n)) * DEG] };
      break;
    }
    case 'orthographic': {
      const c0 = Math.cos(phi0), s0 = Math.sin(phi0);
      f = {
        forward: (dl, lat) => [Math.cos(lat * RAD) * Math.sin(dl * RAD), c0 * Math.sin(lat * RAD) - s0 * Math.cos(lat * RAD) * Math.cos(dl * RAD)],
        inverse: (x, y) => {
          const d = Math.sqrt(Math.max(0, (1 - Math.hypot(x, y)) * (1 + Math.hypot(x, y))));
          return [Math.atan2(x, d * c0 - y * s0) * DEG, Math.atan2(d * s0 + y * c0, Math.hypot(x, d * c0 - y * s0)) * DEG];
        },
      };
      break;
    }
    default: throw new Refused('geo.projection', `\`${kind}\` names no entry of geo.projection@1`);
  }
  return {
    toKm: (lon, lat) => f.forward(wrap(lon - lon0), lat).map((v) => v * RADIUS_KM),
    fromKm: (X, Y) => { const [dl, lat] = f.inverse(X / RADIUS_KM, Y / RADIUS_KM); return [wrap(lon0 + dl), lat]; },
  };
}

function png16(cols, rows, samples) {
  const raw = Buffer.alloc((cols * 2 + 1) * rows);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) raw.writeUInt16BE(samples[r * cols + c], r * (cols * 2 + 1) + 1 + c * 2);
  const chunk = (type, body) => {
    const head = Buffer.alloc(4);
    head.writeUInt32BE(body.length);
    const t = Buffer.from(type, 'latin1');
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([t, body])));
    return Buffer.concat([head, t, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(cols, 0);
  ihdr.writeUInt32BE(rows, 4);
  ihdr[8] = 16;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflated(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const cells = (size, spacing) => {
  const n = size / spacing, near = Math.round(n);
  return Math.abs(n - near) <= 1e-9 * Math.max(near, 1) ? Math.max(near, 1) : Math.ceil(n);
};

const TRANSFORMS = { 7: 'mercator', 8: 'lambert_conic', 11: 'albers', 17: 'equirectangular', 21: 'orthographic' };
const UNITS = { 9001: 1, 9002: 0.3048, 9003: 1200 / 3937 };

export function projectionOfFile(keys) {
  const kind = TRANSFORMS[keys.get(3075)];
  if (!kind) return null;
  const first = (...ids) => ids.map((id) => keys.get(id)).find((v) => v !== undefined)?.[0];
  const unit = UNITS[keys.get(3076) ?? 9001];
  if (unit === undefined) throw new Refused('geo.crs_unsupported', `its linear unit ${keys.get(3076)} isn't read`);
  return {
    kind,
    center: [first(3080, 3084, 3088) ?? 0, first(3081, 3085, 3089) ?? 0],
    parallels: [first(3078) ?? 0, first(3079) ?? first(3078) ?? 0],
    offset: [first(3082, 3086) ?? 0, first(3083, 3087) ?? 0],
    unit,
  };
}

export function plateHeights(tiff, { projection: p, unitsPerKm, size, spacing, nodata = 'refuse' }) {
  const geo = georeferenced(tiff);
  const project = projection(p);
  const fileProjection = geo.geographic ? null : projectionOfFile(tiff.keys);
  const theirs = fileProjection ? projection(fileProjection) : null;
  if (!geo.geographic && !theirs) throw new Refused('geo.crs_unsupported', `its coordinates are projected by transform ${tiff.keys.get(3075) ?? 'unnamed'}, which no geo.projection@1 entry names`);
  const { width, height, values } = tiff;
  const isNodata = (v) => Number.isNaN(v) || (tiff.nodata !== undefined && v === tiff.nodata);
  let min = Infinity, max = -Infinity;
  for (const v of values) if (!isNodata(v)) { min = Math.min(min, v); max = Math.max(max, v); }
  for (let i = 0; i < values.length; i++) {
    if (!isNodata(values[i])) continue;
    if (nodata !== 'sea_level') {
      const [col, row] = [i % width, Math.floor(i / width)];
      const at = geo.toModel(col, row);
      throw new Refused('geo.nodata', `its cell [${col}, ${row}] (column, row) at ${geo.geographic ? `[${at.join(', ')}]` : `model [${at.join(', ')}]`} is nodata (${tiff.nodata ?? 'NaN'}); set nodata: sea_level to read it as 0 m`);
    }
    values[i] = 0;
  }
  const sizes = Array.isArray(size) ? size : [size, size];
  const [cols, rows] = sizes.map((s) => cells(s, spacing) + 1);
  const read = (u, v) => {
    if (u < -0.5 || v < -0.5 || u > width - 0.5 || v > height - 0.5) return undefined;
    const [x, y] = [Math.min(Math.max(u, 0), width - 1), Math.min(Math.max(v, 0), height - 1)];
    const [x0, y0] = [Math.min(Math.floor(x), width - 2 < 0 ? 0 : width - 2), Math.min(Math.floor(y), height - 2 < 0 ? 0 : height - 2)];
    const [x1, y1] = [Math.min(x0 + 1, width - 1), Math.min(y0 + 1, height - 1)];
    const [fx, fy] = [x - x0, y - y0];
    const at = (c, r) => values[r * width + c];
    return (at(x0, y0) * (1 - fx) + at(x1, y0) * fx) * (1 - fy) + (at(x0, y1) * (1 - fx) + at(x1, y1) * fx) * fy;
  };
  const heights = new Float64Array(cols * rows);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const x = sizes[0] * (c / (cols - 1) - 0.5), z = sizes[1] * (r / (rows - 1) - 0.5);
    const [lon, lat] = project.fromKm(x / unitsPerKm, -z / unitsPerKm);
    const model = theirs ? theirs.toKm(lon, lat).map((v, k) => (v * 1000) / fileProjection.unit + fileProjection.offset[k]) : [lon, lat];
    const [u, v] = geo.toCell(model[0], model[1]);
    const h = read(u, v);
    if (h === undefined) throw new Refused('geo.no_coverage', `the plate's sample (${c}, ${r}) at [${lon}, ${lat}] lies outside the file's bounds`);
    heights[r * cols + c] = h;
  }
  let lo = Infinity, hi = -Infinity;
  for (const h of heights) { lo = Math.min(lo, h); hi = Math.max(hi, h); }
  const span = hi - lo;
  const samples = Array.from(heights, (h) => (span > 0 ? Math.round(((h - lo) / span) * 65535) : 0));
  const corners = [[-0.5, -0.5], [width - 0.5, height - 0.5]].map(([c, r]) => geo.toModel(c, r));
  return { png: png16(cols, rows, samples), range: [lo, hi], cols, rows, source: { width, height, dtype: tiff.dtype, min, max, bounds: [Math.min(corners[0][0], corners[1][0]), Math.min(corners[0][1], corners[1][1]), Math.max(corners[0][0], corners[1][0]), Math.max(corners[0][1], corners[1][1])], projection: geo.geographic ? 'lon/lat' : { kind: fileProjection.kind, center: fileProjection.center, parallels: fileProjection.parallels } } };
}

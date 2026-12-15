import { createHash } from 'node:crypto';
import { tableProbe } from '../table/probe.mjs';
import { decodePng } from './png.mjs';

const SIZES = { i32: 4, u16: 2, u8: 1 };

function atlasFault(png, set) {
  let image;
  try { image = decodePng(png); } catch (e) { return `the atlas isn't a PNG this check decodes: ${e.message}`; }
  const { cell, margin, separation } = set.params.atlas;
  const step = [cell[0] + separation[0], cell[1] + separation[1]];
  const columns = Math.floor((image.width - margin[0] + separation[0]) / step[0]);
  if (columns < 1) return `the atlas is ${image.width} px wide, which holds no ${cell[0]} px column from margin ${margin[0]}`;
  const rows = Math.floor((image.height - margin[1] + separation[1]) / step[1]);
  const tiles = Buffer.from(set.params.columns.tile.data, 'base64');
  const frames = set.params.columns.frames && Buffer.from(set.params.columns.frames.data, 'base64');
  for (let i = 0; i < tiles.length; i += 2) {
    const last = tiles.readUInt16LE(i) + (frames ? frames.readUInt8(i / 2) - 1 : 0);
    if (last >= columns * rows) return `row ${i / 2} draws atlas cell ${last}, past the ${columns * rows} its ${cell.join(' × ')} px cells from margin ${margin.join(', ')} hold`;
  }
  return undefined;
}

function setFault(id, set, sha) {
  const p = set?.params;
  if (set?.kind !== 'marks@1' || p?.mark !== 'image' || !p.atlas || !p.columns) return `items/${id} is no atlas tile set (marks@1, mark image, with an atlas and columns)`;
  if (p.atlas.asset !== sha) return `items/${id}/params/atlas/asset names ${p.atlas.asset}, not the atlas written beside it, ${sha}`;
  for (const [name, dtype] of Object.entries({ cx: 'i32', cy: 'i32', tile: 'u16', flip: 'u8' })) {
    const c = p.columns[name];
    if (c?.dtype !== dtype || c.len !== p.n || Buffer.from(String(c.data ?? ''), 'base64').length !== SIZES[dtype] * p.n) return `items/${id}/params/columns/${name} isn't ${p.n} values of ${dtype}`;
  }
  return undefined;
}

export function tilemapOutputs(outputs) {
  const bytes = (n) => Buffer.from(String(outputs[n] ?? ''), 'base64');
  let tables;
  try { tables = JSON.parse(bytes('tables').toString('utf8')); } catch (e) { return `the tables output isn't JSON: ${e.message}`; }
  const texts = Object.entries(tables ?? {});
  if (!texts.length || texts.some(([, t]) => typeof t !== 'string')) return 'the tables output is no object of each layer to its table';
  for (const [layer, t] of [['table', bytes('table')], ['objects', bytes('objects')], ...texts.map(([l, t]) => [l, Buffer.from(t, 'utf8')])]) {
    const fault = tableProbe(t);
    if (fault) return `the table probe, at ${layer}: ${fault}`;
  }
  let doc;
  try { doc = JSON.parse(bytes('fragment').toString('utf8')); } catch (e) { return `the fragment isn't JSON: ${e.message}`; }
  const items = Object.entries(doc?.items ?? {});
  if (doc?.format !== 1 || !items.length) return 'the fragment is no document of format 1 with items';
  const png = bytes('atlas');
  const sha = createHash('sha256').update(png).digest('hex');
  if (doc.assets?.[sha]?.sha256 !== sha) return `the fragment's assets hold no ${sha}, the atlas written beside it`;
  for (const [id, set] of items) {
    const fault = setFault(id, set, sha) ?? atlasFault(png, set);
    if (fault) return fault;
  }
  return undefined;
}

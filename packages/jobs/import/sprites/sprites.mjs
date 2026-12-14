import { createHash } from 'node:crypto';
import { refusal } from './ase.mjs';
import { clipsOf, framesOf, slicesOf } from './frames.mjs';
import { encodePng } from './png.mjs';

const PLANT = process.env.DEEP_516_PLANT;
const PLANT_2377 = process.env.DEEP_2377_PLANT;
const PLANT_2378 = process.env.DEEP_2378_PLANT;
const COLUMNS = 16;
const MOST_FRAMES = 255;
const FLICKS_PER_MS = 705_600;

const gcd = (a, b) => (b ? gcd(b, a % b) : a);
const rational = (p, q) => {
  const d = gcd(p, q);
  return q / d === 1 ? `${p / d}` : `${p / d}/${q / d}`;
};
const itemId = (name, taken) => {
  const base = name.toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^[^a-z0-9]+|-+$/g, '') || 'clip';
  let n = 0;
  while (taken.has(n ? `${base}-${n}` : base)) n += 1;
  return n ? `${base}-${n}` : base;
};
const column = (dtype, values) => {
  const size = { i32: 4, u16: 2, u8: 1 }[dtype];
  const b = Buffer.alloc(size * values.length);
  values.forEach((v, i) => (dtype === 'i32' ? b.writeInt32LE(v, i * 4) : dtype === 'u16' ? b.writeUInt16LE(v, i * 2) : b.writeUInt8(v, i)));
  return { dtype, len: values.length, data: b.toString('base64') };
};

function atRate(clip, [p, q]) {
  const near = (t) => Math.round((t * p) / (1000 * q));
  const ends = clip.reduce((e, f) => [...e, e[e.length - 1] + f.ms], [0]);
  if (ends.some((t) => Math.abs(near(t) * 1000 * q - t * p) >= p) || ends.some((t, k) => k && near(t) <= near(ends[k - 1]))) return undefined;
  return clip.flatMap((f, k) => Array(near(ends[k + 1]) - near(ends[k])).fill(f.frame));
}

function cellsOf(name, clip, rate) {
  const timed = rate && atRate(clip, rate);
  if (timed && timed.length <= MOST_FRAMES) return { cells: timed, rate: rational(...rate) };
  const step = clip.reduce((g, f) => gcd(g, f.ms), 0);
  const cells = clip.flatMap((f) => Array(f.ms / step).fill(f.frame));
  if (cells.length > MOST_FRAMES) throw refusal('clip_long', `the clip ${JSON.stringify(name)} shows frames of ${clip.map((f) => f.ms).join(', ')} ms, which at one rate of ${rational(1000, step)} a second need ${cells.length} atlas cells, past the ${MOST_FRAMES} a row's frames hold`, { clip: name, cells: cells.length });
  return { cells, rate: rational(1000, step) };
}

function atlasOf(frames, played) {
  const [w, h] = [frames[0].width, frames[0].height];
  const cells = played.flatMap((p) => p.cells);
  const columns = Math.min(cells.length, COLUMNS);
  const width = columns * w;
  const data = new Uint8Array(width * Math.ceil(cells.length / columns) * h * 4);
  cells.forEach((f, k) => {
    const [x, y] = [(k % columns) * w, Math.floor(k / columns) * h];
    for (let row = 0; row < h; row += 1) data.set(frames[f].data.subarray(row * w * 4, (row + 1) * w * 4), ((y + row) * width + x) * 4);
  });
  return encodePng({ width, height: data.length / (width * 4), data });
}

function fragmentOf(frames, clips, played, sha, pivot, nest) {
  const [w, h] = [frames[0].width, frames[0].height];
  const items = {};
  const taken = new Set();
  const add = (name, item) => {
    const id = itemId(name, taken);
    taken.add(id);
    items[id] = { id, ...item };
    return id;
  };
  let tile = 0;
  const starts = Object.fromEntries(Object.keys(clips).map((name, k) => [name, [k, (tile += played[k].cells.length) - played[k].cells.length]]));
  const flipbook = (name, slot, order, parent) => {
    const [k, start] = starts[name];
    const { cells, rate } = played[k];
    add(name, {
      kind: 'marks@1', layer: 'main', name, ...(parent && { parent }), order, at: { pos: [slot * w + (pivot?.[0] ?? w / 2), pivot?.[1] ?? h / 2, 0] },
      params: {
        mark: 'image', n: 1,
        atlas: { asset: sha, cell: [w, h], margin: [0, 0], separation: [0, 0], ...(pivot && { anchor: [pivot[0] / w, pivot[1] / h] }) },
        grid: { shape: 'square', cell: [w, h] },
        columns: {
          cx: column('i32', [0]), cy: column('i32', [0]), tile: column('u16', [start]), flip: column('u8', [0]),
          ...(cells.length > 1 && { frames: column('u8', [cells.length]), frame_rate: { dtype: 'str', len: 1, data: [rate] } }),
        },
      },
    });
  };
  const nested = (groups, parent) => groups.forEach((g, k) => {
    const order = `a${String(PLANT_2378 === 'fragment_top_to_bottom' ? groups.length - 1 - k : k).padStart(3, '0')}`;
    const id = add(g.name, { kind: 'group@1', layer: 'main', name: g.name, ...(parent && { parent }), order, at: { pos: [0, 0, 0] }, params: { opacity: g.opacity, blend: g.blend } });
    if (g.children) nested(g.children, id);
    else nest.tags.forEach((t, slot) => flipbook(`${nest.layers[g.layer]} ${t}`, slot, `a${String(slot).padStart(3, '0')}`, id));
  });
  if (nest) nested(nest.groups);
  else Object.keys(clips).forEach((name, k) => flipbook(name, k, `a${k}`));
  const names = Object.keys(clips).join(', ');
  return {
    format: 1, id: 'sprites', profile: 'figure', title: `Sprite clips ${names}`,
    description: `The clips ${names} of a ${w} x ${h} sprite, each a flipbook of its frames for their durations.`,
    items,
    size: [(nest ? nest.tags : Object.keys(clips)).length * w, h], budget: { class: 'figure' }, layers: { main: { writer: 'import', title: 'Sprite import', order: 'a0' } },
    assets: { [sha]: { sha256: sha, license: 'NOASSERTION' } },
  };
}

function markersOf(beats) {
  const counted = {};
  return Object.fromEntries(beats.map((b) => {
    counted[b.kind] = (counted[b.kind] ?? -1) + 1;
    const flicks = (ms) => Math.round(ms * FLICKS_PER_MS);
    return [`${b.kind}.${counted[b.kind]}`, { kind: b.kind, t: flicks(b.time), ...(b.kind === 'hit' && { hold: flicks(b.hold) }) }];
  }));
}

export function importSprites(params, file, image) {
  const { frames: all, links, tags, slices, layers, rate, pivot, beats = [], dropped = [], palette, groups } = framesOf(params, file, image, PLANT === 'drops_trim_offsets', PLANT_2378);
  if (!tags.length) throw refusal('tags_missing', 'the file tags no frames, so it holds no clip; tag each run of frames that plays as one');
  const { clips, plays, ground } = clipsOf(tags, all, layers, PLANT_2377);
  const { table, anchors: anchored } = slicesOf(slices, all, layers, PLANT_2377);
  const kept = all.flatMap((_, k) => (!links || links[k] === k ? [k] : []));
  const at = new Map(kept.map((k, n) => [k, n]));
  const to = (k) => at.get(links ? links[k] : k);
  const frames = kept.map((k) => all[k]);
  for (const clip of Object.values(clips)) for (const f of clip) f.frame = to(f.frame);
  const anchors = {};
  for (const [n, a] of Object.entries(anchored)) anchors[`frame.${to(Number(n.slice(6)))}`] ??= a;
  const played = Object.entries(clips).map(([name, clip]) => cellsOf(name, clip, rate));
  const atlas = atlasOf(frames, played);
  const sha = createHash('sha256').update(atlas).digest('hex');
  const colors = palette && [...new Set(palette.map((c) => `#${(c ?? [0, 0, 0]).slice(0, 3).map((v) => v.toString(16).padStart(2, '0')).join('')}`))];
  return {
    ...Object.fromEntries(frames.map((f, k) => [`frame.${k}`, encodePng(f)])),
    clips: Buffer.from(JSON.stringify(clips), 'utf8'),
    plays: Buffer.from(JSON.stringify(plays), 'utf8'),
    slices: Buffer.from(table, 'utf8'),
    anchors: Buffer.from(JSON.stringify(anchors), 'utf8'),
    ground: Buffer.from(JSON.stringify(ground), 'utf8'),
    atlas,
    fragment: Buffer.from(JSON.stringify(fragmentOf(frames, clips, played, sha, pivot, groups && { groups, layers, tags: tags.map((t) => t.name) })), 'utf8'),
    ...(beats.length && { markers: Buffer.from(JSON.stringify(markersOf(beats)), 'utf8') }),
    dropped: Buffer.from(JSON.stringify(dropped), 'utf8'),
    ...(colors && { palette: Buffer.from(`${JSON.stringify({ colors })}\n`, 'utf8') }),
  };
}

function answer(line) {
  const { params, inputs } = JSON.parse(line);
  const bytes = (b64) => (b64 === undefined ? undefined : Buffer.from(String(b64), 'base64'));
  try {
    const out = importSprites(params ?? {}, bytes(inputs?.file) ?? Buffer.alloc(0), [inputs?.image ?? []].flat().map(bytes));
    return `${JSON.stringify({ outputs: Object.fromEntries(Object.entries(out).map(([n, b]) => [n, b.toString('base64')])) })}\n`;
  } catch (e) {
    return `${JSON.stringify({ refused: e.refusal ? `${e.refusal.code}: ${e.message}` : `sprite_unreadable: ${e.message}` })}\n`;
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

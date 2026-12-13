import { readAse, refusal } from './ase.mjs';
import { readSheet } from './sheet.mjs';

const isAse = (b) => b.length >= 6 && b[4] === 0xe0 && b[5] === 0xa5;

function placed(f, offset) {
  const [w, h] = f.source;
  const data = new Uint8Array(w * h * 4);
  for (let row = 0; row < f.height; row += 1) data.set(f.data.subarray(row * f.width * 4, (row + 1) * f.width * 4), ((offset[1] + row) * w + offset[0]) * 4);
  return { width: w, height: h, data, duration: f.duration };
}

export function framesOf(params, file, image, dropOffsets = false, plant = undefined) {
  const mode = params.layers ?? 'merge';
  if (!isAse(file)) {
    if (mode === 'each') throw refusal('layers_merged', 'a sheet\'s frames come merged, so its layers can\'t come in one each; import the .ase or .aseprite file for that');
    const sheet = readSheet(file, image);
    const size = sheet.frames[0].source.join(' × ');
    const other = sheet.frames.findIndex((f) => f.source.join(' × ') !== size);
    if (other >= 0) throw refusal('frame_sizes', `frame ${other} is ${sheet.frames[other].source.join(' × ')} px and frame 0 ${size} px, where a flipbook's frames share one size`, { frame: other });
    return { frames: sheet.frames.map((f) => placed(f, dropOffsets ? [0, 0] : f.offset)), tags: sheet.tags, slices: sheet.slices, layers: [null], rate: sheet.rate, pivot: sheet.pivot, beats: sheet.beats };
  }
  const ase = readAse(file, mode, plant);
  const count = ase.layers[0]?.frames.length ?? 0;
  return {
    frames: ase.layers.flatMap((l) => l.frames), links: ase.layers.flatMap((l, k) => l.links.map((f) => k * count + f)),
    tags: ase.tags, slices: ase.slices, layers: ase.layers.map((l) => l.name), dropped: ase.dropped, palette: ase.palette, groups: ase.groups,
  };
}

function groundOf(t) {
  const said = /^\s*ground\s*:(.*)$/m.exec(t.data ?? '');
  if (!said) return 'all';
  const value = said[1].trim().replace(/^\[(.*)\]$/, '$1').trim();
  if (value === 'all' || value === 'none') return value;
  const size = t.to - t.from + 1;
  const marks = value.split(/[\s,]+/).filter(Boolean);
  if (!marks.every((m) => /^\d+$/.test(m) && Number(m) >= 1 && Number(m) <= size)) throw refusal('sprite_unreadable', `the tag ${JSON.stringify(t.name)}'s user data says ground: ${said[1].trim()}, which is neither all, none nor a list of its frames 1 to ${size}`, { tag: t.name });
  return marks.map(Number);
}

function orderOf(t, plant) {
  const up = Array.from({ length: t.to - t.from + 1 }, (_, k) => t.from + k);
  const down = [...up].reverse();
  const direction = plant === 'ignores_direction' ? 'forward' : t.direction;
  const bounce = direction.startsWith('pingpong') && up.length > 1;
  const first = direction === 'reverse' || direction === 'pingpong_reverse' ? down : up;
  const second = first === up ? down : up;
  if (bounce && t.repeat && plant === 'ping_pong_pass_is_round_trip') return [...Array(t.repeat)].flatMap(() => [...first, ...second.slice(1, -1)]).concat(first[0]);
  const passes = t.repeat || (bounce ? 2 : 1);
  const order = [...Array(passes)].flatMap((_, p) => (!bounce ? first : p === 0 ? first : (p % 2 ? second : first).slice(1)));
  return bounce && !t.repeat ? order.slice(0, -1) : order;
}

export function clipsOf(tags, frames, layers, plant) {
  const count = frames.length / layers.length;
  const clips = {};
  const plays = {};
  const ground = {};
  for (const [k, layer] of layers.entries()) {
    for (const t of tags) {
      if (t.to >= count) throw refusal('sprite_unreadable', `the tag ${JSON.stringify(t.name)} names frame ${t.to}, and the file has ${count} frames`);
      const name = layer === null ? t.name : `${layer} ${t.name}`;
      if (Object.hasOwn(clips, name)) throw refusal('tags_repeat', `two of the file's tags are named ${JSON.stringify(t.name)}`, { tag: t.name });
      const order = orderOf(t, plant);
      clips[name] = order.map((i) => ({ frame: k * count + i, ms: frames[k * count + i].duration }));
      plays[name] = { loop: !t.repeat, ms: clips[name].reduce((n, f) => n + f.ms, 0) };
      const marks = groundOf(t);
      ground[name] = typeof marks === 'string' ? marks : order.flatMap((i, p) => (marks.includes(i - t.from + 1) ? [p + 1] : []));
    }
  }
  return { clips, plays, ground };
}

const cell = (v) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

export function slicesOf(slices, frames, layers, plant) {
  const count = frames.length / layers.length;
  const [width, height] = [frames[0].width, frames[0].height];
  const rows = [['slice', 'frame', 'x', 'y', 'w', 'h', 'left', 'top', 'right', 'bottom']];
  const anchors = {};
  const seen = new Set();
  for (const s of slices) {
    if (seen.has(s.name)) throw refusal('slices_repeat', `two of the file's slices are named ${JSON.stringify(s.name)}`, { slice: s.name });
    seen.add(s.name);
    const keys = [...s.keys].sort((a, b) => a.frame - b.frame);
    for (let f = 0; f < count; f += 1) {
      const key = plant === 'keeps_first_box' ? (keys[0].frame <= f ? keys[0] : undefined) : keys.findLast((k) => k.frame <= f);
      if (!key || key.w === 0 || key.h === 0) continue;
      const c = plant === 'drops_centers' ? undefined : key.center;
      const nine = c ? [c.x, c.y, key.w - c.x - c.w, key.h - c.y - c.h] : [];
      if (nine.some((v) => !Number.isInteger(v) || v < 0 || v > 0xffff)) throw refusal('slice_center', `the slice ${JSON.stringify(s.name)}'s center ${c.w} × ${c.h} px at (${c.x}, ${c.y}) doesn't lie inside its ${key.w} × ${key.h} px box at frame ${f}`, { slice: s.name, frame: f });
      rows.push([s.name, f, key.x, key.y, key.w, key.h, ...(c ? nine : ['', '', '', ''])].map((v) => cell(String(v))));
      if (!key.pivot) continue;
      const at = plant === 'pivot_from_frame_corner' ? [key.pivot.x, key.pivot.y] : [key.x + key.pivot.x, key.y + key.pivot.y];
      for (const l of layers.keys()) (anchors[`frame.${l * count + f}`] ??= {})[s.name] = [at[0] / width, at[1] / height];
    }
  }
  return { table: `${rows.map((r) => r.join(',')).join('\n')}\n`, anchors };
}

import { readAse, refusal } from './ase.mjs';
import { readSheet } from './sheet.mjs';

const isAse = (b) => b.length >= 6 && b[4] === 0xe0 && b[5] === 0xa5;

function placed(f, offset) {
  const [w, h] = f.source;
  const data = new Uint8Array(w * h * 4);
  for (let row = 0; row < f.height; row += 1) data.set(f.data.subarray(row * f.width * 4, (row + 1) * f.width * 4), ((offset[1] + row) * w + offset[0]) * 4);
  return { width: w, height: h, data, duration: f.duration };
}

export function framesOf(params, file, image, dropOffsets = false) {
  const mode = params.layers ?? 'merge';
  if (!isAse(file)) {
    if (mode === 'each') throw refusal('layers_merged', 'a sheet\'s frames come merged, so its layers can\'t come in one each; import the .ase or .aseprite file for that');
    const sheet = readSheet(file, image);
    const size = sheet.frames[0].source.join(' × ');
    const other = sheet.frames.findIndex((f) => f.source.join(' × ') !== size);
    if (other >= 0) throw refusal('frame_sizes', `frame ${other} is ${sheet.frames[other].source.join(' × ')} px and frame 0 ${size} px, where a flipbook's frames share one size`, { frame: other });
    return { frames: sheet.frames.map((f) => placed(f, dropOffsets ? [0, 0] : f.offset)), tags: sheet.tags, layers: [null], rate: sheet.rate, pivot: sheet.pivot, beats: sheet.beats };
  }
  const ase = readAse(file, mode);
  return { frames: ase.layers.flatMap((l) => l.frames), tags: ase.tags, layers: ase.layers.map((l) => l.name) };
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

export function clipsOf(tags, frames, layers) {
  const count = frames.length / layers.length;
  const order = (t) => {
    const up = Array.from({ length: t.to - t.from + 1 }, (_, k) => t.from + k);
    if (t.direction === 'reverse') return up.reverse();
    if (t.direction === 'pingpong') return [...up, ...up.slice(1, -1).reverse()];
    if (t.direction === 'pingpong_reverse') return [...up.reverse(), ...up.slice(1, -1)];
    return up;
  };
  const clips = {};
  const ground = {};
  for (const [k, layer] of layers.entries()) {
    for (const t of tags) {
      if (t.to >= count) throw refusal('sprite_unreadable', `the tag ${JSON.stringify(t.name)} names frame ${t.to}, and the file has ${count} frames`);
      const name = layer === null ? t.name : `${layer} ${t.name}`;
      if (Object.hasOwn(clips, name)) throw refusal('tags_repeat', `two of the file's tags are named ${JSON.stringify(t.name)}`, { tag: t.name });
      clips[name] = order(t).map((i) => ({ frame: k * count + i, ms: frames[k * count + i].duration }));
      const marks = groundOf(t);
      ground[name] = typeof marks === 'string' ? marks : order(t).flatMap((i, p) => (marks.includes(i - t.from + 1) ? [p + 1] : []));
    }
  }
  return { clips, ground };
}

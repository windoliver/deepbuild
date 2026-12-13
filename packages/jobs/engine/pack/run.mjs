import { readPng, writePng } from './png.mjs';

const PLANT = process.env.DEEP_1914_PLANT;

class Refused extends Error {}

function pack(params, inputs) {
  const maps = {};
  for (const [name, list] of Object.entries(inputs)) {
    const files = [list].flat().filter((b) => b.length);
    if (files.length > 1) throw new Refused(`pack takes each map once, and ${name} came ${files.length} times`);
    if (files.length) {
      try { maps[name] = readPng(files[0], name); } catch (e) { throw new Refused(e.message); }
    }
  }
  const sizes = new Set(Object.values(maps).map((m) => `${m.width}x${m.height}`));
  if (sizes.size > 1) throw new Refused(`pack's maps are one size, and these are ${[...sizes].join(', ')}`);
  const { width, height } = Object.values(maps)[0] ?? { width: 1, height: 1 };
  const write = (spec, channels) => {
    if (spec === null) return Buffer.alloc(0);
    const out = new Uint8Array(width * height * 4).fill(255);
    channels.forEach((ch, c) => {
      const from = spec[ch];
      if (typeof from === 'number') {
        const v = Math.round(Math.min(1, Math.max(0, from)) * 255);
        for (let i = 0; i < width * height; i += 1) out[i * 4 + c] = v;
        return;
      }
      const map = maps[from];
      if (!map) throw new Refused(`the ${ch} channel names the map ${from}, which wasn't given`);
      for (let i = 0; i < width * height; i += 1) out[i * 4 + c] = map.pixels[i * 4];
    });
    return writePng(width, height, out);
  };
  const orm = params.orm && PLANT === 'orm-swapped' ? { ...params.orm, g: params.orm.b, b: params.orm.g } : params.orm;
  for (const m of params.separate) if (!maps[m]) throw new Refused(`separate names the map ${m}, which wasn't given`);
  const receipt = { size: [width, height], orm: params.orm, mask_map: params.mask_map, separate: params.separate };
  return { orm: write(orm, ['r', 'g', 'b']), mask_map: write(params.mask_map, ['r', 'g', 'b', 'a']), receipt: Buffer.from(`${JSON.stringify(receipt)}\n`) };
}

const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
const { params, inputs = {} } = JSON.parse(Buffer.concat(chunks).toString('utf8'));
let answer;
try {
  const bytes = Object.fromEntries(Object.entries(inputs).map(([n, v]) => [n, [v].flat().map((x) => Buffer.from(String(x), 'base64'))]));
  const wrote = pack(params, bytes);
  answer = { outputs: Object.fromEntries(Object.entries(wrote).map(([n, b]) => [n, b.toString('base64')])) };
} catch (e) {
  if (!(e instanceof Refused)) throw e;
  answer = { refused: `pack: ${e.message}` };
}
process.stdout.write(`${JSON.stringify(answer)}\n`);

import { describe, it } from 'vitest';
import { type JsonObject, Lcg, blocked, film3d, none, num, requireGpu, shown, useBins, useOut, writeJson } from '../464/helpers.ts';
import { AC, LIFT, type Pinned, cube, deepGpu, drawn, filmLook, header, pin, view } from './helpers.ts';

const bins = useBins(['deep-gpu']);
const out = useOut();

interface Reading { bytes: number; textures: number }
function reading(reply: JsonObject, what: string): Reading {
  if (reply['code'] !== undefined) blocked(`deep-gpu answers no gpu_counts call (${what}): ${shown(reply)}`);
  return { bytes: num(reply['uploaded_bytes'], `${what}: uploaded_bytes`), textures: num(reply['textures'], `${what}: textures`) };
}

function nanEntry(): string {
  return cube(33, (r, g, b) => (r === 0.5 && g === 0.5 && b === 0.5 ? [Number.NaN, g, b] : LIFT(r, g, b)), 'nan entry').text;
}
function oneRowShort(): string {
  const text = cube(33, LIFT, 'one row short').text;
  return text.slice(0, text.lastIndexOf('\n', text.length - 2) + 1);
}
function pastCap(): string {
  const rng = new Lcg(128);
  const rows = new Array<string>(128 ** 3);
  for (let i = 0; i < rows.length; i++) rows[i] = `${rng.next().toFixed(4)} ${rng.next().toFixed(4)} ${rng.next().toFixed(4)}`;
  return `${header('past the cap', 128)}${rows.join('\n')}\n`;
}

describe(`${AC[3]} a malformed .cube file is refused at intake before GPU upload`, () => {
  it(`${AC[3]} a NaN entry, a row count one short of 33³ and a 128³ grid are each refused with their code while the GPU receives nothing`, () => {
    requireGpu();
    const dir = out();
    const doc = writeJson(dir, 'film.json', film3d('film-intake-3968', false));
    const cases: [string, Pinned, string][] = [
      ['a 33³ LUT with a NaN entry', pin(dir, 'nan.cube', nanEntry()), 'color.lut_invalid'],
      ['a 33³ LUT one row short', pin(dir, 'short.cube', oneRowShort()), 'color.lut_invalid'],
      ['a 128³ LUT past the 65³ cap', pin(dir, 'past-cap.cube', pastCap()), 'color.lut_size_cap'],
    ];
    const good = pin(dir, 'lift.cube', cube(33, LIFT, 'lift').text);
    const counts: JsonObject = { call: 'gpu_counts' };
    const call = (p: Pinned): JsonObject => view(doc, filmLook('intake-3968', p), [p]);
    const calls = [counts, ...cases.flatMap(([, p]) => [call(p), counts]), call(good), counts];
    const [replies] = deepGpu(bins.bin('deep-gpu'), [{ out: dir, calls }]);
    const readings = replies!.filter((_, i) => i % 2 === 0).map((r, k) => reading(r, `reading ${k + 1}`));
    const problems: string[] = [];
    cases.forEach(([what, , code], k) => {
      const reply = replies![2 * k + 1]!;
      if (reply['code'] !== code) problems.push(`${what} answers ${reply['code'] === undefined ? 'a drawn frame' : shown(reply).slice(0, 300)}, not ${code}`);
      const [from, to] = [readings[k]!, readings[k + 1]!];
      if (to.bytes !== from.bytes || to.textures !== from.textures) problems.push(`${what}: the GPU received ${to.bytes - from.bytes} bytes and ${to.textures - from.textures} textures before the call answered`);
    });
    drawn(dir, replies![7]!, 'the film pinning the valid 33³ LUT');
    const [from, to] = [readings[3]!, readings[4]!];
    if (!(to.bytes > from.bytes && to.textures > from.textures)) problems.push(`gpu_counts reads ${to.bytes - from.bytes} bytes and ${to.textures - from.textures} textures for the drawn film, so it doesn't count what the GPU receives`);
    none(problems, `${AC[3]} intake refusals`);
  });
});

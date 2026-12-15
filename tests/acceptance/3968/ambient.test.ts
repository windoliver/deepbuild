import { describe, it } from 'vitest';
import { type JsonObject, failsNaming, film3d, none, requireGpu, useBins, useOut, writeJson } from '../464/helpers.ts';
import { AC, COOL, LIFT, type Pinned, ambientIgnored, cube, deepGpu, drawn, filmLook, pin, view } from './helpers.ts';

const bins = useBins(['deep-gpu']);
const out = useOut();

describe(`${AC[2]} no ambient color config and no cross-document cache reach a pinned transform`, () => {
  it(`${AC[2]} an ambient OCIO variable naming a conflicting config changes no pixel of a film or of the tone samples`, () => {
    requireGpu();
    none(ambientIgnored(bins.bin('deep-gpu'), out()), `${AC[2]} OCIO set`);
  });

  it(`${AC[2]} documents pinning LUT A, LUT B, no transform and LUT A again in one session each draw as in a session of their own`, () => {
    requireGpu();
    const dir = out();
    const bin = bins.bin('deep-gpu');
    const lift = pin(dir, 'lift.cube', cube(33, LIFT, 'lift').text);
    const cool = pin(dir, 'cool.cube', cube(33, COOL, 'cool').text);
    const documents: Record<string, [string, Pinned | undefined]> = {
      'LUT A': [writeJson(dir, 'film-a.json', film3d('film-lut-a', false)), lift],
      'LUT B': [writeJson(dir, 'film-b.json', film3d('film-lut-b', false)), cool],
      'no transform': [writeJson(dir, 'film-none.json', film3d('film-lut-none', false)), undefined],
    };
    const call = (name: string): JsonObject => { const [doc, p] = documents[name]!; return view(doc, filmLook('switch-3968', p), [lift, cool]); };
    const order = ['LUT A', 'LUT B', 'no transform', 'LUT A'];
    const session = deepGpu(bin, order.map((name) => ({ out: dir, calls: [call(name)] }))).map(([reply], k) => drawn(dir, reply!, `the session's document ${k + 1} (${order[k]})`).hash);
    const alone = Object.fromEntries(Object.keys(documents).map((name) => [name, drawn(dir, deepGpu(bin, [{ out: dir, calls: [call(name)] }])[0]![0]!, `the document pinning ${name} in a session of its own`).hash]));
    const problems: string[] = [];
    if (new Set(Object.values(alone)).size !== 3) problems.push(`LUT A, LUT B and no transform draw ${new Set(Object.values(alone)).size} distinct frames, not 3, so the pins aren't what draws them`);
    order.forEach((name, k) => {
      if (session[k] !== alone[name]) problems.push(`the session's document ${k + 1} (${name}) draws ${session[k]!.slice(0, 12)} where a session of its own draws ${alone[name]!.slice(0, 12)}`);
    });
    none(problems, `${AC[2]} cross-document cache contamination`);
  });
});

describe(`${AC[4]} a transform that reads ambient environment variables fails criterion 2`, () => {
  it(`${AC[4]} the planted transform_reads_ambient_ocio fails criterion 2 on the pixels OCIO changes`, () => {
    requireGpu();
    failsNaming(ambientIgnored(bins.bin('deep-gpu'), out(), 'transform_reads_ambient_ocio'), ['with OCIO set to a conflicting config'], 'transform_reads_ambient_ocio');
  });
});

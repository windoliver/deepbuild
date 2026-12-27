import { describe, expect, it } from 'vitest';
import {
  AC, TIMEOUT, box, envSky, finalCall, finalOf, fmt, frameAt, framesOf, idsOf, inside, isObject, linearOf, luminance, material, matte, perspective,
  runFinals, sceneDoc, shown, sub, uniformHdr, useDir, useGpu, writeJson, type Ids, type JsonObject, type JsonValue, type Planted, type Rgb32, type Size,
} from '../178/helpers.ts';

const gpu = useGpu();
const dir = useDir();

const SIZE: Size = [320, 240];
const CELL = 0.2;
const CELLS: [number, number] = [16, 12];
const PANES: Record<string, string> = { slab: 'clear_glass', mirror_pane: 'mirror' };
const STEPS: [number, number][] = [[1, 0], [0, 1]];

function checkerDoc(env: string): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: perspective([0, 1.6, 2.2], [0, 0.1, -0.1], 60), sky: envSky(env),
    checker_light: matte([0.5, 0.5, 0.5]), checker_dark: matte([0.3, 0.3, 0.3]),
    clear_glass: material({ base_color: [1, 1, 1, 1], metallic: 0, roughness: 0, transmission: 1, ior: 1.5 }),
    mirror: material({ base_color: [1, 1, 1, 1], metallic: 1, roughness: 0 }),
    floor: box([CELL * CELLS[0], 0.02, CELL * CELLS[1]], [0, -0.01, 0], 'checker_light'),
  };
  for (let i = 0; i < CELLS[0]; i++) for (let j = 0; j < CELLS[1]; j++) {
    if ((i + j) % 2 === 1) items[`tile_${i}_${j}`] = box([CELL, 0.002, CELL], [(i + 0.5 - CELLS[0] / 2) * CELL, 0.001, (j + 0.5 - CELLS[1] / 2) * CELL], 'checker_dark');
  }
  items['slab'] = box([0.85, 0.04, 0.6], [-0.525, 0.12, 0.3], 'clear_glass');
  items['mirror_pane'] = box([0.8, 0.5, 0.02], [0.5, 0.25, -0.5], 'mirror');
  return sceneDoc('checker-glass-mirror', SIZE, items);
}

interface Checker { light: Rgb32; ids: Ids; samples: number; denoise: JsonValue }
function renderChecker(samples: number, denoise: 'none' | 'oidn', planted?: Planted): Checker {
  const what = `the checker under glass and in a mirror at ${samples} samples, denoise ${denoise}${planted ? `, planted ${planted}` : ''}`;
  const out = sub(dir(), `${samples}-${denoise}${planted ? `-${planted}` : ''}`);
  const env = uniformHdr(out);
  const call = finalCall(writeJson(out, 'checker', checkerDoc(env.sha)), {
    path: { samples, denoise }, size: SIZE, targets: ['linear', 'ids'], store: sub(out, 'store'), assets: { [env.sha]: env.path },
  });
  const [reply] = runFinals(gpu(), out, [call], planted);
  const frame = frameAt(framesOf(reply!, what), 0, what);
  const receipt = finalOf(reply!, what);
  return { light: linearOf(out, frame, SIZE, what), ids: idsOf(out, frame, what), samples: receipt.samples, denoise: receipt.denoise };
}

let reference: Checker | undefined;
const undenoisedReference = (): Checker => (reference ??= renderChecker(4096, 'none'));

interface EdgeContrast { pane: string; material: string; edges: number; reference: number; denoised: number; ratio: number }
function paneMask(ids: Ids, pane: string): Uint8Array {
  const mask = new Uint8Array(SIZE[0] * SIZE[1]);
  for (let y = 0; y < SIZE[1]; y++) for (let x = 0; x < SIZE[0]; x++) mask[y * SIZE[0] + x] = inside(ids, x, y, pane, 2) ? 1 : 0;
  return mask;
}
function edgeContrasts(denoised: Checker, ref: Checker): EdgeContrast[] {
  return Object.entries(PANES).map(([pane, mat]) => {
    const mask = paneMask(ref.ids, pane);
    const inPane = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < SIZE[0] && y < SIZE[1] && mask[y * SIZE[0] + x] === 1;
    const levels: number[] = [];
    for (let y = 0; y < SIZE[1]; y++) for (let x = 0; x < SIZE[0]; x++) if (inPane(x, y)) levels.push(luminance(ref.light, x, y));
    expect(levels.length, `the object-ID pass shows ${pane} over at least 1,000 pixels more than 2 px inside its silhouette`).toBeGreaterThanOrEqual(1000);
    levels.sort((a, b) => a - b);
    const edgeStep = (levels[Math.floor(levels.length * 0.9)]! - levels[Math.floor(levels.length * 0.1)]!) / 3;
    let ofReference = 0; let ofDenoised = 0; let edges = 0;
    for (let y = 0; y < SIZE[1]; y++) for (let x = 0; x < SIZE[0]; x++) for (const [dx, dy] of STEPS) {
      const [bx, by] = [x + dx, y + dy];
      if (!inPane(x - dx, y - dy) || !inPane(x, y) || !inPane(bx, by) || !inPane(bx + dx, by + dy)) continue;
      if (!(Math.abs(luminance(ref.light, bx, by) - luminance(ref.light, x, y)) >= edgeStep)) continue;
      ofReference += Math.abs(luminance(ref.light, bx + dx, by + dy) - luminance(ref.light, x - dx, y - dy));
      ofDenoised += Math.abs(luminance(denoised.light, bx + dx, by + dy) - luminance(denoised.light, x - dx, y - dy));
      edges += 1;
    }
    expect(edges, `the 4,096-sample reference shows at least 100 of the checker's edges through or in ${pane}`).toBeGreaterThanOrEqual(100);
    return { pane, material: mat, edges, reference: ofReference / edges, denoised: ofDenoised / edges, ratio: ofDenoised / ofReference };
  });
}
const said = (c: EdgeContrast): string =>
  `${c.pane} (material ${c.material}): the checker's edge contrast ${fmt(c.denoised)} against the 4,096-sample reference's ${fmt(c.reference)}, ${fmt(c.ratio)}× over ${c.edges} edges`;

describe(`${AC[15]} the denoiser's albedo through glass and in a mirror`, () => {
  it(`${AC[15]} a clear glass slab and a mirror over a checker floor at 16 samples with denoise oidn keep the checker's edge contrast through and in them within 10% of a 4,096-sample undenoised reference`, () => {
    const ref = undenoisedReference();
    expect([ref.samples, ref.denoise], 'the reference is traced at 4,096 samples and not denoised').toEqual([4096, 'none']);
    const denoised = renderChecker(16, 'oidn');
    expect(denoised.samples, 'the denoised final is traced at 16 samples').toBe(16);
    expect(isObject(denoised.denoise) && String(denoised.denoise['tool']).startsWith('oidn@'), `the denoised final's receipt names oidn: ${shown(denoised.denoise)}`).toBe(true);
    const off = edgeContrasts(denoised, ref).filter((c) => !(Math.abs(c.ratio - 1) <= 0.1)).map(said);
    expect(off, `edge contrast off the reference's by more than 10%:\n  ${off.join('\n  ')}`).toEqual([]);
  }, TIMEOUT);

  it(`${AC[15]} planted denoise_albedo_one_at_delta_hit lets the denoiser blur the checker through the glass or in the mirror and fails, naming the material`, () => {
    const contrasts = edgeContrasts(renderChecker(16, 'oidn', 'denoise_albedo_one_at_delta_hit'), undenoisedReference());
    const blurred = contrasts.filter((c) => c.ratio < 0.9).map(said);
    expect(blurred.length, `an albedo of 1 at the first delta hit drops the checker's edge contrast below 90% of the reference's through the glass or in the mirror, but:\n  ${contrasts.map(said).join('\n  ')}`).toBeGreaterThan(0);
    console.log(`the planted final fails, naming the material:\n  ${blurred.join('\n  ')}`);
  }, TIMEOUT);
});

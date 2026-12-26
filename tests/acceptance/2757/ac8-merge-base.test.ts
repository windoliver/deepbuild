import { describe, it } from 'vitest';
import { ANY_MATCH, BLOOM, MAPPING, drawing, finalFields, focusPair, grid, keptItem, lampOffAxis, look, type Through } from './fixtures.ts';
import { AC, arr, frameOf, none, obj, requireMetal, runGpu, runWithRays, shown, useBin, useDir, useMergeBaseGpu, type JsonObject } from './helpers.ts';

const gpu = useBin('deep-gpu');
const mergeBase = useMergeBaseGpu();
const dir = useDir();
interface Fixture { what: string; scene: (through: Through) => JsonObject; fields: JsonObject }
const RASTER: Fixture[] = [
  { what: 'the point grid', scene: grid, fields: {} }, { what: 'the focused pair', scene: focusPair, fields: {} }, { what: 'the blooming lamp', scene: lampOffAxis, fields: { look: look(BLOOM) } },
];
const TRACED: Fixture[] = [{ what: 'the final of the kept ball', scene: keptItem, fields: finalFields(64, ANY_MATCH) }];
const TARGETS = ['final', 'linear', 'ids'] as const;
const passesOf = (reply: JsonObject, what: string): string[] => arr(reply['passes'], `${what}: passes`).map((p, i) => String(obj(p, `${what}: passes[${i}]`)['name']));
const resamples = (names: readonly string[]): string[] => names.filter((name) => /resample/.test(name));

describe(`${AC[8]} a camera with mapping left out`, () => {
  it(`${AC[8]} every camera fixture draws the merge base's frame byte for byte in the merge base's passes with no resample among them, and the mapped lens draws another frame through one resample pass`, () => {
    requireMetal();
    const out = dir(); const base = mergeBase();
    const parted = (fixtures: Fixture[], run: typeof runGpu): string[] => {
      const draw = (bin: string, through: Through): JsonObject[] => run(bin, out, fixtures.map((f) => drawing(out, f.scene(through), f.fields)));
      const [before, now, mapped] = [draw(base.bin, {}), draw(gpu(), {}), draw(gpu(), { mapping: MAPPING })];
      return fixtures.flatMap(({ what }, i) => {
        const [was, is, other] = [frameOf(before[i]!, `${what} at the merge base`), frameOf(now[i]!, what), frameOf(mapped[i]!, `${what} through the mapped lens`)];
        const [ran, runs] = [passesOf(before[i]!, `${what} at the merge base`), passesOf(now[i]!, what)];
        return [
          ...TARGETS.filter((t) => typeof was[t] !== 'string' || was[t] !== is[t]).map((t) => `${what}: its ${t} target is ${shown(is[t])}, and ${shown(was[t])} at the merge base ${base.sha.slice(0, 12)}`),
          ...(String(ran) === String(runs) && resamples(runs).length === 0 ? [] : [`${what} runs ${runs.join(', ')}, and ${ran.join(', ')} at the merge base`]),
          ...(other['linear'] === is['linear'] ? [`${what} draws the flat frame through the mapped lens too`] : []),
          ...(run === runGpu && resamples(passesOf(mapped[i]!, what)).length !== 1 ? [`${what} through the mapped lens runs ${passesOf(mapped[i]!, what).join(', ')}, not one resample pass`] : []),
        ];
      });
    };
    none([...parted(RASTER, runGpu), ...parted(TRACED, runWithRays)], 'the camera fixtures against the merge base');
  });
});

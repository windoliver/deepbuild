import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, errorsOf, frameOf, listOf, requireGpu, runGpu, runShow, said, shown, useBin, useDir, view3dCall, writeJson, type JsonObject } from './helpers.ts';
import { SCATTER_DDX_STEP, TOON_ID, TOON_ITEMS, TOON_SIZE, cel, toonFigure, toonManifest, writePack, type ToonOptions } from './packs.ts';

const show = useBin('deep-show');
const gpu = useBin('deep-gpu');
const dir = useDir();

function packCheck(o: ToonOptions = {}): JsonObject {
  const root = dir();
  const pack = writePack(root, 'toon-1.0.0', toonManifest(o));
  return runShow(show(), { evidence: dir(), packs: [], calls: [{ call: 'install_pack', id: TOON_ID, dir: pack }] })[0]!;
}

describe(`${AC[5]} pack graphs of every kind`, () => {
  it(`${AC[5]} toon@1 with the material graph toon.cel@1, the pass toon.outline@1 and the compute graph toon.scatter@1 passes its pack check, and a figure that names all three draws`, () => {
    const installed = packCheck();
    expect([installed['outcome'], installed['version'], installed['issues']], `toon@1's pack check admits it with no issue: ${shown(installed)}`).toEqual(['installed', '1.0.0', []]);
    requireGpu();
    const out = dir();
    const pack = writePack(out, 'toon-1.0.0', toonManifest());
    const reply = runGpu(gpu(), out, [view3dCall(writeJson(out, 'toon.json', toonFigure('toon-figure-205')), TOON_SIZE, { packs: [{ id: TOON_ID, dir: pack }] })])[0];
    const frame = frameOf(reply, 'the toon figure');
    const rows = listOf(frame['operators']);
    expect(TOON_ITEMS.filter((item) => !rows.some((r) => r['item'] === item && r['drew'] === 'operator')), `the figure draws each of its three pack graphs: ${shown(rows)}`).toEqual([]);
  }, TIMEOUT);

  it(`${AC[5]} a toon@1 version whose compute graph calls ddx is refused at its pack check with operator_kind_rule, naming the graph and the step`, () => {
    const refused = packCheck({ scatterDdx: true });
    expect(refused['outcome'], `toon@1 with ddx in toon.scatter@1 is refused: ${shown(refused)}`).toBe('refused');
    expect(errorsOf(refused, 'operator_kind_rule').filter((i) => said(i, 'toon.scatter@1', SCATTER_DDX_STEP)), `an operator_kind_rule error names toon.scatter@1 and its step ${SCATTER_DDX_STEP}: ${shown(refused['issues'])}`).not.toEqual([]);
  }, TIMEOUT);

  it(`${AC[5]} a pack graph named fx.levels@1 or blur@1 is refused, naming the clash`, () => {
    for (const name of ['fx.levels@1', 'blur@1']) {
      const refused = packCheck({ extra: { [name]: { ...cel('pack', name) } } });
      expect(refused['outcome'], `toon@1 with a graph named ${name} is refused: ${shown(refused)}`).toBe('refused');
      expect(errorsOf(refused).filter((i) => said(i, name)), `an error names ${name}: ${shown(refused['issues'])}`).not.toEqual([]);
    }
  }, TIMEOUT);
});

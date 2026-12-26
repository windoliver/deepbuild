import { afterAll, describe, it } from 'vitest';
import { RATIO_UNDECLARED, judge, mentions, refusedWith, type Fig, type Row } from '../1183/helpers.ts';
import { RELIEF, reliefScene } from './fixtures.ts';
import { AC, TIMEOUT, binary, none, removeTemps, show, temp, withPlant } from './helpers.ts';

afterAll(removeTemps);

const docId = (n: number): string => `01JB1371R${String(n).padStart(17, '0')}`;
const fig = (n: number, disclosed: boolean): Fig => ({
  name: `the plate drawn ${RELIEF} times taller, ${disclosed ? 'disclosed' : 'with no disclosure'}`, doc: docId(n), document: reliefScene(docId(n), disclosed, 'you:you'), stored: [],
});
const notRefused = (row: Row | undefined, what: string): string[] => {
  const raised = row?.issues.filter((i) => i.code === RATIO_UNDECLARED && i.severity === 'error' && mentions(i.raw, 'ground')) ?? [];
  return row && !raised.length ? [] : [`${what} is refused: ${show(row ? row.issues.map((i) => i.raw) : 'no honest-numbers row')}`];
};

describe(`${AC[7]} a terrain plate drawn with exaggerate ${RELIEF}`, () => {
  it(`${AC[7]} with no disclosure the plate is refused, naming the plate, the ratio ${RELIEF} and the expected 1; with its disclosure it is not`, () => {
    const figs = [fig(1, false), fig(2, true)];
    const bin = binary('deep-show');
    const { judged } = withPlant(undefined, () => judge(bin, temp('evidence'), figs));
    none([
      ...refusedWith(judged[figs[0]!.name]?.row, 'ground', RELIEF, 1, figs[0]!.name),
      ...notRefused(judged[figs[1]!.name]?.row, figs[1]!.name),
    ], 'the exaggerated plate\'s disclosure');
  }, TIMEOUT);
});

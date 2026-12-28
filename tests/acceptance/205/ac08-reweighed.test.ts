import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, asItem, errorsOf, listOf, objOr, requireGpu, runGpu, said, shown, useBin, useDir, view3dCall, writeJson, type JsonObject, type Planted } from './helpers.ts';
import { CEL_DECLARED_NS, TABLE_1, TABLE_2, TOON_ID, TOON_SIZE, cel, toonFigure, toonManifest, writePack } from './packs.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const CEL = 'toon.cel@1';
const near = (v: unknown, want: number): boolean => typeof v === 'number' && Math.abs(v - want) <= want * 0.01;

function drewCel(reply: JsonObject | undefined): boolean {
  const frame = listOf(reply?.['frames']).find((f) => f['frame'] === 0);
  return reply?.['code'] === undefined && listOf(frame?.['operators']).some((r) => r['item'] === 'cel' && r['drew'] === 'operator');
}

function reweighFailures(v1: JsonObject | undefined, v2: JsonObject | undefined, own: JsonObject | undefined): string[] {
  const failures: string[] = [];
  const row = listOf(v1?.['packs']).find((p) => p['id'] === TOON_ID);
  const recorded = objOr(objOr(row?.['graphs'])[CEL]);
  if (!drewCel(v1)) failures.push(`${CEL}: not drawn under op table version 1: ${shown(v1, 600)}`);
  if (row?.['op_table'] !== 1 || !near(recorded['estimate_ns'], 9.6)) failures.push(`${CEL}: toon@1's pack check records no estimate of 9.6 ns under op table version 1: ${shown(row ?? v1, 600)}`);
  if (!drewCel(v2)) failures.push(`${CEL}: the published graph doesn't check and draw under op table version 2: ${shown(v2?.['issues'] ?? v2, 600)}`);
  const notice = listOf(v2?.['notices']).find((n) => n['code'] === 'cost_understated' && n['severity'] === 'notice' && said(n, CEL));
  if (!notice) failures.push(`${CEL}: no cost_understated notice names it under op table version 2: ${shown(v2?.['notices'] ?? null, 600)}`);
  else {
    if (JSON.stringify(notice['versions']) !== JSON.stringify([1, 2])) failures.push(`${CEL}: its notice doesn't name both versions, 1 and 2: ${shown(notice)}`);
    if (!near(notice['estimate_ns'], 13.2)) failures.push(`${CEL}: its notice doesn't give the estimate of 13.2 ns under version 2: ${shown(notice)}`);
  }
  if (own?.['code'] !== 'refused' || !errorsOf(own, 'cost_understated').length) failures.push(`a document's own graph with ${CEL}'s steps and declaration is not refused with cost_understated under version 2: ${shown(own, 600)}`);
  return failures;
}

function run(planted?: Planted): string[] {
  const out = dir();
  const packs = [{ id: TOON_ID, dir: writePack(out, 'toon-1.0.0', toonManifest()) }];
  const figure = writeJson(out, 'toon.json', toonFigure('toon-reweighed-205'));
  const own = writeJson(out, 'own.json', toonFigure('own-cel-205', asItem(cel('composed', 'own-cel'))));
  const [v1, v2, mine] = runGpu(gpu(), out, [
    view3dCall(figure, TOON_SIZE, { packs, op_table: TABLE_1 }),
    view3dCall(figure, TOON_SIZE, { packs, op_table: TABLE_2 }),
    view3dCall(own, TOON_SIZE, { packs, op_table: TABLE_2 }),
  ], planted);
  return reweighFailures(v1, v2, mine);
}

describe(`${AC[8]} a re-measured weight never refuses a published pack version`, () => {
  it(`${AC[8]} toon.cel@1, declared at ${CEL_DECLARED_NS} ns and estimated at 9.6 under test op table 1, checks and draws under version 2 (noise octave 16 → 24, 13.2 ns) with the notice cost_understated naming it and both versions, while a document's own graph with the same steps is refused`, () => {
    requireGpu();
    const failures = run();
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  it(`${AC[8]} the planted check reestimates_published, which re-estimates the published version under version 2, refuses toon.cel@1 and fails, naming the graph`, () => {
    requireGpu();
    const failures = run('reestimates_published');
    expect(failures.length, 'the planted check reestimates_published fails the check, but the check found nothing wrong').toBeGreaterThan(0);
    expect(failures.some((f) => f.startsWith(`${CEL}:`)), `a failure names ${CEL}:\n${failures.join('\n')}`).toBe(true);
  }, TIMEOUT);
});

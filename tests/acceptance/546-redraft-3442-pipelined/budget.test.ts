import { describe, expect, it } from 'vitest';
import { FUEL_CAP, ITEM, LAST_STEP, TAG, TEST_MS, arr, int, isObject, logic, logicBin, none, obj, prebuild, show, showBin, stepCeilings, unitsPiece } from './helpers.ts';

prebuild(() => { logicBin(); showBin(); });

const LIVE_CLASSES = ['data_view', 'figure', 'work_product', 'showpiece'] as const;
const HOSTS = ['app', 'web'] as const;

describe(`${TAG} logic.budget holds the pipelined item to twice the 30 Hz ceiling`, () => {
  it(`${TAG} logic.budget holds the pipelined 600-unit item to twice the 30 Hz ceiling deep_kinds returns, never above the cap of 10,000,000, within one fuel unit`, () => {
    const table = stepCeilings();
    const at30 = obj(table['30'], `deep_kinds' 30 Hz step ceilings: ${show(table)}`);
    const failures: string[] = [];
    for (const cls of LIVE_CLASSES) {
      const row = obj(at30[cls], `deep_kinds' 30 Hz step ceilings for ${cls}`);
      const [reply] = logic([{ call: 'budget', piece: unitsPiece(cls), track: [], steps: LAST_STEP + 1, on: [...HOSTS] }]);
      expect(reply!['ok'], `logic.budget runs on the ${cls} piece: ${show(reply)}`).toBe(true);
      const report = obj(reply!['report'], `${cls}: logic.budget's report`);
      const item = obj(obj(report['items'], `${cls}: report.items`)[ITEM], `${cls}: report.items.${ITEM}`);
      if (item['pipelined'] !== true) failures.push(`${cls}: logic.budget reports the item as pipelined ${show(item['pipelined'])}, not true`);
      const held = obj(item['ceiling'], `${cls}: report.items.${ITEM}.ceiling`);
      for (const host of HOSTS) {
        const ceiling30 = int(row[host], `deep_kinds' 30 Hz ${cls} ${host} ceiling`);
        const expected = Math.min(2 * ceiling30, FUEL_CAP);
        const got = int(held[host], `${cls}: the ${host} ceiling logic.budget holds the item to`);
        if (Math.abs(got - expected) > 1) failures.push(`${cls} on ${host}: logic.budget holds the item to ${got}, not min(2 × ${ceiling30}, ${FUEL_CAP}) = ${expected} within one fuel unit`);
        if (got > FUEL_CAP) failures.push(`${cls} on ${host}: logic.budget holds the item to ${got}, above the fuel budget's cap of ${FUEL_CAP}`);
      }
      const ceilingFails = arr(reply!['failures'] ?? [], `${cls}: logic.budget's failures`).filter((f) => isObject(f) && f['rule'] === 'ceiling');
      if (ceilingFails.length) failures.push(`${cls}: logic.budget fails a step of the item, whose fuel is under every ceiling, on its ceiling: ${show(ceilingFails, 600)}`);
    }
    none(failures, 'what logic.budget holds the pipelined item to, class by class and host by host');
  // deadline: builds deep-show and deep-logic, then four budget runs; this only turns a hang into a failure
  }, TEST_MS);
});

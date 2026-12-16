import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { budgetsText } from '../../../scripts/budget-tasks.mjs';
import { AC, REPO, shown } from './helpers.ts';

const ID = AC[6];
const CRITERION = '#2377.380340e5';
const IMPORT_TASK = 'sprite-import-tags-slices';
const NO_IMPORT_TASK = 'canvas-no-import-show';

interface Task { id: string; command?: string[]; criteria?: string[]; targets?: Record<string, number> }

describe(`${ID} budgets`, () => {
  it(`${ID} budget tasks ${IMPORT_TASK} (the fixture imports in under 1 s) and ${NO_IMPORT_TASK} (a document with no import gains no work against the merge base) name the criterion; the verdict is the reference Mac's in the local preflight, never a reading here`, () => {
    const tasks = (JSON.parse(budgetsText(join(REPO, 'benchmarks/budgets.json'))) as { tasks?: Task[] }).tasks ?? [];
    const named = tasks.filter((t) => (t.criteria ?? []).includes(CRITERION));
    expect([IMPORT_TASK, NO_IMPORT_TASK].map((id) => named.filter((t) => t.id === id).length), `one budget task naming ${CRITERION} for each of ${IMPORT_TASK} and ${NO_IMPORT_TASK}: ${shown(named, 1500)}`).toEqual([1, 1]);
    const target = named.find((t) => t.id === IMPORT_TASK)?.targets?.['import_ms'];
    expect(target, `${IMPORT_TASK} holds the import to 1 s: targets.import_ms is 1000 or less`).toBeLessThanOrEqual(1000);
    expect.fail(`INCONCLUSIVE: the budgets are measured only on the reference Mac in the local preflight against the merge base; this suite times nothing here; this is not a pass`);
  }, 60_000);
});

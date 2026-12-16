import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { budgetsText } from '../../../scripts/budget-tasks.mjs';
import { REPO, shown } from './helpers.ts';

const CRITERION = '#2378.b22f914a';
const IMPORT_TASK = 'sprite-import-layers';
const NO_IMPORT_TASK = 'canvas-no-import-show';

interface Task { id: string; criteria?: string[]; targets?: Record<string, number> }

describe('AC7 #2378.b22f914a budgets', () => {
  it('AC7 #2378.b22f914a budget tasks sprite-import-layers (the layered fixture imports in under 1 s) and canvas-no-import-show (a document with no import gains no work against the merge base) name the criterion; the verdict is the reference Mac\'s in the local preflight, never a reading here', () => {
    const tasks = (JSON.parse(budgetsText(join(REPO, 'benchmarks/budgets.json'))) as { tasks?: Task[] }).tasks ?? [];
    const named = tasks.filter((t) => (t.criteria ?? []).includes(CRITERION));
    const missing = [IMPORT_TASK, NO_IMPORT_TASK].filter((id) => !named.some((t) => t.id === id));
    if (missing.length) expect.fail(`INCONCLUSIVE: no budget task ${missing.join(' or ')} names ${CRITERION} yet (README: AC7, the budget tasks); the tasks naming it are ${shown(named.map((t) => t.id))}; this is not a pass`);
    expect([IMPORT_TASK, NO_IMPORT_TASK].map((id) => named.filter((t) => t.id === id).length), `one budget task each naming ${CRITERION}: ${shown(named, 1500)}`).toEqual([1, 1]);
    expect(named.find((t) => t.id === IMPORT_TASK)?.targets?.['import_ms'], `${IMPORT_TASK} holds the import to 1 s: targets.import_ms is 1000 or less`).toBeLessThanOrEqual(1000);
    expect.fail('INCONCLUSIVE: the budgets are measured only on the reference Mac in the local preflight against the merge base; this suite times nothing here; this is not a pass');
  }, 60_000);
});

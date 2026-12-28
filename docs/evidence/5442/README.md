# #5442 base: #28 AC22's two-model exclusion

`base-two-model-exclusion.txt` is unit i5442b (GO 2026-12-12T06:54:10Z) on the Spark: `tests/acceptance/28/budgets.test.ts`
unchanged at base `df13607427bd0c7853312611b805030e8b61bc36`, run once per reference configuration the design names, each
with readings that qualify (mains power, `lowpowermode 0`, no thermal warning). `sysctl` and `pmset` are mocked by a
scratch vitest setup file, so this is a base reading, not a criterion result.

| Machine | Outcome at the base |
| --- | --- |
| Mac15,7, Apple M3 Pro, 36 GiB | measured, PASS (1.25–1.43 ms) |
| Mac15,12, Apple M3, 16 GiB | measured, PASS (1.22–1.57 ms) |
| Mac17,10, Apple M5 Max, 64 GiB | skipped before measuring: "INCONCLUSIVE (reading only): not a reference Mac" |
| Mac18,1, Apple M6, 32 GiB | skipped before measuring: "INCONCLUSIVE (reading only): not a reference Mac" |

The scratch files, removed after the run:

`tests/acceptance/28-exclusion-demo/demo.config.ts`

```ts
import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { root: 'tests/acceptance/28', include: ['budgets.test.ts'], setupFiles: ['../28-exclusion-demo/machine-setup.ts'] } });
```

`tests/acceptance/28-exclusion-demo/machine-setup.ts`

```ts
import { vi } from 'vitest';
const MACHINES: Record<string, [string, string, number]> = {
  'Mac15,7': ['Mac15,7', 'Apple M3 Pro', 36],
  'Mac15,12': ['Mac15,12', 'Apple M3', 16],
  'Mac17,10': ['Mac17,10', 'Apple M5 Max', 64],
  'Mac18,1': ['Mac18,1', 'Apple M6', 32],
};
const [model, chip, gib] = MACHINES[process.env.DEMO_MACHINE ?? ''];
Object.defineProperty(process, 'platform', { value: 'darwin' });
vi.mock('node:child_process', () => ({
  execFileSync: (cmd: string, args: string[]) => {
    const key = `${cmd} ${args.join(' ')}`;
    const answers: Record<string, string> = {
      'sysctl -n hw.model': model,
      'sysctl -n machdep.cpu.brand_string': chip,
      'sysctl -n hw.memsize': String(gib * 2 ** 30),
      'pmset -g batt': "Now drawing from 'AC Power'\n -InternalBattery-0 (id=1)\t100%; charged; 0:00 remaining present: true",
      'pmset -g': 'System-wide power settings:\nCurrently in use:\n lowpowermode         0\n sleep                1',
      'pmset -g therm': 'Note: No thermal warning level has been recorded\nNote: No performance warning level has been recorded',
    };
    if (!(key in answers)) throw new Error(`unexpected ${key}`);
    console.log(`machine reading ${key} -> ${answers[key].split('\n')[0]}`);
    return answers[key];
  },
}));
```

Each run: `DEMO_MACHINE=<model> node scripts/throttle.mjs test --wait 60 -- npx vitest run --config tests/acceptance/28-exclusion-demo/demo.config.ts --reporter=verbose`.

## The real Mac18,1 reading (mac5442a)

`mac18-1-ac22.txt` is coord-test-runs' Mac item mac5442a: the MacBook Pro runner, Mac18,1, Apple M6, 32 GB, macOS build 26B7131,
on AC Power, `lowpowermode 0`, no thermal warning, 1-minute load 3.1–3.8 on 12 cores. A fresh clone detached at
40eb8ceeb4, with `npm ci` and the workspaces built.

| Run | Outcome |
| --- | --- |
| `tests/acceptance/28-redraft-5442` | 20/20 pass. `verdict-budget.test.ts` judged PASS: p50 0.192–0.196 ms a run against 10 ms; the merge base df13607427bd read 0.191–0.198 ms |
| `tests/acceptance/28/budgets.test.ts`, the control | skipped: "INCONCLUSIVE (reading only): not a reference Mac: Mac18,1 / Apple M6 / 32 GiB" |
| `verdict-budget.test.ts` with twin `slow-verdict` laid | fails: p50 15.21–15.33 ms, judged "FAIL (all five runs are over 10 by more than the 5.0% margin)" |

import { afterAll, describe, expect, it } from 'vitest';
import { TELEMETRY, cargoBuild, checkout, cleanup, deep, hubUp, makeHome, shown, type Ran } from '../668/helpers.ts';
import { AC6, CANVAS_TARGET, GPU, canvasTarget, designLines, exitRuleProblems, itemShown, itemsOf, notCheckedProblems, serviceItem, useLauncher } from './helpers.ts';

afterAll(cleanup, 120_000);

interface World { afterSetup: Ran; oneMissing: Ran }
let made: Promise<World> | undefined;
const world = (): Promise<World> => (made ??= make());

async function make(): Promise<World> {
  await cargoBuild();
  const h = makeHome({ fast: true });
  useLauncher(h);
  const repo = checkout(h);
  const setup = await deep(h, ['setup'], { cwd: repo.dir });
  if (setup.code !== 0) throw Error(`${AC6} BLOCKED: deep setup must exit 0 before the doctor can be read right after it: ${shown(setup)}`);
  await hubUp(h);
  const doctor = (target: string) => deep(h, ['doctor', '--json'], { cwd: repo.dir, env: { ...TELEMETRY, [CANVAS_TARGET]: target }, timeoutMs: 600_000 });
  return { afterSetup: await doctor(canvasTarget(h.tmp, [])), oneMissing: await doctor(canvasTarget(h.tmp, [GPU])) };
}

describe(`AC6 ${AC6} Right after a good \`deep setup\` from a checkout with no canvas binary built, the canvas items read not checked and \`hub.service\` warns, and with no other item failed \`deep doctor\` exits 3. On every run its exit is 1 with a failed item, else 3 with one not checked, else 0, and the design says so, with the words that a warning changes neither`, () => {
  it(`AC6 ${AC6} right after deep setup from a checkout with no canvas binary built, deep doctor --json reads the three canvas items not checked and hub.service at level warn, and with no other item failed it exits 3`, async () => {
    const { afterSetup } = await world();
    const problems = notCheckedProblems(AC6, afterSetup);
    const { item, problems: listing } = serviceItem(AC6, afterSetup);
    problems.push(...listing);
    if (item && item.level !== 'warn') problems.push(`${AC6} right after deep setup from a checkout, hub.service must warn: ${itemShown(item)}`);
    const others = itemsOf(afterSetup).filter((i) => i.level === 'fail' && i.item !== 'hub.service' && !i.item.startsWith('canvas.'));
    if (others.length) throw Error(`${AC6} INCONCLUSIVE: the exit 3 is read with no other item failed, and ${others.map(itemShown).join(' | ')} failed here; also found: ${JSON.stringify(problems)}`);
    if (!problems.length && afterSetup.code !== 3) problems.push(`${AC6} with the canvas items not checked, hub.service a warning and no item failed, deep doctor must exit 3: ${shown(afterSetup)}`);
    expect(problems, `${AC6} the doctor right after deep setup: ${shown(afterSetup)}`).toEqual([]);
  }, 1_800_000);

  it(`AC6 ${AC6} on each run, deep doctor exits 1 with a failed item, else 3 with one not checked, else 0, and a warning changes neither: right after setup, and with deep-canvas-render missing beside a built deep-gpu`, async () => {
    const { afterSetup, oneMissing } = await world();
    const failedThere = itemsOf(oneMissing).filter((i) => i.level === 'fail');
    const uncheckedThere = itemsOf(oneMissing).filter((i) => i.code === 'not_checked');
    if (!failedThere.length || !uncheckedThere.length) throw Error(`${AC6} INCONCLUSIVE: the run with deep-canvas-render missing beside a built deep-gpu must hold a failed item beside one not checked for the exit 1 to be read over a 3: ${shown(oneMissing)}`);
    expect([...exitRuleProblems(AC6, afterSetup), ...exitRuleProblems(AC6, oneMissing)], `${AC6} the doctor's exit against its items`).toEqual([]);
  }, 1_800_000);

  it(`AC6 ${AC6} the design says deep doctor exits 1 when an item failed, else 3 when one wasn't checked, else 0, with the words "a warning changes neither"`, () => {
    const rule = designLines().filter((line) => line.includes('`deep doctor`') && /\b1\b[^.;]*\bfailed\b/.test(line) && /\b3\b[^.;]*\b(?:wasn't|not) checked\b/.test(line) && /\belse 0\b/.test(line));
    expect(rule.length, `${AC6} docs/technical-design.md must hold the rule in one paragraph: \`deep doctor\` exits 1 when an item failed, else 3 when one wasn't checked, else 0`).toBeGreaterThan(0);
    expect(rule.some((line) => line.includes('a warning changes neither')), `${AC6} the design's exit rule must hold the words "a warning changes neither": ${rule.map((line) => line.slice(0, 400)).join(' | ')}`).toBe(true);
  });
});

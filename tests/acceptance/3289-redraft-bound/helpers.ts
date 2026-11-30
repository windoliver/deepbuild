import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, type RunnerTask, type TestContext } from 'vitest';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));

type Outcome = { name: string; state: string; error: { name: string; message: string } | null };

const firstLine = (text: string): string => text.split('\n').map((line) => line.trim()).find(Boolean) ?? '';

export async function registerRedraftTestsHere(file: string): Promise<void> {
  await import(join(ROOT, file));
}

function leavesOf(task: RunnerTask): RunnerTask[] {
  return task.type === 'suite' ? task.tasks.flatMap(leavesOf) : [task];
}

export function wrappedOutcomes(ctx: TestContext): Outcome[] {
  return (ctx.task.suite?.tasks ?? []).flatMap(leavesOf).filter((task) => task !== ctx.task).map((task) => {
    const error = task.result?.errors?.[0];
    return {
      name: task.name,
      state: task.result?.state ?? task.mode,
      error: error ? { name: String(error.name ?? 'Error'), message: String(error.message ?? '') } : null,
    };
  });
}

export function expectEachFailureAnAssertionNaming(ctx: TestContext, naming: RegExp[], what: string): void {
  const outcomes = wrappedOutcomes(ctx);
  expect(outcomes.map(({ name }) => name), 'the redraft file registered its tests inside this suite').not.toEqual([]);
  if (outcomes.every(({ state }) => state === 'skip')) {
    ctx.skip(`INCONCLUSIVE every redrafted test skipped itself, so nothing was read: ${outcomes.map(({ name }) => name).join('; ')}`);
  }
  const failed = outcomes.filter(({ state }) => state === 'fail');
  const unrun = failed.find(({ error }) => /^(?:BLOCKED|INCONCLUSIVE)\b/.test(error?.message ?? ''));
  if (unrun) throw new Error(`${firstLine(unrun.error?.message ?? '')} (the redrafted test "${unrun.name}" could not run)`);
  const unnamed = failed.filter(({ error }) => error?.name !== 'AssertionError' || !naming.every((pattern) => pattern.test(error.message)));
  if (unnamed.length) {
    throw new Error(`not counted as a reading: ${unnamed.map(({ name, error }) => `"${name}" failed on ${error?.name ?? 'no error'}: ${firstLine(error?.message ?? '')}`).join('; ')}; each failure must be an assertion naming ${what}`);
  }
  expect(failed.length, `${failed.length} redrafted test(s) failed at an assertion naming ${what}: ${failed.map(({ name, error }) => `"${name}": ${firstLine(error?.message ?? '')}`).join('; ')}`).toBe(0);
}

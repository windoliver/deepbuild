import { AssertionError } from 'node:assert';
import { beforeAll, describe, it } from 'vitest';
import { coreBinary } from './core.ts';
import { changedLayers, compareRun, playRun, readRecord, withOnePictureAltered, type Recorded } from './pictures.ts';
import { SCRIPT_3222, SUITE_806, type Run } from './scenarios.ts';

const AC3 = 'AC3 #4213.656806e0';
const TIMEOUT = 18 * 60_000;

async function equalsMergeBase(record: Recorded, runs: Run[], over: string): Promise<void> {
  const differences: string[] = [];
  let compared = 0;
  let changed = 0;
  let selfChecked = false;
  for (const run of runs) {
    const base = record.runs.find((r) => r.name === run.name);
    const now = await playRun(run);
    const result = compareRun(base, now);
    if (result.blocked) throw Error(`BLOCKED: ${result.blocked}`);
    compared += result.compared;
    changed += changedLayers(base!);
    differences.push(...result.differences);
    console.log(`${AC3} ${run.name}: ${now.lines.length} lines, ${now.presented.length} presented, ${result.compared} writer layers' pictures equal the merge base's, ${result.differences.length} differ`);
    if (!selfChecked && !result.differences.length) {
      const planted = withOnePictureAltered(now);
      if (planted) {
        const seen = compareRun(base, planted.altered).differences;
        if (!seen.some((d) => d.includes(planted.layer))) throw Error(`BLOCKED: the comparison didn't name ${planted.layer} after this suite altered its picture on ${run.name}, so it proves nothing`);
        selfChecked = true;
      }
    }
  }
  if (!compared && !differences.length) throw Error(`BLOCKED: no writer layer's picture was compared over ${over}`);
  if (!changed) throw Error(`BLOCKED: in the merge base's record of ${over} no writer layer's picture changes, so a core that reuses a picture can't fail here`);
  if (differences.length) throw new AssertionError({ message: `${AC3}: over ${over}, ${differences.length} writer layers' pictures differ from the merge base's:\n${differences.slice(0, 40).join('\n')}`, actual: differences.length, expected: 0, operator: '==' });
}

describe('AC3 #4213.656806e0 every writer layer\'s picture hash in every presented equals the merge base\'s', () => {
  let record: Recorded;
  beforeAll(() => {
    coreBinary();
    record = readRecord();
  }, TIMEOUT);

  it('AC3 #4213.656806e0 over #806\'s suite played on deep-show canvas, every writer layer\'s picture hash in every presented equals the merge base\'s', async () => {
    await equalsMergeBase(record, SUITE_806, '#806\'s suite');
  }, TIMEOUT);

  it('AC3 #4213.656806e0 over #3222\'s 16-session script played on deep-show canvas, every writer layer\'s picture hash in every presented equals the merge base\'s', async () => {
    await equalsMergeBase(record, SCRIPT_3222, '#3222\'s 16-session script');
  }, TIMEOUT);
});

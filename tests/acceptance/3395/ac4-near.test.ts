import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO, TIMEOUT, inconclusive, none, useDir, useGpu } from '../1634/helpers.ts';
import { fence } from '../3257/chains.ts';
import { gitEnv, onReferenceMac, writeMap } from '../3257/helpers.ts';
import { AC, BASE, FRAME, draw, fenceDoc, headOn, onlyFrame, useBase, viewCall } from './helpers.ts';

const bin = useGpu();
const base = useBase();
const dir = useDir();
const NEAR = Array.from({ length: 9 }, (_, k) => 256 * 2 ** (k / 4));
const DRAWN = [...NEAR, 128];
const PASSING_TODAY = ['ac1-coverage', 'ac2-quadrants', 'ac3-drawn', 'ac4-color', 'ac5-keys', 'ac6-targets'];

function nearFiles(b: string): { final: string; ids: string }[] {
  const out = dir();
  const map = writeMap(out, 'fence', fence());
  const calls = DRAWN.map((px, i) => viewCall(out, `near-${i}`, fenceDoc(`near-${i}`, map.sha, headOn(px)), [map], ['final', 'ids']));
  return draw(b, out, calls).map((r, i) => {
    const f = onlyFrame(out, r, FRAME, `the fence at ${DRAWN[i]!.toFixed(1)} px`);
    return { final: String(f.raw['final']), ids: String(f.raw['ids']) };
  });
}

interface Outcome { name: string; status: string; message: string }
const outsideVitest = (): NodeJS.ProcessEnv => Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('VITEST')));
function suite3257(): Outcome[] {
  const report = join(dir(), '3257.json');
  const run = spawnSync(process.execPath, [join(REPO, 'node_modules', 'vitest', 'vitest.mjs'), 'run', '--root', 'tests/acceptance/3257', '--no-file-parallelism', '--testTimeout=3600000', '--hookTimeout=3600000', '--reporter=json', `--outputFile=${report}`, ...PASSING_TODAY], { cwd: REPO, env: outsideVitest(), encoding: 'utf8', maxBuffer: 1 << 28, timeout: 3 * TIMEOUT, killSignal: 'SIGKILL' });
  expect(run.error?.message ?? '', '#3257\'s suite ran').toBe('');
  const json = JSON.parse(readFileSync(report, 'utf8')) as { testResults: { name: string; assertionResults: { fullName: string; status: string; failureMessages: string[] }[] }[] };
  return json.testResults.flatMap((file) => file.assertionResults.map((t) => ({ name: `${file.name.split('/').pop()}: ${t.fullName}`, status: t.status, message: t.failureMessages.join('\n') })));
}

describe(`${AC[4]} nearer than 256 px nothing changes`, () => {
  it(`${AC[4]} at 256 px across and nearer, to 1,024 px, the frame and the IDs are the merge base's byte for byte, while at 128 px they are not, and #3257's acceptance suite, unchanged, passes every test of the criteria it passes today`, () => {
    onReferenceMac();
    const [before, after] = [nearFiles(base()), nearFiles(bin())];
    expect(after.at(-1)!.ids, 'at 128 px the IDs differ from the merge base\'s, so the comparison sees the change').not.toBe(before.at(-1)!.ids);
    none(NEAR.flatMap((px, i) => [
      ...(before[i]!.final === after[i]!.final ? [] : [`at ${px.toFixed(1)} px the frame is ${after[i]!.final}, not the merge base's ${before[i]!.final}`]),
      ...(before[i]!.ids === after[i]!.ids ? [] : [`at ${px.toFixed(1)} px the IDs are ${after[i]!.ids}, not the merge base's ${before[i]!.ids}`]),
    ]), 'the near frames against the merge base');

    const diff = spawnSync('git', ['diff', '--name-only', BASE, '--', 'tests/acceptance/3257'], { cwd: REPO, encoding: 'utf8', env: gitEnv() });
    const added = spawnSync('git', ['ls-files', '--others', '--exclude-standard', '--', 'tests/acceptance/3257'], { cwd: REPO, encoding: 'utf8', env: gitEnv() });
    expect(diff.status, `git diff ran: ${diff.stderr}`).toBe(0);
    expect(`${diff.stdout}${added.stdout}`.trim(), '#3257\'s suite as at the merge base').toBe('');
    const outcomes = suite3257();
    expect(new Set(outcomes.map((o) => o.name.split(':')[0]!.replace(/\.test\.ts$/, ''))), 'every file of AC1 to AC6 ran').toEqual(new Set(PASSING_TODAY));
    const unsure = outcomes.filter((o) => o.status !== 'passed' && o.message.includes('INCONCLUSIVE:'));
    none(outcomes.filter((o) => o.status !== 'passed' && !unsure.includes(o)).map((o) => `${o.name} ${o.status}: ${o.message.slice(0, 600)}`), '#3257\'s suite');
    if (unsure.length) inconclusive(`#3257's suite reads INCONCLUSIVE here on ${unsure.map((o) => `${o.name}: ${o.message.slice(0, 300)}`).join('; ')}`);
  }, 4 * TIMEOUT);
});

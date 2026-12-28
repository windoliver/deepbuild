import { expect, it } from 'vitest';
import { encodePng } from '../../../tests/acceptance/1915/fixtures/planted/atlas.mjs';
import register from '../meshgen/index.ts';

type Check = (spec: unknown) => Promise<{ outcome: string; testsRun: number }>;

it('drawing.palette resolves pixel@1 names and cannot pass without a readable palette', async () => {
  const checks = new Map<string, Check>();
  await register({
    registerCheck: (kind: string, check: Check) => checks.set(kind, check),
    registerJob: () => {}, registerJobTool: () => {},
  });
  const check = checks.get('drawing.palette');
  if (!check) throw Error('meshgen did not register drawing.palette');
  const frame = encodePng({ width: 2, height: 1, data: Uint8Array.of(16, 20, 24, 255, 43, 47, 58, 255) });
  const run = (palette: unknown) => check({ outputs: { 'frame.0': frame.toString('base64') }, job: { params: { palette } } });
  expect(await run('dawn16')).toMatchObject({ outcome: 'passed', testsRun: 1 });
  expect(await run('meadow8')).toMatchObject({ outcome: 'failed', testsRun: 1 });
  for (const palette of [undefined, 'unknown', [], ['#101418', '#2b2f3a', 'invalid']]) {
    expect(await run(palette)).toMatchObject({ outcome: 'missing', testsRun: 0 });
  }
});

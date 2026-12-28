import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { PALETTE, runOfEight } from './run.ts';

type Ground = 'all' | 'none' | number[];
type FramesHold = (sprite: Buffer, palette: string[], options?: { ground?: Ground; loop?: boolean }) => string[];

const PIXEL_CHECKS = fileURLToPath(new URL('../../../packages/jobs/asset-tools/check/pixel.mjs', import.meta.url));
const { framesHold } = (await import(pathToFileURL(PIXEL_CHECKS).href)) as { framesHold: FramesHold };

const MARKED: Ground = [1, 2, 5, 6];
const DRIFT_NAMING_FRAME_3 = /^sprite\.drift\b(?!.*\bframe [4-8]\b).*\bframe 3\b/s;

function framesHoldPlanted(plant: string, sprite: Buffer, ground: Ground): { status: number | null; failures: string[]; stderr: string } {
  const env: NodeJS.ProcessEnv = { ...process.env, DEEP_2426_PLANT: plant };
  for (const k of Object.keys(env)) if (/^DEEP_\d+_PLANT$/.test(k) && k !== 'DEEP_2426_PLANT') delete env[k];
  const script = [
    "import { readFileSync } from 'node:fs';",
    `const { framesHold } = await import(${JSON.stringify(pathToFileURL(PIXEL_CHECKS).href)});`,
    "const { sprite, palette, ground } = JSON.parse(readFileSync(0, 'utf8'));",
    "process.stdout.write(JSON.stringify(framesHold(Buffer.from(sprite, 'base64'), palette, { ground })));",
  ].join('\n');
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', script], { input: JSON.stringify({ sprite: sprite.toString('base64'), palette: PALETTE, ground }), env, encoding: 'utf8', timeout: 60_000 });
  let failures: string[] = [];
  try { failures = JSON.parse(r.stdout || '[]') as string[]; } catch { failures = [`unreadable stdout: ${r.stdout}`]; }
  return { status: r.status, failures, stderr: r.stderr };
}

describe('AC1 #2426.a84376e7 a run that leaves the ground on purpose', () => {
  it('AC1 #2426.a84376e7 an eight-frame run whose frames 3, 4, 7 and 8 leave the ground by 4, 3, 6 and 3 px and whose box moves up to 6 px passes with ground [1, 2, 5, 6]', () => {
    const run = runOfEight();
    expect({
      marked: framesHold(run, PALETTE, { ground: MARKED }),
      markedAsALoop: framesHold(run, PALETTE, { ground: MARKED, loop: true }),
    }).toEqual({ marked: [], markedAsALoop: [] });
  });

  it('AC1 #2426.a84376e7 the same run with no ground fails with sprite.drift naming frame 3', () => {
    const failures = framesHold(runOfEight(), PALETTE);
    expect(failures[0], `the first failure of ${JSON.stringify(failures)}`).toMatch(DRIFT_NAMING_FRAME_3);
  });

  it('AC1 #2426.a84376e7 planted ground_reads_box fails the marked run with sprite.drift, so it fails the passing run above', () => {
    const planted = framesHoldPlanted('ground_reads_box', runOfEight(), MARKED);
    expect(planted.status, planted.stderr).toBe(0);
    expect(planted.failures.filter((f) => /^sprite\.drift\b/.test(f)), JSON.stringify(planted.failures)).not.toEqual([]);
  });
});

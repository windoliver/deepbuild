import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { GROUND_ROW, LIFTS, RUN_PALETTE, STANDING, lowestRowsAndBoxesOf, runPng, runStrip } from './run.ts';

const AC1 = 'AC1 #2426.a84376e7';
const PIXEL_CHECKS = new URL('../../../packages/jobs/asset-tools/check/pixel.mjs', import.meta.url).href;
type FramesHold = (sprite: Buffer, palette: string[], options?: { ground?: 'all' | 'none' | number[] }) => string[];

async function framesHoldOf(): Promise<FramesHold> {
  const m = (await import(PIXEL_CHECKS)) as { framesHold?: FramesHold };
  expect(typeof m.framesHold, 'packages/jobs/asset-tools/check/pixel.mjs exports framesHold').toBe('function');
  return m.framesHold!;
}

function framesHoldPlanted(plant: string, sprite: Buffer, palette: string[], ground: number[]): string[] {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const k of Object.keys(env)) if (/^DEEP_\d+_PLANT$/.test(k)) delete env[k];
  env['DEEP_2426_PLANT'] = plant;
  const script = "let s='';process.stdin.on('data',(d)=>{s+=d;});process.stdin.on('end',async()=>{const a=JSON.parse(s);const {framesHold}=await import(a.url);console.log(JSON.stringify(framesHold(Buffer.from(a.sprite,'base64'),a.palette,{ground:a.ground})));});";
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
    input: JSON.stringify({ url: PIXEL_CHECKS, sprite: sprite.toString('base64'), palette, ground }), encoding: 'utf8', env, timeout: 120_000, killSignal: 'SIGKILL',
  });
  expect(r.status, `framesHold under DEEP_2426_PLANT=${plant} runs to its end: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  return JSON.parse(r.stdout.trim().split('\n').pop() ?? 'null') as string[];
}

const largestBoxMove = (boxes: number[][]): number => Math.max(...boxes.map((b, i) => Math.max(...b.map((v, j) => Math.abs(v - boxes[(i + 1) % boxes.length]![j]!)))));

describe(`${AC1} a run that leaves the ground passes sprite.frames on the frames it marks as standing`, () => {
  it(`${AC1} the eight-frame run whose frames 3, 4, 7 and 8 leave the ground by 4, 3, 6 and 3 px and whose box moves up to 6 px passes sprite.frames with ground [1, 2, 5, 6]`, async () => {
    const { lowest, boxes } = lowestRowsAndBoxesOf(runStrip());
    expect(lowest.map((row) => GROUND_ROW - row), 'frames 3, 4, 7 and 8 leave the ground row by 4, 3, 6 and 3 px').toEqual(LIFTS);
    expect(largestBoxMove(boxes), 'the run\'s box moves up to 6 px from frame to frame').toBe(6);
    const framesHold = await framesHoldOf();
    expect(framesHold(runPng(), RUN_PALETTE, { ground: STANDING })).toEqual([]);
  });

  it(`${AC1} the same run with no ground fails sprite.frames with sprite.drift naming frame 3`, async () => {
    const framesHold = await framesHoldOf();
    const failures = framesHold(runPng(), RUN_PALETTE);
    expect(failures[0] ?? 'no failure', failures.join(' | ')).toMatch(/^sprite\.drift\b/);
    expect(failures[0], failures.join(' | ')).toMatch(/\bframe 3\b/);
  });

  it(`${AC1} the planted check ground_reads_box fails the marked run with sprite.drift`, () => {
    const failures = framesHoldPlanted('ground_reads_box', runPng(), RUN_PALETTE, STANDING);
    expect(failures.filter((f) => f.startsWith('sprite.drift')), `the plant's failures: ${failures.join(' | ') || 'none'}`).not.toEqual([]);
  });
});

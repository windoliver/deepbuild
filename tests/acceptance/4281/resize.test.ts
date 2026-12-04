import { afterAll, describe, expect, it } from 'vitest';
import { AC3, MINUTE, Window, cleanup, near, screenAt, sleep } from './helpers.ts';

afterAll(cleanup);

const COLOR = 'c03060';

interface Resized { counts: { device_recoveries: number; failed_resizes: number } | undefined; drawn: boolean; inside: string; outside: string; output: string }

async function failResize(plant?: string): Promise<Resized> {
  const window = await Window.open(plant);
  const old = window.drawn().at(-1)!;
  const [w, h] = [old.width * old.scale, old.height * old.scale];
  window.send(`fail_resize ${old.width * 1.5} ${old.height * 1.5}`);
  await sleep(1500);
  const counts = await window.counts();
  const { drawn } = await window.ask(COLOR);
  await sleep(500);
  const inside = screenAt(window.pid, w / 2, h / 2).color;
  const outside = screenAt(window.pid, w + 24 * old.scale, h + 24 * old.scale).color;
  return { counts, drawn: drawn !== undefined, inside, outside, output: window.output() };
}

function resizeProblems(r: Resized): string[] {
  const problems: string[] = [];
  if (r.counts?.failed_resizes !== 1) problems.push(`the window reports ${r.counts?.failed_resizes} failed resizes, not 1`);
  if (r.counts?.device_recoveries !== 0) problems.push(`the failed resize took the device-loss path: ${r.counts?.device_recoveries} device recoveries`);
  if (!r.drawn) problems.push('no frame drew after the failed resize');
  if (!near(r.inside, COLOR)) problems.push(`inside its old size the window shows ${r.inside}, not the next frame's ${COLOR}`);
  if (near(r.outside, COLOR)) problems.push(`past its old size the window shows the next frame's ${COLOR}: it drew at the new size`);
  return problems;
}

describe(`${AC3} A failed resize is reported as one and the window keeps drawing at its old size, never taking the device-loss path`, () => {
  it(`${AC3} a resize whose buffers can't be resized is reported as one failed resize with no device recovery, and the next frame draws at the old size`, async () => {
    const r = await failResize();
    expect(resizeProblems(r), r.output).toEqual([]);
  }, 30 * MINUTE);

  it(`${AC3} (wrong program) with DEEP_4281_PLANT=resize_failure_is_device_loss the failed resize is handled as device loss, and the check fails it`, async () => {
    const r = await failResize('resize_failure_is_device_loss');
    expect(resizeProblems(r).some((p) => p.includes('device-loss path')), r.output).toBe(true);
  }, 30 * MINUTE);
});

import { afterAll, describe, expect, it } from 'vitest';
import { AC2, MINUTE, Window, cleanup, near, screenAt, sleep } from './helpers.ts';

afterAll(cleanup);

const COLOR = '30c060';

interface Recovery { before: number | undefined; after: number | undefined; drawn: boolean; seen: string; output: string }

async function removeWhileParked(plant?: string): Promise<Recovery> {
  const window = await Window.open(plant);
  const before = (await window.counts())?.device_recoveries;
  window.send('remove_device');
  await sleep(1500);
  const after = (await window.counts())?.device_recoveries;
  const { drawn } = await window.ask(COLOR);
  await sleep(500);
  const d = window.drawn().at(-1);
  const seen = screenAt(window.pid, ((d?.width ?? 320) * (d?.scale ?? 1)) / 2, ((d?.height ?? 240) * (d?.scale ?? 1)) / 2).color;
  return { before, after, drawn: drawn !== undefined, seen, output: window.output() };
}

function recoveryProblems(r: Recovery): string[] {
  const problems: string[] = [];
  if (r.before !== 0) problems.push(`before the removal the window counts ${r.before} device recoveries, not 0`);
  if (r.after !== 1) problems.push(`1.5 s after the device was removed, with no frame asked, the parked worker counts ${r.after} recoveries, not 1`);
  if (!r.drawn) problems.push('the next asked frame never drew');
  if (!near(r.seen, COLOR)) problems.push(`the screen shows ${r.seen} at the window's center, not the next frame's ${COLOR}: the composition was not rebuilt`);
  return problems;
}

describe(`${AC2} A device removed while the worker is parked is recovered: the next frame draws, with its composition rebuilt`, () => {
  it(`${AC2} a device removed under a still window is recovered with no frame asked, and the next asked frame draws and reaches the screen`, async () => {
    const r = await removeWhileParked();
    expect(recoveryProblems(r), r.output).toEqual([]);
  }, 30 * MINUTE);

  it(`${AC2} (wrong program) with DEEP_4281_PLANT=device_removed_unheard the parked worker hears no removal, and the check fails it`, async () => {
    const r = await removeWhileParked('device_removed_unheard');
    expect(recoveryProblems(r).some((p) => p.includes('with no frame asked')), r.output).toBe(true);
  }, 30 * MINUTE);

  it(`${AC2} (wrong program) with DEEP_4281_PLANT=composition_not_rebuilt the visual keeps the lost swap chain, and the check fails it`, async () => {
    const r = await removeWhileParked('composition_not_rebuilt');
    expect(recoveryProblems(r).some((p) => p.includes('composition was not rebuilt')), r.output).toBe(true);
  }, 30 * MINUTE);
});

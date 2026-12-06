import { afterAll, describe, expect, it } from 'vitest';
import { AC1, MINUTE, Window, cleanup, contextSwitches, refreshHz, sleep } from './helpers.ts';

afterAll(cleanup);

const STILL_MS = 10_000;

interface Still { hz: number; drawn: number; wakes: [number, number][] }

async function watchStill(plant?: string): Promise<Still> {
  const window = await Window.open(plant);
  const hz = refreshHz();
  const before = contextSwitches(window.pid);
  const from = window.drawn().length;
  await sleep(STILL_MS);
  const after = contextSwitches(window.pid);
  const drawn = window.drawn().length - from;
  const wakes = [...after].map(([id, count]): [number, number] => [id, count - (before.get(id) ?? 0)]);
  return { hz, drawn, wakes };
}

function stillProblems(s: Still): string[] {
  const problems: string[] = [];
  if (s.drawn !== 0) problems.push(`the still window drew ${s.drawn} frames in ${STILL_MS} ms`);
  const atRefresh = (s.hz * STILL_MS) / 1000 / 2;
  for (const [id, wakes] of s.wakes) if (wakes >= atRefresh) problems.push(`thread ${id} woke ${wakes} times in ${STILL_MS} ms at ${s.hz} Hz, at least half the display's ${(s.hz * STILL_MS) / 1000} refreshes`);
  return problems;
}

describe(`${AC1} On Windows, a still app window draws no frame and wakes no thread at its display's refresh, and asking for a frame draws one within a refresh`, () => {
  it(`${AC1} a still window watched for 10 s draws no frame, and no thread of its process wakes on half its display's refreshes or more`, async () => {
    const s = await watchStill();
    expect(stillProblems(s), JSON.stringify(s)).toEqual([]);
  }, 30 * MINUTE);

  it(`${AC1} after 10 s still, asking for a frame draws it within one refresh of the ask`, async () => {
    const window = await Window.open();
    const hz = refreshHz();
    await sleep(STILL_MS);
    const { asked, drawn } = await window.ask('ff8000');
    expect(asked, `the ask was not acknowledged: ${window.output()}`).toBeTypeOf('number');
    expect(drawn, `no frame drew the asked color within 2 s: ${window.output()}`).toBeDefined();
    expect(drawn!.at_ms - asked!, `the asked frame drew ${(drawn!.at_ms - asked!).toFixed(1)} ms after the ask, the refresh is ${(1000 / hz).toFixed(1)} ms`).toBeLessThanOrEqual(1000 / hz);
  }, 30 * MINUTE);

  it(`${AC1} (wrong program) with DEEP_4281_PLANT=vsync_never_parks the still window's VSync thread wakes at every refresh, and the check fails it naming the thread`, async () => {
    const s = await watchStill('vsync_never_parks');
    const problems = stillProblems(s);
    expect(problems.some((p) => /^thread \d+ woke \d+ times/.test(p)), `the plant read ${JSON.stringify(s)}`).toBe(true);
  }, 30 * MINUTE);
});

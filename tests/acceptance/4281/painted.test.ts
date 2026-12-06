import { afterAll, describe, expect, it } from 'vitest';
import { AC4, MINUTE, Window, cleanup, near, screenAt, sleep } from './helpers.ts';

afterAll(cleanup);

const FIRST = '2050f0';
const NEXT = 'f0d020';

interface Painted { first: boolean; next: number | undefined; seen: string; output: string }

async function invalidateWhilePainting(plant?: string): Promise<Painted> {
  const window = await Window.open(plant);
  const from = window.events.length;
  window.send(`ask_during_paint ${FIRST} ${NEXT}`);
  const first = await window.until((e) => e.drawn?.color === FIRST, 2000, from);
  const at = first?.drawn?.at_ms ?? 0;
  const next = await window.until((e) => e.drawn?.color === NEXT, 1000, from);
  await sleep(300);
  const d = window.drawn().at(-1);
  const seen = screenAt(window.pid, ((d?.width ?? 320) * (d?.scale ?? 1)) / 2, ((d?.height ?? 240) * (d?.scale ?? 1)) / 2).color;
  return { first: first !== undefined, next: next?.drawn ? next.drawn.at_ms - at : undefined, seen, output: window.output() };
}

function paintedProblems(p: Painted): string[] {
  const problems: string[] = [];
  if (!p.first) problems.push('the frame that asked for the next one while it painted never drew');
  if (p.next === undefined) problems.push(`the frame asked for while ${FIRST} painted never drew within 1 s: the invalidation was erased`);
  if (!near(p.seen, NEXT)) problems.push(`the screen shows ${p.seen}, not the next frame's ${NEXT}`);
  return problems;
}

describe(`${AC4} An invalidation that arrives while a frame paints is drawn by the next frame`, () => {
  it(`${AC4} a still window whose frame asks for the next one while it paints draws that next frame, and the screen shows it`, async () => {
    const p = await invalidateWhilePainting();
    expect(paintedProblems(p), p.output).toEqual([]);
  }, 30 * MINUTE);

  it(`${AC4} (wrong program) with DEEP_4281_PLANT=validated_after_paint the trailing ValidateRect erases the invalidation, and the check fails it`, async () => {
    const p = await invalidateWhilePainting('validated_after_paint');
    expect(paintedProblems(p).some((x) => x.includes('the invalidation was erased')), p.output).toBe(true);
  }, 30 * MINUTE);
});

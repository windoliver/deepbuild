import { describe, it } from 'vitest';
import { OLIVE, REFERENCE, growScale, walk } from './drawings.ts';
import { AC, caught, checkExport, fails, none, numbersIn, outcomeOf, passes, planted } from './helpers.ts';

const namesFrame = (line: string, i: number): boolean => new RegExp(`\\bframe ${i}\\b`).test(line);
const hexesIn = (line: string): number[][] => [...line.matchAll(/#([0-9a-f]{6})\b/gi)].map((m) => [0, 2, 4].map((k) => parseInt(m[1]!.slice(k, k + 2), 16)));
const OLIVE_LABEL = 'the walk whose frame 5 turns the cloak from teal to olive';
const GROW_LABEL = 'the walk whose frame 3 grows to 1.5 times the reference area';

function onlyFrame(label: string, found: string[], frame: number, problems: string[]): string | undefined {
  const line = found.find((l) => namesFrame(l, frame));
  if (found.length && !line) problems.push(`${label}: no failure names frame ${frame}: ${found.join(' | ')}`);
  for (const i of [0, 1, 2, 3, 4, 5, 6, 7]) if (i !== frame && found.some((l) => namesFrame(l, i))) problems.push(`${label}: frame ${i}, inside the bounds, is named: ${found.join(' | ')}`);
  return line;
}

async function referenceProblems(): Promise<string[]> {
  const reference = await checkExport('packages/jobs/meshgen/check/drawing.mjs', 'reference');
  const problems: string[] = [];
  const olive = fails(OLIVE_LABEL, await outcomeOf(OLIVE_LABEL, problems, () => reference(walk({ recolour: { frame: 5, cloak: OLIVE } }), REFERENCE, {})), problems);
  const oliveLine = onlyFrame(OLIVE_LABEL, olive, 5, problems);
  if (oliveLine && !hexesIn(oliveLine).some((c) => c.every((v, k) => Math.abs(v - OLIVE[k]!) <= 1))) problems.push(`${OLIVE_LABEL}: frame 5's failure doesn't name the olive colour #808000: ${oliveLine}`);
  const grown = fails(GROW_LABEL, await outcomeOf(GROW_LABEL, problems, () => reference(walk({ grow: { frame: 3, scale: growScale(3, 1.5) } }), REFERENCE, {})), problems);
  const growLine = onlyFrame(GROW_LABEL, grown, 3, problems);
  if (growLine && !numbersIn(growLine).some((n) => Math.abs(n - 1.5) <= 0.05)) problems.push(`${GROW_LABEL}: frame 3's failure doesn't name its area ratio of 1.5: ${growLine}`);
  const cleanLabel = 'the same walk with every frame inside the area bounds and colour tolerance';
  passes(cleanLabel, await outcomeOf(cleanLabel, problems, () => reference(walk(), REFERENCE, {})), problems);
  return problems;
}

describe(`${AC[12]} drawing.reference measures each frame against the approved reference image`, () => {
  it(`${AC[12]} an 8-frame walk fails naming frame 5 and its olive cloak, another fails naming frame 3 at 1.5 times the reference area, and the walk inside the bounds passes`, async () => {
    none(await referenceProblems());
  });

  it(`${AC[12]} planted reference-area-only lets the olive cloak through and the criterion catches it`, async () => {
    caught(await planted('reference-area-only', referenceProblems), `${OLIVE_LABEL} should fail`);
  });

  it(`${AC[12]} planted reference-colour-only lets the grown frame through and the criterion catches it`, async () => {
    caught(await planted('reference-colour-only', referenceProblems), `${GROW_LABEL} should fail`);
  });
});

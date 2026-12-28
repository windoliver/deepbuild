import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO, SCOPE_SAMPLES } from './helpers.ts';

const AO_FIELDS = ['radius', 'strength', 'samples', 'resolution', 'multi_bounce', 'specular'];
const SAMPLES_FIELDS = ['samples', 'filter', 'filter_px', 'vary', 'sequence'];

function fieldLines(title: string): { fields: string[]; rest: string[] } {
  const doc = readFileSync(join(REPO, 'docs', 'canvas-primitives.md'), 'utf8');
  const section = doc.split(`\n#### Look \`look@1\`: ${title}\n`)[1]?.split('\n#### ')[0];
  expect(section, `docs/canvas-primitives.md has the section Look \`look@1\`: ${title}`).toBeDefined();
  const lines = section!.split('\n').filter((l) => l.trim() !== '');
  const from = lines.findIndex((l) => l.startsWith('**Fields**'));
  const to = lines.findIndex((l, i) => i > from && l.startsWith('**'));
  expect(from >= 0 && to > from, `the section Look \`look@1\`: ${title} has its Fields before its Semantics`).toBe(true);
  return { fields: lines.slice(from + 1, to), rest: [...lines.slice(0, from), ...lines.slice(to)] };
}
const named = (lines: string[]): string[] => lines.flatMap((l) => [...l.matchAll(/(?:^- |; )`(\w+): /g)].map((m) => m[1]!));

describe(SCOPE_SAMPLES, () => {
  it('Scope: No field is added, and the design\'s samples line and the look\'s ao line say so', () => {
    const samples = fieldLines('samples');
    const ao = fieldLines('ao');
    expect(named(samples.fields), 'the samples section names the fields it named, and no other').toEqual(SAMPLES_FIELDS);
    expect(named(ao.fields), 'the ao section names one field, ao').toEqual(['ao']);
    const inside = /`ao: \{([^}]*)\}/.exec(ao.fields.join('\n'))?.[1] ?? '';
    expect([...inside.matchAll(/(\w+):/g)].map((m) => m[1]), 'the look\'s ao holds the fields it held, and no other').toEqual(AO_FIELDS);
    const vary = samples.fields.find((l) => l.startsWith('- `vary: '));
    expect(vary, 'the samples section has its vary line').toBeDefined();
    expect(vary!, 'the design\'s samples line says `light` moves the occlusion\'s directions too').toMatch(/occlusion/i);
    const says = ao.rest.filter((l) => l.includes('`vary`') && /\blight\b/.test(l) && /sample index/i.test(l));
    expect(says.length, 'the look\'s ao section says that under samples per frame with `light` in `vary` the directions move with the sample index').toBeGreaterThan(0);
  });
});

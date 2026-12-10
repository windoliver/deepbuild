import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AC, REPO } from './helpers.ts';

function sectionLines(heading: string): string[] {
  const doc = readFileSync(join(REPO, 'docs', 'canvas-primitives.md'), 'utf8');
  const section = doc.split(`\n${heading}\n`)[1]?.split('\n#### ')[0];
  expect(section, `docs/canvas-primitives.md has the section ${heading}`).toBeDefined();
  return section!.split('\n').filter((l) => l.trim() !== '');
}

const saying = (lines: string[], words: RegExp[]): string[] => lines.filter((l) => words.every((w) => w.test(l)));

describe(`${AC[5]} the design says what a contact shadow does to the look's ao`, () => {
  it(`${AC[5]} the contact line says a contact shadow draws the ao prepass at full size and the look's ao runs at that size with it, and the look's ao line says its resolution gives way to one`, () => {
    const soft = sectionLines('#### Light policy: soft shadows');
    const ao = sectionLines('#### Look `look@1`: ao');
    expect(saying(soft, [/contact/i, /prepass/i, /full/i, /\bao\b|occlusion/i]), `a contact line of Light policy: soft shadows names the ao prepass at full size and the look's ao with it:\n  ${saying(soft, [/contact/i]).join('\n  ')}`).not.toEqual([]);
    expect(saying(ao, [/contact/i, /resolution/]), `a line of Look look@1: ao says its resolution gives way to a contact shadow:\n  ${ao.join('\n  ').slice(0, 3000)}`).not.toEqual([]);
  });

  it(`${AC[5]} the design links and names lane passes`, () => {
    const r = spawnSync(process.execPath, ['scripts/design-links.mjs'], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 1_200_000, killSignal: 'SIGKILL' });
    expect(r.status, `node scripts/design-links.mjs exits 0:\n${(r.stdout ?? '').slice(-3000)}\n${(r.stderr ?? '').slice(-3000)}`).toBe(0);
  }, 1_260_000);
});

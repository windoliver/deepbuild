import fc from 'fast-check';
import { expect, it } from 'vitest';
import { hunks, newSide } from '../src/diff.js';

interface Edit { from: number; to: number; removed: string[]; added: string[] }
interface Changed { name: string; edits: Edit[] }

const lineText = fc.constantFrom('-- drop the old index', '++ counter', '--- a/schema.sql', '+++ b/schema.sql', '@@ -1 +1 @@', 'diff --git a/x b/x', '- item', '+ item', 'select 1;', '');
const edit: fc.Arbitrary<Edit> = fc.record({
  from: fc.integer({ min: 1, max: 900 }), to: fc.integer({ min: 1, max: 900 }),
  removed: fc.array(lineText, { maxLength: 3 }), added: fc.array(lineText, { maxLength: 3 }),
}).filter((e) => e.removed.length + e.added.length > 0);
const changed: fc.Arbitrary<Changed[]> = fc.uniqueArray(fc.record({ name: fc.constantFrom('schema.sql', 'src/cart.ts', 'docs/notes.md', 'a/b/c.txt'), edits: fc.array(edit, { minLength: 1, maxLength: 4 }) }), { minLength: 1, maxLength: 4, selector: (f) => f.name });

const span = (start: number, count: number): string => (count === 1 ? `${start}` : `${start},${count}`);
const printed = (files: Changed[]): string => files.flatMap((f) => [
  `diff --git a/${f.name} b/${f.name}`, 'index 4cb29ea..ddc897f 100644', `--- a/${f.name}`, `+++ b/${f.name}`,
  ...f.edits.flatMap((e) => [`@@ -${span(e.from, e.removed.length)} +${span(e.to, e.added.length)} @@`, ...e.removed.map((t) => `-${t}`), ...e.added.map((t) => `+${t}`)]),
]).join('\n');

it('reads every hunk of a -U0 diff under its own file, whatever text its lines start with (2000 cases, seed 87)', () => {
  fc.assert(fc.property(changed, (files) => {
    expect(hunks(printed(files))).toEqual(files.flatMap((f) => f.edits.map((e) => ({ file: f.name, from: e.from, count: e.removed.length, added: e.added.length }))));
  }), { seed: 87, numRuns: 2000 });
});

it('reads every added line of a diff at its own file and line, whatever text it starts with (2000 cases, seed 87)', () => {
  fc.assert(fc.property(changed, (files) => {
    expect(newSide(printed(files))).toEqual(files.flatMap((f) => f.edits.flatMap((e) => e.added.map((text, n) => ({ file: f.name, line: e.to + n, text, added: true })))));
  }), { seed: 87, numRuns: 2000 });
});

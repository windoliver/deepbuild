import fc from 'fast-check';
import { expect, it } from 'vitest';
import { shownVersion } from '../src/runner.js';

const HUB = /\d+\.\d+\.\d+(?:-[0-9A-Za-z.]+)?/;
const part = fc.integer({ min: 0, max: 400 });
const suffix = fc.option(fc.stringMatching(/^[0-9A-Za-z][0-9A-Za-z.]{0,9}$/), { nil: undefined });
const around = fc.constantFrom('', ' (Claude Code)', '_build', ' ', '+sha.1', ')');
const before = fc.constantFrom('', 'codex-cli ', 'claude ', 'v', 'version: ');

it('reads the version a binary shows with its pre-release suffix, exactly as the hub reads it', () => {
  fc.assert(fc.property(before, part, part, part, suffix, around, (lead, a, b, c, pre, end) => {
    const shown = `${a}.${b}.${c}${pre === undefined ? '' : `-${pre}`}`;
    const text = `${lead}${shown}${end}\n`;
    expect(shownVersion(text)).toBe(HUB.exec(text)?.[0]);
    expect(shownVersion(text)).toBe(shown);
  }), { includeErrorInReport: true });
});

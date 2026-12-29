import fc from 'fast-check';
import { expect, it } from 'vitest';
import { INSTRUCTION_FILE } from '../src/mcp-operations.js';

const segment = fc.stringMatching(/^[\w-][\w.-]{0,6}$/);
const folders = fc.array(segment, { maxLength: 3 }).map((names) => names.map((name) => `${name}/`).join(''));
const file = fc.tuple(folders, fc.constantFrom('CLAUDE.md', 'AGENTS.md')).map(([dir, name]) => `${dir}${name}`);

it('a proposal target names an instruction file when it starts with one, alone or followed by a space, colon or parenthesis', () => {
  fc.assert(fc.property(file, fc.constantFrom('', ' add a rule', ': keep it short', '(testing)', '\tnote'), (path, tail) => {
    expect(INSTRUCTION_FILE.exec(`${path}${tail}`)?.[1]).toBe(path);
  }), { includeErrorInReport: true });
});

it('a target through a dot folder, with a longer name or in another case names no instruction file', () => {
  const wrong = fc.oneof(
    fc.tuple(folders, fc.constantFrom('./', '../'), file).map(([dir, dot, path]) => `${dir}${dot}${path}`),
    fc.tuple(file, fc.constantFrom('x', '.bak', '/notes', '-old')).map(([path, more]) => `${path}${more}`),
    file.map((path) => path.replace(/(CLAUDE|AGENTS)\.md$/, (name) => name.toLowerCase())),
  );
  fc.assert(fc.property(wrong, (target) => {
    expect(INSTRUCTION_FILE.exec(target)).toBeNull();
  }), { includeErrorInReport: true });
});

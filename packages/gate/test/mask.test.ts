import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { maskIn } from '../src/index.js';

const VALUELESS = [...'ABbdeiknpqRrSstvw'];
const flags = (among: string[]) => fc.array(fc.constantFrom(...among), { maxLength: 4 }).map((letters) => letters.join(''));
const word = fc.stringMatching(/^[a-z][a-z0-9=:./-]{0,8}$/).filter((w) => !/^(?:exit|trap|make)/.test(w));
const tail = fc.constantFrom('', ' || true', ' | tee out', '; echo done', ' && exit 0', ' &');

describe('maskIn', () => {
  it('make masks with i or k anywhere among short flags that take no value, and with neither it does not', () => {
    fc.assert(fc.property(flags(VALUELESS), fc.constantFrom('i', 'k'), flags(VALUELESS), fc.constantFrom('', 'j4', 'j', 'f'), (before, letter, after, valued) => {
      const cluster = `-${before}${letter}${after}${valued}`;
      expect(maskIn(`make ${cluster} test`)).toBe(`make ${cluster}`);
      expect(maskIn(`make test ${cluster}`)).toBe(`make test ${cluster}`);
    }));
    fc.assert(fc.property(flags(VALUELESS.filter((l) => l !== 'i' && l !== 'k')), fc.constantFrom('', 'j4', 'j', 'C'), (letters, valued) => {
      fc.pre(letters.length + valued.length > 0);
      expect(maskIn(`make -${letters}${valued} test`)).toBeNull();
    }));
  });

  it("a flag's glued value is not read as flags: -Clib, -j4 and the like mask nothing", () => {
    for (const command of ['make -Clib test', 'make -j4 test', 'make -sflint.mk test', 'make -Iinclude test', 'make -okit.o test']) expect(maskIn(command), command).toBeNull();
  });

  it('a command carried over lines by backslashes reads as it does on one line', () => {
    fc.assert(fc.property(fc.array(word, { minLength: 1, maxLength: 5 }), tail, fc.constantFrom(' \\\n', ' \\\n  ', '\\\n'), (words, end, carry) => {
      const line = `${words.join(' ')}${end}`;
      expect(maskIn(line.replaceAll(' ', carry))).toBe(maskIn(line.replaceAll(' ', carry.replace('\\\n', ''))));
    }));
  });

  it('only an unescaped backslash outside a comment carries a line: every other second line is a second command', () => {
    expect(maskIn('npm test \\\\\necho done')).toBe('; echo');
    expect(maskIn('npm test \\\\\\\n  --reporter=json')).toBeNull();
    expect(maskIn('npm test # all of them \\\necho done')).toBe('; echo');
    expect(maskIn('npm test \\\r\necho done')).toBe('; echo');
    expect(maskIn("npm test -t 'a \\\n b'")).toBeNull();
    expect(maskIn('(npm test)#c \\\ntrue')).toBe('; true');
  });

  it('a trap is read by its action as written: one that exits 0 masks, and one that keeps or sets the status does not', () => {
    expect(maskIn("trap 'exit 0' EXIT && npm test")).toBe("trap 'exit 0'");
    expect(maskIn('trap "rm -rf tmp; exit 0" EXIT INT && npm test')).toBe('trap "rm -rf tmp; exit 0"');
    expect(maskIn("trap -- 'exit 0' EXIT && npm test")).toBe("trap -- 'exit 0'");
    for (const command of ["trap 'rm -rf tmp' EXIT && npm test", 'trap - EXIT && npm test', "trap 'echo exit' EXIT && npm test", 'trap "rm -rf tmp; exit" EXIT && npm test', "trap 'rc=$?; rm -rf tmp; exit $rc' EXIT && npm test", "trap 'exit 1' INT TERM && npm test", "npm test -t 'trap exit'"]) expect(maskIn(command), command).toBeNull();
  });

  it('a comment ends the line wherever its quotes seem to pair, so its backslash carries nothing', () => {
    for (const command of ['npm test --grep="a\\"" #c "x" \\\ntrue', 'npm test \\" #x" \\\ntrue', "npm test \\' #x' \\\ntrue"]) expect(maskIn(command), command).toBe('; true');
  });

  it('after a quote the shell may not pair as written, no line is joined, so every line break still counts', () => {
    for (const command of ["echo \\' && npm test -t 'a \\\nb'\ntrue 'z'", "echo hi # don't\nnpm test -t 'a \\\nb'\ntrue 'z'"]) expect(maskIn(command), command).not.toBeNull();
  });
});

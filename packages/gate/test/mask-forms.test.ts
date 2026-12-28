import fc from 'fast-check';
import { expect, it } from 'vitest';
import { maskIn } from '../src/mask.js';

const tool = fc.constantFrom('npm test', 'pnpm test', 'node --test', 'cargo test', 'vitest run', 'make test');
const quotedWord = fc.constantFrom('', " -t 'a || b'", ' -t "x | y; true"', " --grep 'exit 0'", ' -t "set +e"', " -t 'run & wait'");
const gap = fc.constantFrom('', ' ', '  ', '\t');
const prefix = fc.constantFrom('', 'CI=1 ', 'NODE_ENV=test ');
const harmless = fc.constantFrom('', ' 2>&1', ' > out.log', ' 2> err.log', ' &> out.log', ' && npm run lint');

const tail = fc.oneof(
  fc.tuple(gap, gap, fc.constantFrom('true', ':', 'echo failed', 'exit 0', '/usr/bin/true')).map(([a, b, word]) => `${a}||${b}${word}`),
  fc.tuple(gap, fc.constantFrom('|', '|&'), gap, fc.constantFrom('tee out.log', 'cat', 'grep -v warning')).map(([a, bar, b, word]) => `${a}${bar}${b}${word}`),
  fc.tuple(gap, fc.constantFrom(';', '\n'), gap, fc.constantFrom('true', 'exit 0', 'echo done')).map(([a, then, b, word]) => `${a}${then}${b}${word}`),
  fc.constantFrom(' &', ' --if-present', ' --passWithNoTests'),
);
const lead = fc.constantFrom('set +e; ', 'set +e\n', '! ', 'trap exit EXIT; ');
const made = fc.constantFrom('make -i test', 'make -k test', 'make test -i', 'make -ik test', 'make -sk test', 'make -j4 -i test');

it('a command with a mask from the list is named, whatever space surrounds it (3000 cases, seed 30)', () => {
  const masked = fc.oneof(
    fc.tuple(prefix, tool, quotedWord, tail).map((parts) => parts.join('')),
    fc.tuple(lead, tool, quotedWord).map((parts) => parts.join('')),
    made,
  );
  fc.assert(fc.property(masked, (command) => {
    expect(maskIn(command), command).not.toBeNull();
  }), { seed: 30, numRuns: 3000 });
});

it('a command whose only mask words sit inside quotes or redirections has none (3000 cases, seed 30)', () => {
  fc.assert(fc.property(fc.tuple(prefix, tool, quotedWord, harmless).map((parts) => parts.join('')), (command) => {
    expect(maskIn(command), command).toBeNull();
  }), { seed: 30, numRuns: 3000 });
});

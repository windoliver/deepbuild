import { expect, it } from 'vitest';
import { maskIn } from '../../../packages/gate/src/index.ts';

const reads = (command: string): string => `maskIn of ${JSON.stringify(command)}`;

it('#3857.f1123c11 a trap whose quoted action exits reads as masked, and one whose action exits nothing reads null', () => {
  for (const command of ["trap 'exit 0' EXIT && npm test", 'trap "exit 0" EXIT && npm test']) {
    const mask = maskIn(command);
    expect(mask, `${reads(command)} is not null`).not.toBeNull();
    expect(mask, `${reads(command)} starts with "trap"`).toMatch(/^trap/);
  }
  const harmless = "trap 'rm -rf tmp' EXIT && npm test";
  expect(maskIn(harmless), `${reads(harmless)} is null`).toBeNull();
});

it('#3857.686a6bd3 make -i or -k masks wherever the letter stands in a cluster of short flags', () => {
  for (const command of ['make -is test', 'make -ij4 test', 'make -ks test']) {
    const mask = maskIn(command);
    expect(mask, `${reads(command)} is not null`).not.toBeNull();
    expect(mask, `${reads(command)} starts with "make -"`).toMatch(/^make -/);
  }
  expect(maskIn('make -si test'), `${reads('make -si test')} is "make -si"`).toBe('make -si');
});

it('#3857.da4a58d8 a backslash at a line\'s end carries one command onto the next line', () => {
  const carried = 'npm test \\\n  --reporter=json';
  const carriedMask = 'npm test \\\n|| true';
  const twoLines = 'npm test\necho done';
  expect(maskIn(carried), `${reads(carried)} is null`).toBeNull();
  expect(maskIn(carriedMask), `${reads(carriedMask)} is "|| true"`).toBe('|| true');
  expect(maskIn(twoLines), `${reads(twoLines)} is "; echo"`).toBe('; echo');
});

it('#3857.67a0eb14 forms outside the three keep the reading they have today', () => {
  const masked: [string, string][] = [
    ['npm test || true', '|| true'],
    ['trap exit EXIT && npm test', 'trap exit'],
    ['make -si test', 'make -si'],
    ['make -k test', 'make -k'],
    ['vitest run; echo done', '; echo'],
  ];
  for (const [command, mask] of masked) expect(maskIn(command), `${reads(command)} is ${JSON.stringify(mask)}`).toBe(mask);
  for (const command of ['npm test', 'make -j4 test', 'make -C kit test', 'make -s test']) {
    expect(maskIn(command), `${reads(command)} is null`).toBeNull();
  }
});

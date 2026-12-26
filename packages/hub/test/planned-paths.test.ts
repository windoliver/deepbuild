import { describe, expect, it } from 'vitest';
import { plannedIn } from '../src/issue-body.js';
import { sharedWith } from '../src/planned-paths.js';

const body = (line: string): string => `The shop keeps its totals.\r\n\r\n${line}\r\n\r\n### Acceptance criteria\r\n- [ ] the totals are kept`;

describe("an issue's planned paths", () => {
  for (const [line, globs] of [
    ['Planned paths: src/cart/**, docs/a.md', ['src/cart/**', 'docs/a.md']],
    ['- Planned paths: `crates/deep-hub/`, `packages/hub/src/*.ts`', ['crates/deep-hub/**', 'packages/hub/src/*.ts']],
    ['**Planned paths:** `docs/My notes.md`, ./src//cart.ts.', ['docs/My notes.md', 'src/cart.ts']],
    ['The `Planned paths:` line is read by code.', []],
  ] as const) it(`are read from "${line}"`, () => expect(plannedIn(body(line))).toEqual(globs));

  for (const line of ['Planned paths:', 'Planned paths: the cart and its tests', 'Planned paths: `src/{cart,totals}.ts`', 'Planned paths: src/a.ts, /etc/hosts', 'Planned paths: `src/a.ts`, test helpers (see #12)']) {
    it(`can't be read from "${line}"`, () => expect(plannedIn(body(line))).toBeUndefined());
  }
});

it('a shared path names the issue that covers it, and whether it planned or changed it', () => {
  const covers = [{ issue: 7, glob: 'src/api/**', changed: false }, { issue: 7, glob: 'src/cart/total.ts', changed: true }];
  expect(sharedWith(['docs/**', 'src/cart/*.ts'], covers)).toEqual({ waits_on: '#7, which covers src/cart/*.ts', why: '#7 changed src/cart/total.ts, and this issue plans src/cart/*.ts' });
  expect(sharedWith(['src/api/*.ts'], covers)?.why).toBe('#7 plans src/api/**, and this issue plans src/api/*.ts');
  expect(sharedWith(['docs/**'], covers)).toBeUndefined();
});

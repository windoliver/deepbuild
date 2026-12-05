import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join, posix } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AC, ACCEPTED, CONTROL, FILES, LINT_TIMEOUT, REPO, canvasLint, probeWorkspace, staticLines } from './helpers.ts';

const asListed = (key: string): string => posix.normalize(key.replace(/\\/g, '/')).replace(/^\.\//, '');

describe(`${AC[1]} deep-text's cache.rs and vertical.rs hold no static the canvas lint names, and accepted.json lists neither`, () => {
  it(`${AC[1]} lint/canvas/accepted.json has no entry for crates/deep-text/src/cache.rs or crates/deep-text/src/vertical.rs`, () => {
    const accepted = JSON.parse(readFileSync(join(REPO, ACCEPTED), 'utf8')) as Record<string, unknown>;
    const listed = Object.keys(accepted).filter((key) => (FILES as readonly string[]).includes(asListed(key)));
    expect(listed, `${ACCEPTED} still lists ${listed.map((key) => `${key}: ${JSON.stringify(accepted[key])}`).join('; ')}`).toEqual([]);
  });

  it(`${AC[1]} with no accepted entry for them, scripts/canvas-lint.mjs names no static item in cache.rs or vertical.rs, while it names a planted static beside them`, () => {
    for (const file of FILES) expect(existsSync(join(REPO, file)), `${file} is in the tree`).toBe(true);
    const root = probeWorkspace();
    try {
      const run = canvasLint(['--root', root]);
      expect(staticLines(run, CONTROL).length, `the lint scans the probe workspace and names its planted static; its output:\n${run.output.slice(-6000)}`).toBeGreaterThan(0);
      const named = FILES.flatMap((file) => staticLines(run, file));
      expect(named, `the canvas lint names a static item in ${FILES.join(' or ')}:\n  ${named.join('\n  ')}`).toEqual([]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, LINT_TIMEOUT);
});

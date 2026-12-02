import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { envWithoutAgentSettings, NODE, removeTempDirs, REPO, runToEnd, shown, tempDir } from './helpers.ts';

afterEach(removeTempDirs);

const AC = '#2137.410fc323';
const CLOSURES = join(REPO, 'scripts/canvas-closures.mjs');
const SCHEMAS = 'packages/contracts/canvas-schemas';
const REGISTRIES = 'packages/contracts/canvas-registries.json';

function rootWithNoSchemaFolder(): string {
  const root = tempDir('closures');
  mkdirSync(join(root, 'packages/contracts'), { recursive: true });
  cpSync(join(REPO, REGISTRIES), join(root, REGISTRIES));
  return root;
}

describe(`${AC} the closure lint is BLOCKED when it finds no schema to read`, () => {
  it(`${AC} canvas-closures.mjs closures --root <a root with no packages/contracts/canvas-schemas folder> prints BLOCKED closures and exits 3, not PASS and 0`, () => {
    const root = rootWithNoSchemaFolder();
    expect(existsSync(join(root, SCHEMAS)), `the root holds no ${SCHEMAS}`).toBe(false);
    const r = runToEnd(NODE, [CLOSURES, 'closures', '--root', root], { env: envWithoutAgentSettings() });
    const lines = r.stdout.split('\n');
    expect(
      { blocked: lines.some((l) => l.startsWith('BLOCKED closures')), pass: lines.some((l) => l.startsWith('PASS closures')), exit: r.code },
      `closures on a root with no schema folder: ${shown(r, root)}`,
    ).toEqual({ blocked: true, pass: false, exit: 3 });
  });
});

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const REPO = fileURLToPath(new URL('../../..', import.meta.url));
const LISTS: string = new URL('../../../scripts/known-lists.mjs', import.meta.url).href;
const { readKnown } = (await import(LISTS)) as { readKnown: (cwd: string) => unknown };
const SUITE = 'tests/acceptance/3863/keys.test.ts › #3863.2f53c694 a star inside a name is refused › #3863.2f53c694';
const RETIRED = [
  `${SUITE} asking src/*.ts is refused with an error that names the key, and no lease is held or recorded`,
  `${SUITE} asking src/a* is refused with an error that names the key, and no lease is held or recorded`,
];

interface Skip { id?: unknown; approval?: unknown; redraft?: unknown }

const testFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : testFiles(path);
    return /\.test\.(ts|mjs|js)$/.test(entry.name) ? [path] : [];
  });

function retiredBySkip(id: string): void {
  const skips = (readKnown(REPO) as { skips?: Skip[] }).skips ?? [];
  const entry = skips.find((skip) => skip.id === id);
  expect(entry, `#4116.3be7044e: a skips entry for ${id}`).toBeDefined();
  expect(typeof entry!.approval === 'string' && entry!.approval.trim().length > 0, `#4116.3be7044e: the skips entry's approval for ${id}: ${JSON.stringify(entry!.approval)}`).toBe(true);
  expect(typeof entry!.redraft, `#4116.3be7044e: the skips entry's redraft for ${id}`).toBe('string');
  const redraft = String(entry!.redraft);
  expect(redraft.startsWith('tests/acceptance/'), `#4116.3be7044e: redraft ${redraft} is under tests/acceptance/`).toBe(true);
  const path = join(REPO, redraft);
  expect(existsSync(path), `#4116.3be7044e: redraft ${redraft} is in the tree`).toBe(true);
  const folder = statSync(path).isDirectory() ? path : join(path, '..');
  const tagged = testFiles(folder).filter((file) => readFileSync(file, 'utf8').includes('#4116.3be7044e'));
  expect(tagged.length, `#4116.3be7044e: test files under ${redraft} naming #4116.3be7044e`).toBeGreaterThan(0);
}

describe('#4116.3be7044e the two #3863.2f53c694 tests are retired by a skips entry pointing at a blind redraft', () => {
  it('#4116.3be7044e the src/*.ts test has a skips entry with an approval whose redraft is a folder in the tree holding tests tagged #4116.3be7044e', () => {
    retiredBySkip(RETIRED[0]!);
  });

  it('#4116.3be7044e the src/a* test has a skips entry with an approval whose redraft is a folder in the tree holding tests tagged #4116.3be7044e', () => {
    retiredBySkip(RETIRED[1]!);
  });
});

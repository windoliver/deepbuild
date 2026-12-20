import { appendFileSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { AC, REPO, copyInto, removeTempRoots, run, tempRoot } from './helpers.ts';

afterEach(removeTempRoots);

const SCRIPT = join(REPO, 'scripts/word-list.mjs');

function copyDocs(): string {
  const root = tempRoot();
  const docs = readdirSync(join(REPO, 'docs')).filter((name) => !['evidence', 'images', 'spikes'].includes(name)).map((name) => `docs/${name}`);
  copyInto(root, ['GLOSSARY.md', 'README.md', 'AGENTS.md', 'contracts', 'packages/contracts', 'crates/deep-app/README.md', 'crates/deep-app/panel-catalog.json', ...docs]);
  return root;
}

function plant(root: string, path: string, line: string): number {
  const text = readFileSync(join(root, path), 'utf8');
  appendFileSync(join(root, path), `${text.endsWith('\n') ? '' : '\n'}\n${line}\n`);
  return readFileSync(join(root, path), 'utf8').split('\n').length - 1;
}

test(`${AC[4]} the word list check passes on this branch's docs`, () => {
  const check = run([SCRIPT, '--root', copyDocs()]);
  expect([check.status, check.fails], check.out).toEqual([0, []]);
});

test(`${AC[4]} surface in a plug-in-facing doc and slot in a person-facing doc each fail the word list check, naming the line`, () => {
  const root = copyDocs();
  const surface = plant(root, 'docs/extension-guide.md', 'Your panel opens as a surface beside the list.');
  const slot = plant(root, 'README.md', 'Each page you open fills the slot beside the list.');
  const check = run([SCRIPT, '--root', root]);
  expect(check.status, check.out).toBe(1);
  expect(check.fails.filter((line) => line.includes(`docs/extension-guide.md:${surface}`) && /\bsurface\b/.test(line)), check.out).toHaveLength(1);
  expect(check.fails.filter((line) => line.includes(`README.md:${slot}`) && /\bslot\b/.test(line)), check.out).toHaveLength(1);
});

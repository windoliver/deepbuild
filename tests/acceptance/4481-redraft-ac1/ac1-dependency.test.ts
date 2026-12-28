import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { listingsOf, type Listings } from '../4481/fixtures/listings.ts';
import { featureFiles, REAL_MODULE, REFERENCE, REFERENCE_MODULE, REPO, runDriver } from '../4481/helpers.ts';
import { ID } from './helpers.ts';

const BASE = 'f3f4f4d75167bfd9df952b93b4e537c35652e7c3';
const PACKAGE = 'packages/checks-command/package.json';

const typescriptInDependencies = (text: string): string[] => {
  const dependencies = (JSON.parse(text) as { dependencies?: Record<string, string> }).dependencies ?? {};
  return 'typescript' in dependencies ? [`${PACKAGE} dependencies hold typescript ${dependencies['typescript']}`] : [];
};

const listedWithoutTypescript = (module: string): Record<string, Listings> =>
  runDriver<{ listings: Record<string, Listings> }>({ mode: 'list', module, blockTypescript: true, entries: featureFiles(), samples: 0 }).listings;

async function referenceListings(): Promise<Record<string, Listings>> {
  const out: Record<string, Listings> = {};
  for (const { file, path } of featureFiles()) out[file] = await listingsOf(REFERENCE, readFileSync(path, 'utf8'), file);
  return out;
}

describe(`${ID} typescript leaves checks-command's runtime dependencies`, () => {
  it(`${ID} ${PACKAGE} has no typescript in its dependencies`, () => {
    expect(typescriptInDependencies(readFileSync(join(REPO, PACKAGE), 'utf8'))).toEqual([]);
  });

  it(`${ID} listSource and focusesTests give the base lister's listings of the feature files in a process where typescript can't be imported`, async () => {
    expect(listedWithoutTypescript(REAL_MODULE)).toEqual(await referenceListings());
  }, 900_000);

  it(`${ID} (planted: the base's package.json and its TypeScript lister) the base's ${PACKAGE} holds typescript, and the base's lister can't list where typescript can't be imported`, () => {
    expect(typescriptInDependencies(execFileSync('git', ['show', `${BASE}:${PACKAGE}`], { cwd: REPO, encoding: 'utf8' }))).toEqual([`${PACKAGE} dependencies hold typescript 5.9.3`]);
    expect(() => listedWithoutTypescript(REFERENCE_MODULE)).toThrow(/typescript is blocked in this process/);
  }, 900_000);
});

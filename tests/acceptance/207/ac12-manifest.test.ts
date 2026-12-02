import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkManifest } from '../../../packages/contracts/src/index.ts';
import { REPO, criterion, show, type JsonObject } from './helpers.ts';

const CRITERION = "A manifest that uses a device class without its access word fails its schema, naming the word; `device:midi@1` passes, and `device:` with no class fails, naming the word, so a schema that leaves the device word out fails the first fixture";
const AC = criterion(12, CRITERION);

const BASE = JSON.parse(readFileSync(join(REPO, 'packages', 'contracts', 'fixtures', 'extension.manifest@1', '01.json'), 'utf8')) as JsonObject;
const WORDS = (BASE['access'] as { words: string[] }).words;
const manifest = (words: string[]): JsonObject => ({ ...BASE, access: { words }, devices: ['midi@1'] });
type Issue = { code?: string; path?: string; actual?: unknown };
const issuesOf = (v: unknown): Issue[] => {
  const r = v as { ok: boolean; issues?: Issue[] };
  return r.ok ? [] : (r.issues ?? []);
};

describe(`${AC} the device access word in a manifest`, () => {
  it(`${AC} a manifest that uses a device class without its access word fails its schema, naming the word`, () => {
    expect(checkManifest(BASE).ok, `the fixture manifest without a device class passes: ${show(checkManifest(BASE))}`).toBe(true);
    const result = checkManifest(manifest(WORDS));
    expect(result.ok, 'the manifest whose bridge sends midi@1, with no device:midi@1 among its access words, fails').toBe(false);
    const issues = issuesOf(result);
    expect(issues.some((i) => i.actual === 'device:midi@1'), `an issue names the word device:midi@1: ${show(issues)}`).toBe(true);
  });

  it(`${AC} device:midi@1 passes`, () => {
    const result = checkManifest(manifest([...WORDS, 'device:midi@1']));
    expect(issuesOf(result).map((i) => `${String(i.code)} at ${String(i.path)}: ${show(i.actual)}`), 'the manifest that uses midi@1 with device:midi@1 passes').toEqual([]);
  });

  it(`${AC} device: with no class fails, naming the word`, () => {
    const issues = issuesOf(checkManifest(manifest([...WORDS, 'device:midi@1', 'device:'])));
    expect(issues.map((i) => i.actual), `the one issue names the word device: (${show(issues)})`).toEqual(['device:']);
  });
});

import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AC2, GEO, LEDGER, REPO, SEED, isObject, kitReply, moduleOf, obj, useShow, useTemp, type JsonValue } from './helpers.ts';

const show = useShow();
const temp = useTemp();

const readLedger = (path: string) => obj(JSON.parse(readFileSync(path, 'utf8')) as JsonValue, path);

describe(`${AC2} node scripts/kit-ledger.mjs passes with geo's row at the tree's digest`, () => {
  it(`${AC2} node scripts/kit-ledger.mjs exits 0 with its PASS line and no FAIL line, none for geo`, () => {
    const r = spawnSync(process.execPath, [join(REPO, 'scripts', 'kit-ledger.mjs')], {
      cwd: REPO,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      // deadline: the script builds deep-show before it reads the ledger; this only turns a hung build into a failure
      timeout: 5_400_000,
      killSignal: 'SIGKILL',
    });
    const out = `${r.stdout ?? ''}${r.stderr ?? ''}`;
    expect(r.error, `node scripts/kit-ledger.mjs ran to its end: ${r.error?.message ?? ''}`).toBeUndefined();
    expect(out, 'no FAIL line for geo').not.toMatch(new RegExp(`FAIL kit ledger: ${GEO}:`));
    expect(out, 'no FAIL line at all').not.toMatch(/FAIL kit ledger:/);
    expect(out, 'not BLOCKED').not.toMatch(/BLOCKED kit ledger:/);
    expect(out, 'its PASS line').toMatch(/^PASS kit ledger: /m);
    expect(r.status, `node scripts/kit-ledger.mjs exits 0: ${out.slice(-3000)}`).toBe(0);
    // deadline: a cold build inside the script; this only turns a hung run into a failure
  }, 5_600_000);

  it(`${AC2} kit-ledger.json's geo row holds the digest the kit reports for geo in this tree, with PASS, and is the record the kit writes for geo`, () => {
    const evidence = join(temp(), 'evidence');
    mkdirSync(evidence);
    const written = join(temp(), 'kit-ledger.json');
    copyFileSync(LEDGER, written);
    const geo = moduleOf(kitReply(show(), evidence, { call: 'kit', modules: [GEO], seed: SEED, ledger: written }, 'the kit over geo'), GEO);
    const row = readLedger(LEDGER)[GEO];
    expect(isObject(row), `kit-ledger.json holds a row for geo: ${JSON.stringify(row ?? null)}`).toBe(true);
    const committed = row as Record<string, JsonValue>;
    expect(committed['digest'], 'geo\'s row is at the tree\'s digest').toBe(geo.digest);
    expect(committed['verdict'], 'geo\'s row records PASS').toBe('PASS');
    const fresh = readLedger(written)[GEO];
    expect(committed, 'geo\'s row is the record the kit writes for geo in this tree').toEqual(fresh);
    // deadline: a kit run over one module in a debug build; this only turns a hung run into a failure
  }, 3_600_000);
});

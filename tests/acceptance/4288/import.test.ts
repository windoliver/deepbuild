import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { AC4, MINUTE, NODE, REPO, baseBytes, blocked, cleanup, grantsIn, makeWorld, plantedFailure, requireCheckout, run, shown, writePlanted } from './helpers.ts';

afterEach(cleanup);

const DRIVER = `const started = Date.now();
const throttle = await import(process.env.DH4288_THROTTLE);
console.log(JSON.stringify({ imported: true, exports: Object.keys(throttle).sort(), ms: Date.now() - started }));
`;

async function importedFromATestProgram(plant?: (copy: string) => void): Promise<void> {
  const w = makeWorld(plant);
  const driver = join(w.dir, 'imports-throttle.mjs');
  writeFileSync(driver, DRIVER);
  const marker = join(w.dir, 'body-ran');
  const throttle = pathToFileURL(join(w.copy, 'scripts', 'throttle.mjs')).href;
  const ran = await run(NODE, [driver, 'build', '--wait', '1', '--', 'sh', '-c', `echo BODY; touch '${marker}'`], { ...w.env, DH4288_THROTTLE: throttle }, w.empty);
  const said = shown(JSON.stringify(ran));
  const line = ran.stdout.split('\n').find((text) => text.startsWith('{"imported"'));
  expect(ran.stdout.split('\n'), `${AC4} import('./throttle.mjs') ran the throttle's command body: the command it was handed printed BODY: ${said}`).not.toContain('BODY');
  expect(grantsIn(w.table), `${AC4} import('./throttle.mjs') asked the test's own table for a grant: ${said}`).toEqual([]);
  expect(line, `${AC4} import('./throttle.mjs') returned to the importing program, which went on to print its line: ${said}`).toBeDefined();
  const { exports } = JSON.parse(line!) as { exports: string[] };
  expect(exports, `${AC4} the imported throttle.mjs gives its importer acquire and release: ${said}`).toEqual(expect.arrayContaining(['acquire', 'release']));
  expect(ran.status, `${AC4} the importing program exits 0 of its own accord: ${said}`).toBe(0);
}

describe(`${AC4} a script another script imports still runs no command body`, () => {
  it(`${AC4} import('./throttle.mjs') from this test returns its exports and neither waits for a grant nor exits`, async () => {
    requireCheckout();
    const exitsBefore = process.exitCode;
    const throttle = await import(pathToFileURL(join(REPO, 'scripts', 'throttle.mjs')).href) as Record<string, unknown>;
    expect(typeof throttle.acquire, `${AC4} the imported throttle.mjs gives this test its acquire`).toBe('function');
    expect(process.exitCode, `${AC4} importing throttle.mjs set no exit code on the test's process`).toBe(exitsBefore);
  }, MINUTE);

  it(`${AC4} a program a test starts with a throttle command line, importing throttle.mjs, gets its exports back, runs no command and takes no grant`, () => importedFromATestProgram(), 2 * MINUTE);

  it(`${AC4} (wrong program) a planted fix that drops the guard runs the body on import and fails`, async () => {
    const right = await plantedFailure(() => importedFromATestProgram());
    if (right) blocked(`the right program fails this criterion itself, so its wrong program proves nothing: ${right.slice(0, 400)}`);
    const base = baseBytes('scripts/throttle.mjs');
    const guard = 'process.argv[1] === fileURLToPath(import.meta.url) && ';
    if (base.split(guard).length !== 3) blocked(`the base's throttle.mjs no longer holds its two guards as ${guard}, so the planted fix can't be made from it`);
    const failure = await plantedFailure(() => importedFromATestProgram((copy) => writePlanted(join(copy, 'scripts', 'throttle.mjs'), base.replaceAll(guard, ''))));
    expect(failure).toMatch(/ran the throttle's command body|asked the test's own table for a grant/);
  }, 4 * MINUTE);
});

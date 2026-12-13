import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const CHECKOUT = join(import.meta.dirname, '..', '..', '..');
const ACCEPTANCE = join(CHECKOUT, 'tests', 'acceptance');

function shippedPacksWithLibrariesOrInterfaces() {
  const root = join(CHECKOUT, 'packs');
  return readdirSync(root).sort().filter((folder) => {
    const file = join(root, folder, 'pack.json');
    if (!existsSync(file)) return false;
    const manifest = JSON.parse(readFileSync(file, 'utf8'));
    return manifest.libs !== undefined || manifest.interfaces !== undefined;
  });
}

function ownFixturesOfLibraries(folder) {
  const manifest = JSON.parse(readFileSync(join(CHECKOUT, 'packs', folder, 'pack.json'), 'utf8'));
  return Object.values(manifest.libs ?? {}).reduce((n, library) => n + (library.fixtures ?? []).length, 0);
}

async function redraftLogicModules() {
  const modules = [];
  for (const folder of readdirSync(ACCEPTANCE).filter((name) => name.startsWith('3529-redraft-')).sort()) {
    const file = join(ACCEPTANCE, folder, 'logic.mjs');
    if (!existsSync(file)) continue;
    const logic = await import(pathToFileURL(file).href);
    if (typeof logic.compileReadings === 'function' && typeof logic.openLogic === 'function' && typeof logic.logicPacks === 'function') modules.push({ folder, logic });
  }
  return modules;
}

test('#5551.0ebbecd1 a 3529-redraft logic module checks every shipped pack with libraries or interfaces through deep-logic, references-1.0.0 included, counts compiles for each, and stops BLOCKED at no fixture of an interface another pack declares', { timeout: 30 * 60_000 }, async (t) => {
  const expected = shippedPacksWithLibrariesOrInterfaces();
  assert.ok(expected.includes('references-1.0.0'), 'packs/references-1.0.0 no longer ships libraries or interfaces, so it is not among the packs whose compiles the redraft must count');
  const modules = await redraftLogicModules();
  assert.ok(modules.length > 0, 'no tests/acceptance/3529-redraft-*/logic.mjs exports compileReadings, openLogic and logicPacks, so no redraft of #3529\'s AC1 tests counts compiles');

  for (const { folder, logic } of modules) {
    const packs = logic.logicPacks();
    const deepLogic = logic.openLogic();
    try {
      const outcome = await logic.compileReadings(deepLogic, packs).then((read) => ({ read }), (error) => ({ error }));
      assert.equal(outcome.error?.message ?? null, null, `tests/acceptance/${folder}/logic.mjs stops before it counts every shipped pack's compiles, so its AC1 tests can read neither PASS nor FAIL`);
      const { checks } = outcome.read;
      t.diagnostic(`${folder}: ${checks.map(({ folder: pack, made, pieces }) => `${pack} ${made} for ${pieces} pieces`).join(', ')}`);
      assert.deepEqual(checks.map((check) => check.folder), expected, `tests/acceptance/${folder}/logic.mjs counts the checks of other packs than every shipped pack with libraries or interfaces`);
      for (const check of checks) assert.ok(Number.isSafeInteger(check.made) && check.made >= 0, `tests/acceptance/${folder}/logic.mjs reads no count of compiles for ${check.folder}: ${check.made}`);
      const references = checks.find((check) => check.folder === 'references-1.0.0');
      const own = ownFixturesOfLibraries('references-1.0.0');
      assert.ok(references.pieces > own, `tests/acceptance/${folder}/logic.mjs counts ${references.pieces} pieces in the check of references-1.0.0, no more than its libraries' own ${own} fixtures: none of the fixtures it runs of interfaces other packs declare`);
    } finally {
      await deepLogic.close();
    }
  }
});

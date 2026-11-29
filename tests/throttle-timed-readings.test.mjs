import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const throttle = fileURLToPath(new URL('../scripts/throttle.mjs', import.meta.url));

function timedUnder(t, load) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'throttle-timed-readings-')));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const home = join(dir, 'home'), table = join(dir, 'table'), readings = join(dir, 'readings.json');
  mkdirSync(home);
  mkdirSync(table);
  writeFileSync(readings, JSON.stringify({ memory: 2 ** 40, load, cores: 1 }));
  const env = { ...process.env, HOME: home, DEEP_THROTTLE_TABLE: table, DEEP_THROTTLE_READINGS: readings, PATH: `${dirname(process.execPath)}:/usr/bin:/bin` };
  for (const key of ['DEEP_THROTTLE', 'DEEP_THROTTLE_RUN', 'NODE_TEST_CONTEXT']) delete env[key];
  return spawnSync(process.execPath, [throttle, 'timed', '--wait', '0.05', '--', 'true'], { env, encoding: 'utf8', timeout: 120_000 });
}

test('on the machine\'s table a top-level timed request still waits for the machine\'s load below its cores; a test\'s own table reads only its readings', async () => {
  const { loadAdmitsTimed } = await import(throttle);
  assert.equal(loadAdmitsTimed(false, null, { load: 12, cores: 12 }), false, 'the machine\'s table admitted timed at a load of its cores');
  assert.equal(loadAdmitsTimed(false, null, { load: 300, cores: 20 }), false, 'the machine\'s table admitted timed at a load over its cores');
  assert.equal(loadAdmitsTimed(false, null, { load: 11.9, cores: 12 }), true);
  assert.equal(loadAdmitsTimed(true, null, { load: 300, cores: 20 }), true, 'a test\'s own table with no readings waited on the machine\'s load');
  assert.equal(loadAdmitsTimed(true, { memory: 2 ** 40, load: 0, cores: 1 }, { load: 300, cores: 20 }), true, 'a test\'s own table waited on the machine\'s load over its readings');
  assert.equal(loadAdmitsTimed(true, { memory: 2 ** 40, load: 500, cores: 1 }, { load: 0, cores: 20 }), false, 'a test\'s own table admitted timed past its readings\' load');
});

test('in a test\'s own table, a top-level timed request waits on the test\'s readings, not the machine\'s load', (t) => {
  const quiet = timedUnder(t, 0);
  assert.equal(quiet.status, 0, `timed should start at once at a read load of 0: ${quiet.stdout}${quiet.stderr}`);
  const loaded = timedUnder(t, 500);
  assert.equal(loaded.status, 3, `timed should wait past its bound at a read load of 500 on 1 core: ${loaded.stdout}${loaded.stderr}`);
  assert.match(loaded.stdout, /INCONCLUSIVE no grant: no timed grant came within 0.05 min/);
});

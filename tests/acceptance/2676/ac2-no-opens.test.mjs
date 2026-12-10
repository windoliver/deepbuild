import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { copyHome, plant, READ_MS, removeHome, seedThirtyDayHome, SETTLE_MS, sleep, startHub, unbuiltReason } from './idle-hub.mjs';

let seed;
const blocked = unbuiltReason();

before(async () => { if (!blocked) seed = await seedThirtyDayHome(); });
after(() => { if (seed) removeHome(seed); });

async function opensOverTheReading(imports) {
  const home = copyHome(seed);
  const log = join(home, 'opens.jsonl');
  writeFileSync(log, '');
  const running = await startHub(home, [plant('opens-counter'), ...imports], { DEEP_2676_OPENS: log });
  try {
    await sleep(SETTLE_MS);
    const from = Date.now();
    await sleep(READ_MS);
    const to = Date.now();
    return readFileSync(log, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line)).filter((entry) => entry.at >= from && entry.at <= to);
  } finally {
    await running.stop();
    removeHome(home);
  }
}

const named = (entries) => [...new Set(entries.map((entry) => `${entry.what} ${entry.target}`))];

test('over 60 s idle the hub and its children open no file and start no process', { timeout: 300_000 }, async (t) => {
  if (blocked) return t.skip(blocked);
  assert.deepEqual(named(await opensOverTheReading([])), []);
});

test('a planted hub that reads one settings file each second fails naming the file', { timeout: 300_000 }, async (t) => {
  if (blocked) return t.skip(blocked);
  const opened = named(await opensOverTheReading([plant('reads-settings-each-second')]));
  assert.ok(opened.some((line) => line.endsWith(join('.deepbuild', 'config.json'))), opened.join('\n'));
});

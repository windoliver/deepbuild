import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { GOLDEN, envFor, pair, run } from './helpers.mjs';

const cleanups = [];
const fixture = await pair({ after: (f) => cleanups.push(f) });
try {
  mkdirSync(GOLDEN, { recursive: true });
  const deep = await run([], envFor(fixture.homes.older));
  const status = await run(['status', '--json'], envFor(fixture.homes.newer));
  if (deep.code !== 3 || status.code !== 3) throw Error(`the base did not read the list from the database: ${deep.code} ${status.code}\n${deep.stderr}\n${status.stderr}`);
  writeFileSync(join(GOLDEN, 'deep-older.txt'), deep.stdout);
  writeFileSync(join(GOLDEN, 'status-newer.json'), status.stdout);
  console.log(`events: ${JSON.stringify(fixture.events)}`);
} finally {
  for (const f of cleanups) f();
}

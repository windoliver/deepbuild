import { homedir } from 'node:os';
import { join } from 'node:path';

const kits = { v4: join(homedir(), 'runs/kit/v4/run.mjs'), v5: join(import.meta.dirname, '../tests/kit-v5/kit/run.mjs') };
const runs = await Promise.all(Object.values(kits).map(async (file) => new (await import(file)).Run('kit-look', { session: 'a look' }, '0', '0')));
const seen = new Map();
for (const end = Date.now() + 90_000; Date.now() < end; await new Promise((done) => setTimeout(done, 250))) {
  const says = runs.map((run, at) => `${Object.keys(kits)[at]}: ${run.bayRecords().join(', ') || 'no reason to refuse'}`).join(' | ');
  seen.set(says, (seen.get(says) ?? 0) + 1);
}
for (const [says, times] of seen) console.log(`${times} looks at the real bays, ${says}`);

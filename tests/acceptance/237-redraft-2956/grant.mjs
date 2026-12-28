import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openLeases } from '../../../packages/leases/dist/index.js';
import { openRecord } from '../../../packages/record/dist/index.js';

const [, , count, plant] = process.argv;
const T0 = 1_760_013_451_000;
const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
let counter = 0n;
const ulid = () => {
  let s = '';
  let value = (BigInt(T0) << 80n) | counter++;
  for (let i = 0; i < 26; i++) {
    s = CROCKFORD[Number(value & 31n)] + s;
    value >>= 5n;
  }
  return s;
};
const spin = (ms) => {
  const until = performance.now() + ms;
  while (performance.now() < until);
};
const at = (ms, p) => ms[Math.ceil(ms.length * p) - 1];

const root = mkdtempSync(join(tmpdir(), 'dh237r-'));
try {
  const record = await openRecord({ path: join(root, 'record.db'), now: () => T0 });
  const table = await openLeases({ record, now: () => T0, cores: 4 });
  await table.declare('env-local', { name: 'port', match: 'exact', cap: 1000, cooldown: 0, cost: 0 });
  const grant = async (n) => {
    const port = { host: 'local', kind: 'port', key: String(3000 + n) };
    const t0 = performance.now();
    if (plant === 'slow-grant') spin(100);
    const result = await table.lease({ holder: `session:${ulid()}` }, port, 'exclusive');
    const ms = performance.now() - t0;
    if (result.status !== 'granted') throw Error(`port ${port.key}, free, must be granted: ${JSON.stringify(result)}`);
    return ms;
  };
  for (let n = 0; n < 10; n++) await grant(n);
  const times = [];
  for (let n = 10; n < 10 + Number(count); n++) times.push(await grant(n));
  times.sort((a, b) => a - b);
  console.log(JSON.stringify({ grants: times.length, p50Ms: at(times, 0.5), p95Ms: at(times, 0.95), maxMs: times.at(-1) }));
  await record.close();
} finally {
  rmSync(root, { recursive: true, force: true });
}

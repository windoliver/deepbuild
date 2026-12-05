import { mkdtempSync, rmSync } from 'node:fs';
import { availableParallelism, cpus, loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fingerprint, idleMark, idleSince, judgeLimit, references } from '../../../scripts/benchmark.mjs';
import { openLeases } from '../../../packages/leases/dist/index.js';
import { openRecord } from '../../../packages/record/dist/index.js';

const which = process.argv[2];
const LIMITS = { grant: 50, ask: 1 };
if (!Object.hasOwn(LIMITS, which)) throw Error(`budget.mjs takes grant or ask, got ${which}`);
const limit = LIMITS[which];
const RUN_MS = 300;
const BATCH = 50;
const HELD = 1000;
const T0 = 1_760_013_451_000;
const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
let counter = 0n;
const ulidAt = (ms) => {
  let s = '';
  let value = (BigInt(ms) << 80n) | counter++;
  for (let i = 0; i < 26; i++) {
    s = CROCKFORD[Number(value & 31n)] + s;
    value >>= 5n;
  }
  return s;
};
const mean = (xs) => xs.reduce((sum, x) => sum + x, 0) / xs.length;

const root = mkdtempSync(join(tmpdir(), 'deep-3218-redraft-'));
try {
  const record = await openRecord({ path: join(root, 'record.db'), now: () => T0 });
  const table = await openLeases({ record, now: () => T0, cores: 4096 });
  await table.declare('redraft', { name: 'redraft.pa', match: 'pool(100000)', cap: 100_000, cooldown: 0, cost: 0 });
  await table.declare('redraft', { name: 'redraft.pb', match: 'pool(2500)', cap: 100_000, cooldown: 0, cost: 0 });
  await table.declare('redraft', { name: 'redraft.pc', match: 'pool(1000000)', cap: 100_000, cooldown: 0, cost: 0 });
  await table.declare('redraft', { name: 'redraft.port', match: 'exact', cap: 100_000, cooldown: 0, cost: 0 });
  const slot = { host: 'local', kind: 'cpu.slot', key: 'slot' };
  const pa = { host: 'local', kind: 'redraft.pa', key: 'pa' };
  const pb = { host: 'local', kind: 'redraft.pb', key: 'pb' };
  const pc = { host: 'local', kind: 'redraft.pc', key: 'pc' };
  const port = (key) => ({ host: 'local', kind: 'redraft.port', key });
  const count = async () => (await table.leases()).length;

  for (let n = 0; n < HELD / 4; n++) {
    const held = await table.ask({ holder: `session:${ulidAt(T0)}` }, [
      { resource: slot, mode: 'exclusive' }, { resource: pa, mode: 'exclusive', units: 10 },
      { resource: pb, mode: 'exclusive', units: 10 }, { resource: port(`held-${n}`), mode: 'exclusive' },
    ]);
    if (held.status !== 'granted') throw Error(`the held ask ${n + 1} of four resources is granted: ${JSON.stringify(held)}`);
  }
  if ((await count()) !== HELD) throw Error(`the ${HELD} leases are held before any timed call: ${await count()} are`);

  const ended = async (holders) => {
    for (const holder of holders) {
      const session = holder.slice('session:'.length);
      await record.append({ writer: 'hook', actor: 'you', scope: 'you', session, agent: 'claude-code' }, { v: 1, id: ulidAt(T0), kind: 'session.end', subject: holder, ts: T0, data: { reason: 'prompt_input_exit' } });
    }
    await table.tick();
    const left = await count();
    if (left !== HELD) throw Error(`the ${holders.length} ended holders' leases are released, leaving the ${HELD} held: ${left} are held`);
  };
  const timed = async (call) => {
    const at = performance.now();
    const result = await call();
    return { result, ms: performance.now() - at };
  };

  let serial = 0;
  const grantBatch = async (times) => {
    const holders = [];
    for (let n = 0; n < BATCH; n++) {
      const holder = `session:${ulidAt(T0)}`;
      const { result, ms } = await timed(() => table.lease({ holder }, pc, 'exclusive', 3));
      if (result.status !== 'granted' || result.lease.units !== 3) throw Error(`a lease of 3 units on redraft.pc, which has room, is granted with its 3 units: ${JSON.stringify(result)}`);
      times.granted.push(ms);
      holders.push(holder);
    }
    await ended(holders);
  };
  const askBatch = async (times) => {
    const holders = [];
    for (let n = 0; n < BATCH; n++) {
      const holder = `session:${ulidAt(T0)}`;
      serial += 1;
      if (n % 2 === 0) {
        const { result, ms } = await timed(() => table.ask({ holder }, [
          { resource: slot, mode: 'exclusive' }, { resource: pa, mode: 'exclusive', units: 5 },
          { resource: port(`granted-${serial}`), mode: 'exclusive' }, { resource: pc, mode: 'exclusive', units: 2 },
        ]));
        if (result.status !== 'granted' || result.leases.length !== 4) throw Error(`an ask for four resources, each with room, is granted whole: ${JSON.stringify(result)}`);
        times.granted.push(ms);
        holders.push(holder);
      } else {
        const { result, ms } = await timed(() => table.ask({ holder }, [
          { resource: slot, mode: 'exclusive' }, { resource: pa, mode: 'exclusive', units: 5 },
          { resource: port(`refused-${serial}`), mode: 'exclusive' }, { resource: pb, mode: 'exclusive', units: 1 },
        ]));
        if (result.status !== 'refused' || result.resource?.kind !== 'redraft.pb') throw Error(`an ask for four resources whose fourth, redraft.pb, is full is refused naming redraft.pb: ${JSON.stringify(result)}`);
        times.refused.push(ms);
      }
    }
    await ended(holders);
  };

  const batch = which === 'grant' ? grantBatch : askBatch;
  const once = async () => {
    const times = { granted: [], refused: [] };
    const start = loadavg()[0];
    const mark = idleMark();
    const began = performance.now();
    do {
      await batch(times);
    } while (performance.now() - began < RUN_MS);
    const idle = idleSince(mark);
    const end = loadavg()[0];
    const kinds = which === 'grant' ? [times.granted] : [times.granted, times.refused];
    const means = kinds.map(mean);
    return { value: Math.max(...means), means, idle, load: { start, end }, decided: kinds.reduce((n, xs) => n + xs.length, 0), slowest: Math.max(...kinds.flat()), wallMs: performance.now() - began };
  };

  await once();
  const taken = [];
  for (let k = 0; k < 5; k++) taken.push(await once());
  await record.close();

  const machine = fingerprint();
  const reference = references.some((r) => r.model === machine.model && r.chip === machine.chip && r.memoryBytes === machine.memoryBytes);
  const fit = reference && machine.power === 'ac' && machine.lowPowerMode === false && machine.thermalState === 'nominal' && Boolean(machine.macosBuild);
  const runs = taken.map((run) => run.value);
  const loads = taken.map((run) => run.load);
  const idle = taken.map((run) => run.idle);
  const verdict = judgeLimit({ limit, runs, fingerprint: machine, loads, idle });
  console.log(JSON.stringify({
    which, limit, runs, idle, loads, cores: Math.max(cpus().length, availableParallelism()), fit, machine,
    verdict: { status: verdict.status, reason: verdict.reason ?? null, margin: verdict.margin ?? null },
    means: taken.map((run) => run.means), decided: taken.map((run) => run.decided), slowest: taken.map((run) => run.slowest), wallMs: taken.map((run) => run.wallMs),
  }));
} finally {
  rmSync(root, { recursive: true, force: true });
}

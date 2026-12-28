import { describe, it } from 'vitest';
import { DOC, REQUEST_BYTES, RESULT_BYTES, TIMEOUT, assemble, binOf, none, physics, prebuildPhysics, useBuilds, useTemp, type Program } from '../213/helpers.ts';
import { I32_PER_RESULT, SERVICE, bytesOf, firstDifferingByte, hitCount, querySyncCall, resultsFrom, resultsIn, runLogic, syncAndCastParams } from '../3979/helpers.ts';
import { CRITERION, ITEMS, QUERIES, levelRays, levelScene, levelWorld } from '../5179/helpers.ts';

const ID = CRITERION;
useBuilds(['show']);
prebuildPhysics();
const temp = useTemp();

const ASK = 5;
const STATE = 2 * ASK;
const STEPS = ASK + 3;
const CAST_SHARE = QUERIES / ITEMS.length;
const PAGE = 65_536;

const rayOfByte = (at: number): string => (at < 0 ? 'none' : `ray ${Math.floor(at / RESULT_BYTES)}, byte ${at % RESULT_BYTES}`);
const hexData = (b: Buffer): string => Array.from(b, (x) => `\\${x.toString(16).padStart(2, '0')}`).join('');
const pageAbove = (at: number): number => Math.ceil(at / PAGE) * PAGE;

function syncAllCastShare(requests: Buffer[], from: number, count: number, ask: number): Program {
  const n = requests.length;
  const w = 4096;
  const castAt = w + n * RESULT_BYTES;
  const s = pageAbove(castAt + count * RESULT_BYTES);
  const castResults = s + 16 + REQUEST_BYTES * count;
  const r = pageAbove(castResults + count * RESULT_BYTES);
  const pages = pageAbove(r + n * REQUEST_BYTES) / PAGE;
  return assemble(`sync_all_${n}_cast_${from}_${count}_${ask}`, `
(module
  (import "${SERVICE}" "query" (func $query (param i32 i32)))
  (memory (export "memory") ${pages} ${pages})
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${w}))
  (global (export "services_at") i32 (i32.const ${s}))
  (data (i32.const ${r}) "${hexData(Buffer.concat(requests))}")
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64) (local $i i32)
    (memory.copy (i32.const ${castAt}) (i32.const ${castResults}) (i32.const ${count * RESULT_BYTES}))
    (if (i64.eq (local.get $k) (i64.const ${ask}))
      (then
        (block $done (loop $each
          (br_if $done (i32.ge_u (local.get $i) (i32.const ${n})))
          (call $query
            (i32.add (i32.const ${r}) (i32.mul (local.get $i) (i32.const ${REQUEST_BYTES})))
            (i32.add (i32.const ${w}) (i32.mul (local.get $i) (i32.const ${RESULT_BYTES}))))
          (local.set $i (i32.add (local.get $i) (i32.const 1)))
          (br $each)))
        (memory.copy (i32.const ${s + 8}) (i32.const ${r + from * REQUEST_BYTES}) (i32.const ${count * REQUEST_BYTES}))
        (i32.store (i32.const ${s}) (i32.const ${count})))
      (else (i32.store (i32.const ${s}) (i32.const 0))))))`);
}

describe(`${ID} physics.query_sync@1's answers to the two items' 500 rays on the 2,000-shape level keep physics.cast@1's hits byte for byte`, () => {
  it(`${ID} two concurrent items on 2 threads each asking the level's 500 horizontal rays synchronously in step ${ASK} hold the bytes physics.cast@1 answers those rays of step ${ASK} with, ${CAST_SHARE} asked by each item within its 256 cap, and deep-physics' query_sync of the level as world step ${STATE} left it`, () => {
    const bin = binOf('show');
    const evidence = temp();
    const requests = levelRays();
    const writes = { sync: { type: 'i32', count: QUERIES * I32_PER_RESULT }, cast: { type: 'i32', count: CAST_SHARE * I32_PER_RESULT } };
    const params = syncAndCastParams(QUERIES, CAST_SHARE, { writes, budget: { fuel: 4_000_000 } });
    const scene = levelScene(evidence, Object.fromEntries(ITEMS.map((id, i) => [id, { program: syncAllCastShare(requests, i * CAST_SHARE, CAST_SHARE, ASK), params }])));
    const what = 'the two level askers';
    const { reply, steps } = runLogic(bin, evidence, DOC(52), scene, STEPS, what, { threads: 2, itemOrder: 'concurrent' });

    const fails: string[] = [];
    const traps = reply['traps'] ?? [];
    if (!Array.isArray(traps) || traps.length > 0) fails.push(`${what}: an item trapped: ${JSON.stringify(traps)}`);

    const [answered] = physics([querySyncCall(levelWorld(), STATE, requests)]);
    const direct = resultsFrom(answered, QUERIES, `deep-physics' query_sync of the level at world step ${STATE}`);

    const cast = Buffer.concat(ITEMS.map((id) => bytesOf(steps[ASK + 1]!, `${id}.cast`, what)));
    const results = resultsIn(cast);
    if (results.length !== QUERIES) fails.push(`physics.cast@1 answered ${results.length} of the ${QUERIES} rays`);
    results.forEach((r, i) => { if (hitCount(r) < 1) fails.push(`physics.cast@1's ray ${i} holds no hit inside four walls`); });
    if (!results.some((r) => hitCount(r) > 1)) fails.push('no ray of physics.cast@1\'s answers holds more than one hit, so its hits past the nearest are never compared');

    for (const id of ITEMS) {
      const before = bytesOf(steps[ASK - 1]!, `${id}.sync`, what);
      const sync = bytesOf(steps[ASK]!, `${id}.sync`, what);
      if (before.some((x) => x !== 0)) fails.push(`${id}: step ${ASK - 1} already holds synchronous results, before any query was asked`);
      const atCast = firstDifferingByte(sync, cast);
      if (atCast >= 0) fails.push(`${id}: step ${ASK}'s synchronous results differ from physics.cast@1's answers to the same rays of step ${ASK} first at ${rayOfByte(atCast)}`);
      const atDirect = firstDifferingByte(sync, direct);
      if (atDirect >= 0) fails.push(`${id}: step ${ASK}'s synchronous results differ from deep-physics' query_sync of the level at world step ${STATE} first at ${rayOfByte(atDirect)}`);
    }
    none(fails, 'the two items\' synchronous results against physics.cast@1\'s');
  }, TIMEOUT);
});

import { Worker } from 'node:worker_threads';
import { expect, it } from 'vitest';
import { listenOnlyToYou } from '../../../packages/hub/src/local-socket.ts';
import { closed, nextTurn, ownDirectory, serverAnswering } from './helpers.ts';

const AC = '#4404.2de2973e';
const HANDOVERS = 500;
const ATTEMPTS = 0, CONNECTED = 1, ENOENT = 2, STOP = 4;

it(`${AC} across ${HANDOVERS} rapid handovers of path, a concurrent probe loop connecting to path never observes ENOENT`, async () => {
  const own = ownDirectory();
  const counts = new Int32Array(new SharedArrayBuffer(5 * Int32Array.BYTES_PER_ELEMENT));
  const read = (index: number): number => Atomics.load(counts, index);
  let current = serverAnswering('0');
  await listenOnlyToYou(current, own.path);
  const probes = new Worker(new URL('./probe.mjs', import.meta.url), { workerData: { path: own.path, shared: counts.buffer, lanes: 8 } });
  const ended = new Promise<void>((resolve) => { probes.once('exit', () => resolve()); });
  try {
    while (read(CONNECTED) === 0 && read(ENOENT) === 0) await nextTurn();
    for (let handover = 1; handover <= HANDOVERS; handover += 1) {
      const before = read(ATTEMPTS);
      const next = serverAnswering(String(handover));
      await listenOnlyToYou(next, own.path);
      const departing = current;
      current = next;
      await closed(departing);
      while (read(ATTEMPTS) === before) await nextTurn();
    }
  } finally {
    Atomics.store(counts, STOP, 1);
    await ended;
    await closed(current);
    own.remove();
  }
  expect(read(ATTEMPTS), `the probe loop connected at least once per handover`).toBeGreaterThanOrEqual(HANDOVERS);
  expect(read(CONNECTED), 'probes reached a listening server').toBeGreaterThan(0);
  expect(read(ENOENT), `probes that observed ENOENT, of ${read(ATTEMPTS)} across ${HANDOVERS} handovers`).toBe(0);
}, 300_000);

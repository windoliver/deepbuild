import { connect } from 'node:net';
import { workerData } from 'node:worker_threads';

const { path, shared, lanes } = workerData;
const counts = new Int32Array(shared);
const ATTEMPTS = 0, CONNECTED = 1, ENOENT = 2, OTHER = 3, STOP = 4;

function probe() {
  if (Atomics.load(counts, STOP)) return;
  const client = connect(path);
  Atomics.add(counts, ATTEMPTS, 1);
  client.once('connect', () => {
    Atomics.add(counts, CONNECTED, 1);
    client.destroy();
    setImmediate(probe);
  });
  client.once('error', (error) => {
    Atomics.add(counts, error.code === 'ENOENT' ? ENOENT : OTHER, 1);
    setImmediate(probe);
  });
}

for (let lane = 0; lane < lanes; lane += 1) probe();

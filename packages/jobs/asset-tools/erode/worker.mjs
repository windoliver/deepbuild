import { parentPort, workerData } from 'node:worker_threads';
import { tasks, views } from './tasks.mjs';

const run = tasks(workerData.grid, views(workerData.shared));
parentPort.on('message', ({ id, task, args }) => {
  const result = run[task](args);
  const transfer = result && typeof result === 'object' ? [result.cells.buffer, result.amounts.buffer] : [];
  parentPort.postMessage({ id, result }, transfer);
});

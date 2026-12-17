import { parentPort, workerData } from 'node:worker_threads';
import { caller, compiled } from './logic.mjs';

const call = caller(compiled(workerData.copy));
const opened = call(workerData.opening);
parentPort.on('message', (ask) => parentPort.postMessage(opened.ok ? call({ call: 'episodes', ...ask }) : opened));

import timers from 'node:timers';
import { syncBuiltinESMExports } from 'node:module';

const STOPPED_FROM_MS = 250;
const { setTimeout: startTimer } = timers;
const neverFires = () => startTimer(() => undefined, 2 ** 31 - 1).unref();

function stoppedTimeout(callback, ms, ...rest) {
  return Number(ms) >= STOPPED_FROM_MS ? neverFires() : startTimer(callback, ms, ...rest);
}
function stoppedInterval() {
  return neverFires();
}

globalThis.setTimeout = timers.setTimeout = stoppedTimeout;
globalThis.setInterval = timers.setInterval = stoppedInterval;
syncBuiltinESMExports();

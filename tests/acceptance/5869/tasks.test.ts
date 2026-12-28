import { describe, expect, it } from 'vitest';
import { TIMEOUT, none, show, useCleanup, type JsonObject } from '../549/helpers.ts';
import { runAsync } from '../309/helpers.ts';
import { useRelayBins } from '../281/helpers.ts';
import { AC, lastLineOf, taskOf, useReleaseRelay } from './helpers.ts';

const release = useReleaseRelay();
const debug = useRelayBins();
useCleanup();

const READING = ['cpu_us_per_frame', 'forward_ms', 'memory_kib_per_waiting_connection', 'closed'] as const;
const LOADS = ['0', '896', '8064'] as const;

async function lineOf(argv: string[], what: string): Promise<JsonObject> {
  const r = await runAsync(argv, { timeoutMs: 1_200_000 });
  const line = lastLineOf(r.stdout, `${what} (exit ${String(r.status)}; stderr: ${r.stderr.slice(-800)})`);
  console.log(`${what}: ${show(line)}`);
  return line;
}
const noReading = (line: JsonObject): string[] => READING.filter((k) => typeof line[k] === 'number').map((k) => `the line still reads ${k}: ${show(line[k])}`);

describe(`${AC[8]} what a load task's line may be`, () => {
  it(`${AC[8]} each load task's last line holds the four fields, with no connection closed, from a release build with its load beside it`, async () => {
    const f: string[] = [];
    for (const waiting of LOADS) {
      const { id, command } = taskOf(waiting);
      const line = await lineOf(command, id);
      const numbers = waiting === '0' ? READING.filter((k) => k !== 'memory_kib_per_waiting_connection') : READING;
      for (const k of numbers) if (typeof line[k] !== 'number' || !Number.isFinite(line[k])) f.push(`${id}: ${k} is ${show(line[k])}, not a number; its line: ${show(line, 600)}`);
      if (line['closed'] !== 0) f.push(`${id}: closed is ${show(line['closed'])}, not 0`);
      if (line['waiting'] !== Number(waiting)) f.push(`${id}: waiting is ${show(line['waiting'])}, not ${waiting}`);
      if (line['profile'] !== 'release') f.push(`${id}: profile is ${show(line['profile'])}, not release`);
      if (typeof line['load'] !== 'number') f.push(`${id}: load is ${show(line['load'])}, not a number beside its reading`);
    }
    none(f, "the load tasks' readings");
  }, TIMEOUT);

  it(`${AC[8]} (planted) a load task handed a debug build of the relay refuses the reading, naming the profile`, async () => {
    const { id, command } = taskOf('0');
    const line = await lineOf([...command, '--relay', debug('deep-relay')], `${id} on a debug relay`);
    none(noReading(line), `${id} on a debug relay`);
    expect({ status: line['status'], profile: line['profile'] }, `${id} on a debug relay: ${show(line)}`).toEqual({ status: 'INVALID', profile: 'debug' });
    expect(String(line['reason']), `${id} on a debug relay names the profile`).toMatch(/\bdebug\b/);
  }, TIMEOUT);

  it(`${AC[8]} (planted) on a machine whose open-file limit can't hold 8,064 waiting connections, the task reads INCONCLUSIVE, naming the limit`, async () => {
    const { id, command } = taskOf('8064');
    const line = await lineOf(['/bin/sh', '-c', 'ulimit -n 1024; exec "$0" "$@"', ...command, '--relay', release()], `${id} under ulimit -n 1024`);
    none(noReading(line), `${id} under ulimit -n 1024`);
    expect(line['status'], `${id} under ulimit -n 1024: ${show(line)}`).toBe('INCONCLUSIVE');
    expect(String(line['reason']), `${id} under ulimit -n 1024 names the limit`).toMatch(/\b1,?024\b/);
  }, TIMEOUT);
});

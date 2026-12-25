import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { idleMark, idleSince } from '../../../scripts/benchmark.mjs';

interface Throttle { gpuMark: () => unknown; gpuOthersSince: (mark: unknown) => { share?: number; unread?: string } }
const { gpuMark, gpuOthersSince } = (await import(new URL('../../../scripts/throttle.mjs', import.meta.url).href)) as Throttle;
const { bin, args, input } = JSON.parse(readFileSync(process.argv[2]!, 'utf8')) as { bin: string; args: string[]; input: string };
const idle = idleMark(); const gpu = gpuMark();
const run = spawnSync(bin, args, { input, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 6_000_000, killSignal: 'SIGKILL' });
process.stdout.write(`${JSON.stringify({ answer: run.stdout, idle: idleSince(idle), others: gpuOthersSince(gpu) })}\n`);
if (run.status !== 0) { process.stderr.write(run.stderr.slice(-3000)); process.exit(1); }

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { deadPid, deepShow, endOf, LeaseFileWatch, leaseFileIn, startKit, stopKit, straceWorks, tempDir, tookTheFile, traceShows, writeLeaseFile } from './helpers.ts';

const execedPid = (trace: string): number | undefined => {
  try { return Number(readFileSync(trace, 'utf8').match(/^(\d+)\s+execve\(/m)?.[1]) || undefined; } catch { return undefined; }
};

describe('#3929 AC1 two kits waiting on a killed holder\'s lease file never both hold it', () => {
  it('planted twin: one kit waiting on a lease file that names a killed holder takes it, names itself in it, and says its lease was the file', async () => {
    const bin = await deepShow();
    const home = tempDir();
    writeLeaseFile(home, String(deadPid()));
    const watch = new LeaseFileWatch(leaseFileIn(home));
    const kit = startKit(bin, home);
    const end = await endOf(kit, 300_000);
    watch.stop();
    stopKit(kit);
    expect(end?.lease, `the kit's reply lease; stdout ${end?.stdout.slice(0, 600)}; stderr ${end?.stderr.slice(-800)}`).toEqual({ gpu: true, from: 'file' });
    expect(watch.named(kit.group), `the lease file named the kit (PID ${kit.group}); it held ${JSON.stringify(watch.seen.map((s) => s.pid))}`).toBe(true);
  }, 600_000);

  it('a second kit that read the killed holder\'s PID before the first took the file does not take it while the first, named in it, still runs', async () => {
    expect(straceWorks(), 'strace sets the two waiters\' schedule here').toBeNull();
    const bin = await deepShow();
    const home = tempDir();
    const traces = tempDir();
    const [lateTrace, firstTrace] = [join(traces, 'late'), join(traces, 'first')];
    writeLeaseFile(home, String(deadPid()));
    const watch = new LeaseFileWatch(leaseFileIn(home));
    const late = startKit(bin, home, ['strace', '-f', '-qq', '-o', lateTrace, '-e', 'trace=execve,kill', '-e', 'inject=kill:delay_enter=45000000']);
    await traceShows(lateTrace, /^\d+\s+kill\(/m, 120_000, late.done);
    const first = startKit(bin, home, ['strace', '-f', '-qq', '-o', firstTrace, '-e', 'trace=execve,linkat', '-e', 'inject=linkat:delay_exit=300000000:when=2']);
    const lateEnd = await endOf(late, 300_000);
    const [latePid, firstPid] = [execedPid(lateTrace), execedPid(firstTrace)];
    const firstEnded = first.endedAt();
    watch.stop();
    stopKit(first);
    stopKit(late);
    const lateTookAt = tookTheFile(lateEnd?.lease) ? lateEnd!.at : undefined;
    const bothHeld = lateTookAt !== undefined && watch.named(firstPid, lateTookAt) && (firstEnded ?? Infinity) > lateTookAt;
    expect(bothHeld, `the second kit (PID ${latePid}) answered ${JSON.stringify(lateEnd?.lease)} at ${lateTookAt} while the first (PID ${firstPid}), which the lease file had named, still ran (ended ${firstEnded ?? 'never'}); the file held ${JSON.stringify(watch.seen)}`).toBe(false);
  }, 900_000);
});

import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const AC = '#4579.0bc879cc';
const CHECKOUT = fileURLToPath(new URL('../../../', import.meta.url));
const ROUTE = fileURLToPath(new URL('./route-store.mjs', import.meta.url));
const OBSERVED = fileURLToPath(new URL('./observed-store.mjs', import.meta.url));
const EIGHT_MB = 8_000_000;
const CHUNK = 65_536;

interface Sink { run: unknown; writes: number[]; status?: string; writtenSha256?: string; expectedSha256?: string; evidenceSha256?: string; storedSha256?: string }
interface Report { inputsAtOpen: { size: number; sha256: string }[]; sinks: Sink[] }

function runRedact8mbThroughObservedStore(): { status: number | null; said: string; report: Report | null } {
  const scratch = mkdtempSync(join(tmpdir(), 'ac4579-bench-'));
  const benchTmp = mkdtempSync(join(scratch, 'tmp-'));
  const reportFile = join(scratch, 'report.json');
  try {
    const run = spawnSync(process.execPath, ['benchmarks/evidence.mjs', 'redact-8mb'], {
      cwd: CHECKOUT, encoding: 'utf8', timeout: 120_000, maxBuffer: 16 * 1024 * 1024,
      env: { ...process.env, NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --import=${ROUTE}`.trim(), TMPDIR: benchTmp, ACCEPTANCE_4579_STORE: OBSERVED, ACCEPTANCE_4579_REPORT: reportFile },
    });
    return { status: run.status, said: `${run.stdout ?? ''}${run.stderr ?? ''}`.slice(-3000), report: existsSync(reportFile) ? JSON.parse(readFileSync(reportFile, 'utf8')) as Report : null };
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

it(`${AC} node benchmarks/evidence.mjs redact-8mb has its 8 MB input in a file before the store opens, feeds the text sink that file in 64 KiB chunks, and stores bytes identical to scrubText of the whole input with the same run`, () => {
  const { status, said, report } = runRedact8mbThroughObservedStore();
  expect(status, `redact-8mb exits 0:\n${said}`).toBe(0);
  expect(report, 'redact-8mb opens the evidence store').not.toBeNull();
  expect(report!.sinks, 'redact-8mb closes one text sink').toHaveLength(1);
  const sink = report!.sinks[0]!;
  const fed = sink.writes.reduce((sum, size) => sum + size, 0);
  expect(fed, 'the sink is fed at least 8 MB').toBeGreaterThanOrEqual(EIGHT_MB);
  expect(report!.inputsAtOpen.map((file) => file.sha256), `a file of 8 MB or more under the run's temporary folder holds the sink's whole input when the store opens; files found then: ${JSON.stringify(report!.inputsAtOpen)}`).toContain(sink.writtenSha256);
  expect(sink.writes.slice(0, -1).filter((size) => size !== CHUNK), 'every write but the last is 65,536 bytes').toEqual([]);
  expect(sink.writes.at(-1), 'the last write is at most 65,536 bytes').toBeLessThanOrEqual(CHUNK);
  expect(sink.status, 'the sink stores its evidence').toBe('stored');
  expect(sink.evidenceSha256, 'the stored evidence is named by the SHA-256 of scrubText of the whole input').toBe(sink.expectedSha256);
  expect(sink.storedSha256, 'the stored bytes hash to scrubText of the whole input with the same run').toBe(sink.expectedSha256);
}, 180_000);

import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { expect, it } from 'vitest';
import { C2, REPO } from './reads.ts';

const PASSED_AT_BASE_ON_MACOS = [
  'check-host.test.ts > closing a check cancels its held start before the occupied lease is released',
  "check-host.test.ts > a rejected duplicate run never becomes this check's cleanup target",
  'egress-absolute-form.test.ts > an absolute-form request URL naming another authority than the tunnel is refused as host-mismatch and never sent on',
  "egress-absolute-form.test.ts > an absolute-form request URL over plain http to the tunnel's own host is refused as host-mismatch and never sent on",
  'egress.test.ts > a credential holding $ patterns reaches its host byte for byte',
  "leases.test.ts > a run's keys are the lease table's, and its release cites the proof its process is gone",
  "leases.test.ts > an unfinished run's processes are checked again until gone, by the same supervisor, and a package's lease on the run then ends citing their ends",
  "leases.test.ts > an unfinished run's processes are checked again until gone, by a supervisor opened again on the rec…, and a package's lease on the run then ends citing their ends",
  "leases.test.ts > an unfinished run's processes are checked again until gone, with a child it forks after the cleanup, and a package's lease on the run then ends citing their ends",
  "leases.test.ts > a cleanup the record refused once runs again when asked, and ends the run's lease once",
  'node-runtime.test.ts > starts the granted Node with its linked libraries while keeping unrelated files unreadable',
  "seatbelt.test.ts > the Seatbelt profile lets a run as you register and find a browser's own mach rendezvous name, and nothing else by mach (#37)",
  'supervisor.test.ts > a run as you can rename no folder above a guarded path',
  'supervisor.test.ts > a clean run forgotten past the newest 64 still answers status and cleanup from the record',
  'supervisor.test.ts > a refused write is recorded on a macOS whose sandbox reports carry another subsystem',
  'supervisor.test.ts > a refused write is recorded on a macOS whose sandbox reports carry another subsystem and come from another process',
  'supervisor.test.ts > a cleaned run has no scan of its sandbox still running',
  'supervisor.test.ts > a process killed with its supervisor open leaves no sandbox-report stream running',
  'supervisor.test.ts > a filter refusal the record did not take is recorded at the next try',
];

interface Reported { name: string; status: string; message?: string; assertionResults: { fullName: string; status: string; failureMessages: string[] }[] }

async function supervisorSuites(): Promise<{ tests: { name: string; status: string; why: string }[]; fileErrors: string[] }> {
  const dir = mkdtempSync(join(tmpdir(), 'deep-4483-suites-'));
  try {
    const report = join(dir, 'report.json');
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('VITEST')));
    const exit = await new Promise<number | null>((done) => {
      spawn(process.execPath, [join(REPO, 'node_modules/vitest/vitest.mjs'), 'run', 'packages/supervisor', '--reporter=json', `--outputFile.json=${report}`], { cwd: REPO, env, stdio: 'ignore' }).on('exit', done);
    });
    expect(existsSync(report), `vitest on packages/supervisor wrote no report (exit ${exit})`).toBe(true);
    const files = (JSON.parse(readFileSync(report, 'utf8')) as { testResults: Reported[] }).testResults;
    const root = join(REPO, 'packages/supervisor/src');
    return {
      tests: files.flatMap((file) => file.assertionResults.map((t) => ({ name: `${relative(root, realpathSync(file.name))} > ${t.fullName}`, status: t.status, why: (t.failureMessages[0] ?? '').split('\n')[0]! }))),
      fileErrors: files.filter((file) => file.status === 'failed' && !file.assertionResults.some((t) => t.status === 'failed')).map((file) => `${relative(REPO, file.name)}: ${(file.message ?? '').split('\n')[0]}`),
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

it(`${C2} every packages/supervisor test passes, and on macOS every test that passed at the base still passes`, async () => {
  const { tests, fileErrors } = await supervisorSuites();
  expect(fileErrors).toEqual([]);
  expect(tests.filter((t) => t.status === 'failed').map((t) => `${t.name}: ${t.why}`)).toEqual([]);
  expect(tests.filter((t) => t.status === 'passed').length).toBeGreaterThan(0);
  if (process.platform === 'darwin') {
    const passed = new Set(tests.filter((t) => t.status === 'passed').map((t) => t.name));
    expect(PASSED_AT_BASE_ON_MACOS.filter((name) => !passed.has(name))).toEqual([]);
  }
}, 900_000);

import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

const CRITERION = '#4905.5438b372';
const AC1 = '#2648.db254030';
const REPO = fileURLToPath(new URL('../../..', import.meta.url));
const SUITE = 'tests/acceptance/2648';
const FILE = 'files.test.ts';
const VITEST = join(REPO, 'node_modules/vitest/vitest.mjs');

interface Assertion { fullName?: string; title?: string; status?: string; failureMessages?: string[] }
interface FileResult { name?: string; status?: string; message?: string; assertionResults?: Assertion[] }
interface Report { numTotalTests?: number; numPassedTests?: number; numFailedTests?: number; testResults?: FileResult[] }

const scratch = mkdtempSync(join(tmpdir(), 'dh4905-'));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

const firstLines = (text: string, n: number) => text.split('\n').slice(0, n).join('\n');

describe(`${CRITERION} tests/acceptance/2648/files.test.ts passes on the reference Mac`, () => {
  it(`${CRITERION} npx vitest run --root ${SUITE} --no-file-parallelism ${FILE} exits 0 with ${AC1} run and passed`, async () => {
    if (!existsSync(join(REPO, SUITE, FILE))) throw Error(`BLOCKED: ${SUITE}/${FILE} is missing from this checkout`);
    if (!existsSync(VITEST)) throw Error(`BLOCKED: no vitest at node_modules/vitest/vitest.mjs; run npm ci`);
    const out = join(scratch, 'report.json');
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('VITEST')));
    const child = spawn(process.execPath, [VITEST, 'run', '--root', SUITE, '--no-file-parallelism', FILE, '--silent=false', '--reporter=verbose', '--reporter=json', `--outputFile.json=${out}`], { cwd: REPO, env: { ...env, NO_COLOR: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    child.stdout.on('data', (chunk: Buffer) => { output += chunk.toString(); });
    child.stderr.on('data', (chunk: Buffer) => { output += chunk.toString(); });
    const [code, signal] = (await once(child, 'close')) as [number | null, NodeJS.Signals | null];
    const reading = output.split('\n').filter((line) => /AC1 reading|^\s{2}\S.*(opens|calls)/.test(line)).join('\n');
    console.log(`${SUITE}/${FILE} exited ${code ?? signal}\n${reading || firstLines(output.slice(-4000), 40)}`);
    if (!existsSync(out)) throw Error(`BLOCKED: the run of ${SUITE}/${FILE} wrote no report (exit ${code ?? signal}): ${output.slice(-1500)}`);
    const report = JSON.parse(readFileSync(out, 'utf8')) as Report;
    const files = (report.testResults ?? []).filter((f) => f.name?.endsWith(`${SUITE}/${FILE}`));
    expect(files.map((f) => f.name), `the run took ${(report.testResults ?? []).map((f) => f.name).join(', ') || 'no file'}, not ${SUITE}/${FILE} alone`).toHaveLength(report.testResults?.length ?? 0);
    expect(files, `the run of ${SUITE}/${FILE} reported no result for it: ${output.slice(-1500)}`).toHaveLength(1);
    const [file] = files;
    const ac1 = (file!.assertionResults ?? []).filter((a) => (a.fullName ?? a.title ?? '').includes(AC1));
    expect(ac1.length, `${SUITE}/${FILE} ran no test named ${AC1}: ${file!.message ?? ''} ${output.slice(-1500)}`).toBeGreaterThan(0);
    const failed = ac1.filter((a) => a.status !== 'passed');
    const why = failed.map((a) => `${a.status}: ${firstLines((a.failureMessages ?? []).join('\n'), 6)}`).join('\n') || file!.message || '';
    expect(failed.map((a) => a.fullName ?? a.title), `${CRITERION}: ${SUITE}/${FILE} ${AC1} did not pass\n${why}`).toEqual([]);
    expect(file!.status, `${CRITERION}: ${SUITE}/${FILE} reads ${file!.status}: ${file!.message ?? why}`).toBe('passed');
    expect(code, `${CRITERION}: npx vitest run --root ${SUITE} --no-file-parallelism ${FILE} exited ${code ?? signal}\n${output.slice(-1500)}`).toBe(0);
  }, 900_000);
});

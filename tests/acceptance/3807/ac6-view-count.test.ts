import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO, arr, blocked, buildEnv, obj, type JsonValue } from '../3517/helpers.ts';
import { AC6, said } from './helpers.ts';

const CHECK = join('scripts', 'view-count.mjs');
const KEPT = join('crates', 'deep-app', 'view-count.json');
const REFUSED_ON_THE_ISSUE = 13;

function refusedInTheKeptCount(): string[] {
  const kept = obj(JSON.parse(readFileSync(join(REPO, KEPT), 'utf8')) as JsonValue, KEPT);
  return Object.entries(obj(kept['refused'], `${KEPT}: refused`)).flatMap(([reason, paths]) => arr(paths, `${KEPT}: refused["${reason}"]`).map((p) => `${String(p)} (${reason})`));
}

describe(`${AC6} the kept count's refused documents fall below 13, and the count's check passes`, () => {
  it(`${AC6} ${KEPT} keeps fewer than ${REFUSED_ON_THE_ISSUE} refused documents, and node ${CHECK} passes on the checkout`, () => {
    const refused = refusedInTheKeptCount();
    said(`AC6 the kept count refuses ${refused.length} documents: ${refused.join(', ')}`);
    const r = spawnSync(process.execPath, [join(REPO, CHECK)], { cwd: REPO, env: buildEnv(), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 3_300_000, killSignal: 'SIGKILL' });
    if (r.error) throw blocked(`node ${CHECK} could not run: ${r.error.message}`);
    const told = `exit ${r.status}; stdout: ${(r.stdout ?? '').slice(0, 3000)}; stderr: ${(r.stderr ?? '').slice(-600)}`;
    if (r.status === 3) throw blocked(`node ${CHECK} couldn't build or run the app: ${told}`);
    said(`AC6 node ${CHECK}: ${told}`);
    const findings: string[] = [];
    if (refused.length >= REFUSED_ON_THE_ISSUE) findings.push(`${KEPT} keeps ${refused.length} refused documents, not fewer than ${REFUSED_ON_THE_ISSUE}`);
    if (r.status !== 0) findings.push(`node ${CHECK} fails: ${told}`);
    expect(findings).toEqual([]);
  }, 3_600_000);
});

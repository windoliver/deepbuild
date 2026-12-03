import { createHash } from 'node:crypto';
import { afterEach, beforeAll, expect, it } from 'vitest';
import { hostScripts, type HostScripts } from './host-scripts.ts';
import { freshId, onVm, quoted, reachVm } from './vm.ts';

const AC = '#4468.c8d6a044';
const PLANS = '/var/lib/deepbuild/plans';
const SCRIPT = '#!/bin/sh\necho ac4468-out\necho ac4468-err >&2\n';
let scripts: HostScripts;
const runs: string[] = [];

beforeAll(async () => {
  reachVm();
  scripts = await hostScripts();
});

afterEach(() => {
  for (const run of runs.splice(0)) onVm([`${PLANS}/${run}`], 'sudo -n rm -rf -- "$1"; true');
});

function modesAfterRootRun(): { run: string; modes: Map<string, string>; ran: string } {
  const run = `ac4468${freshId()}`;
  runs.push(run);
  const want = createHash('sha256').update(SCRIPT).digest('hex');
  const r = onVm([run, want], `printf %s ${quoted(SCRIPT)} | sudo -n sh -c ${quoted(scripts.ROOT_RUN)} sh "$2" "$1" - digest /etc/hostname >/dev/null 2>&1; echo "ran $?"
d=${PLANS}/$1
for f in "$d" "$d/script" "$d/out" "$d/err" "$d/prints"; do sudo -n stat -c '%a %n' -- "$f" 2>/dev/null || echo "missing $f"; done`);
  const modes = new Map(r.stdout.split('\n').map((l) => /^(\d+) (\S+)$/.exec(l)).filter((m): m is RegExpExecArray => !!m).map((m) => [m[2]!.slice(`${PLANS}/${run}`.length) || '/', m[1]!]));
  return { run, modes, ran: r.stdout };
}

it(`${AC} ROOT_RUN creates ${PLANS}/<run> with mode 0700`, () => {
  const { modes, ran } = modesAfterRootRun();
  expect(modes.get('/'), `the plan folder's mode:\n${ran}`).toBe('700');
}, 60_000);

it(`${AC} ROOT_RUN leaves no world-readable bit on the plan folder, its script, stdout, stderr or prints`, () => {
  const { modes, ran } = modesAfterRootRun();
  for (const name of ['/', '/script', '/out', '/err', '/prints']) {
    expect(modes.has(name), `${name} exists in the plan folder:\n${ran}`).toBe(true);
    expect(Number.parseInt(modes.get(name)!, 8) & 0o004, `${name} has mode ${modes.get(name)!}, readable by every local user:\n${ran}`).toBe(0);
  }
}, 60_000);

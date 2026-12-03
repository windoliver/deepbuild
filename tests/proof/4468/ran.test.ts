import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterEach, beforeAll, expect, it } from 'vitest';
import { freshId, onVm, quoted, reachVm } from '../../acceptance/4468/vm.ts';

const SRC = fileURLToPath(new URL('../../../packages/hub/src/', import.meta.url));
const SCRIPT = '#!/bin/sh\necho going\nsleep 12\n';
let ROOT_RUN: string;
let RAN: string;
const runs: string[] = [];

async function rootScripts(): Promise<{ ROOT_RUN: string; RAN: string }> {
  const text = readFileSync(join(SRC, 'hosts.ts'), 'utf8')
    .replace(/from '\.\/([\w-]+)\.js'/g, (_, name: string) => `from '${pathToFileURL(join(SRC, `${name}.ts`)).href}'`);
  const folder = mkdtempSync(join(tmpdir(), 'proof4468-hosts-'));
  const file = join(folder, 'hosts-scripts.ts');
  writeFileSync(file, `${text}\nexport { ROOT_RUN as proofRootRun, RAN as proofRan };\n`);
  try {
    const m = await import(pathToFileURL(file).href) as { proofRootRun: string; proofRan: string };
    return { ROOT_RUN: m.proofRootRun, RAN: m.proofRan };
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

beforeAll(async () => {
  reachVm();
  ({ ROOT_RUN, RAN } = await rootScripts());
});

afterEach(() => {
  for (const run of runs.splice(0)) onVm([run], 'read -r p t b < "/var/lib/deepbuild/ran/$1/pid" 2>/dev/null && sudo -n kill -KILL "$p" 2>/dev/null; sudo -n rm -rf -- "/var/lib/deepbuild/plans/$1" "/var/lib/deepbuild/ran/$1"; true');
});

function rootRunInBackground(): string {
  const run = `proof4468${freshId()}`;
  runs.push(run);
  const want = createHash('sha256').update(SCRIPT).digest('hex');
  const r = onVm([run, want], `printf %s ${quoted(SCRIPT)} | sudo -n sh -c ${quoted(ROOT_RUN)} sh "$2" "$1" - digest >/dev/null 2>&1 &
for i in $(seq 50); do [ -s "/var/lib/deepbuild/ran/$1/out" ] && break; sleep 0.1; done; echo launched`);
  if (!r.stdout.includes('launched')) throw Error(`BLOCKED: ROOT_RUN didn't start on deep-ubuntu: ${r.stderr.trim().slice(-300)}`);
  return run;
}

const stateOf = (run: string): string | undefined => /^state\t(\S+)$/m.exec(onVm([run], RAN).stdout)?.[1];

it("RAN reads a root plan's run as running while its root shell still runs", () => {
  const run = rootRunInBackground();
  expect(stateOf(run)).toBe('running');
}, 60_000);

it("RAN reads a root plan's run as crashed once its host ended the root shell before it handed back an exit", () => {
  const run = rootRunInBackground();
  const killed = onVm([run], 'read -r p t b < "/var/lib/deepbuild/ran/$1/pid" && sudo -n kill -KILL "$p" && sleep 0.5 && echo killed');
  if (!killed.stdout.includes('killed')) throw Error(`BLOCKED: the root shell named by the handed-back pid wasn't killed: ${killed.stderr.trim().slice(-300)}`);
  expect(stateOf(run)).toBe('crashed');
}, 60_000);

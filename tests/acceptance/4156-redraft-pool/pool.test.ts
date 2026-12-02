import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { AC2, CLI, MINUTE, NODE, REPO, blocked, cleanup, makeWorld, plantedFailure, requireWindows, start, startHub, tilde, until, type World } from '../4156/helpers.ts';

afterEach(cleanup, 3 * MINUTE);

const CORES = 8;
const HOLDER = fileURLToPath(new URL('./fixtures/holder.rs', import.meta.url));

function builtHolder(w: World): string {
  mkdirSync(join(w.dir, 'bin'));
  const program = join(w.dir, 'bin', 'holder.exe');
  try {
    execFileSync('rustc', ['--edition', '2021', '-C', 'target-feature=+crt-static', '-o', program, HOLDER], { cwd: REPO, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  } catch (error) {
    blocked(`rustc couldn't build holder.rs, a program these tests run on Windows: ${tilde(String((error as { stderr?: unknown }).stderr ?? error)).slice(0, 600)}; install the toolchain rust-toolchain.toml names, with the MSVC linker`);
  }
  return program;
}

interface Held { label: string; makeflags: string | null; cargo_makeflags: string | null; auth: string | null; opened: boolean; error: number; held: number }

interface Leased { output: () => string; ended: () => boolean }

function leaseBuild(w: World, holder: string, marks: string, label: string, leave: number): Leased {
  const cwd = join(w.dir, label);
  mkdirSync(cwd);
  let output = '';
  let ended = false;
  const child = start(NODE, [CLI, 'lease', '--', holder], cwd, { ...w.env, DH4156_MARKS: marks, DH4156_LABEL: label, DH4156_LEAVE: String(leave) }, ['ignore', 'pipe', 'pipe']);
  child.stdout!.setEncoding('utf8').on('data', (text: string) => { output += text; });
  child.stderr!.setEncoding('utf8').on('data', (text: string) => { output += text; });
  child.once('close', () => { ended = true; });
  return { output: () => tilde(output).slice(-800), ended: () => ended };
}

const wholeLine = (file: string): boolean => existsSync(file) && readFileSync(file, 'utf8').endsWith('}\n');

async function heldBy(marks: string, label: string, build: Leased, what: string): Promise<Held> {
  const file = join(marks, `${label}.held.json`);
  await until(() => wholeLine(file) || build.ended(), 2 * MINUTE);
  if (!wholeLine(file)) throw Error(`${AC2} ${what} never started under deep lease ${build.ended() ? 'before deep lease ended' : 'within 2 minutes'}; deep lease said ${JSON.stringify(build.output())}`);
  return JSON.parse(readFileSync(file, 'utf8')) as Held;
}

async function twoBuildsShareOnePool(plant?: string): Promise<void> {
  requireWindows();
  const w = makeWorld();
  const holder = builtHolder(w);
  await startHub(w, { DEEP_HUB_TEST_CORES: String(CORES), DEEP_HUB_PLANT: plant });
  const marks = join(w.dir, 'marks');
  mkdirSync(marks);
  try {
    const first = leaseBuild(w, holder, marks, 'first', 1);
    const a = await heldBy(marks, 'first', first, 'the first build');
    const second = leaseBuild(w, holder, marks, 'second', 0);
    const b = await heldBy(marks, 'second', second, 'the second build, started while the first held all but one of the free tokens,');
    const seen = tilde(JSON.stringify([a, b]));
    for (const m of [a, b]) {
      expect(m.auth, `${AC2} the ${m.label} build under deep lease got no jobserver in MAKEFLAGS or CARGO_MAKEFLAGS: ${seen}`).toEqual(expect.any(String));
      expect(m.auth!.startsWith('fifo:'), `${AC2} the ${m.label} build got the jobserver in its named-pipe form, which no make or cargo reads on Windows, in place of a named semaphore: ${seen}`).toBe(false);
      expect([m.makeflags?.includes(`--jobserver-auth=${m.auth}`), m.cargo_makeflags?.includes(`--jobserver-auth=${m.auth}`)], `${AC2} the ${m.label} build gets the same jobserver in MAKEFLAGS and CARGO_MAKEFLAGS: ${seen}`).toEqual([true, true]);
      expect([m.opened, m.error], `${AC2} the ${m.label} build opens the named semaphore its jobserver names: ${seen}`).toEqual([true, 0]);
    }
    expect(b.auth, `${AC2} the two builds must join one pool, the same jobserver, but got ${JSON.stringify(a.auth)} and ${JSON.stringify(b.auth)}: ${seen}`).toBe(a.auth);
    const tokens = Number(/-j(\d+)/.exec(a.makeflags ?? '')?.[1]);
    expect(tokens, `${AC2} the pool names its tokens as -j<n> in MAKEFLAGS: ${seen}`).toBeGreaterThan(1);
    expect(a.held, `${AC2} the first build takes a token past the one it runs on: a pool with no free token shares nothing: ${seen}`).toBeGreaterThan(0);
    const together = a.held + 1 + b.held + 1;
    expect(together, `${AC2} the two builds run ${together} jobs at once, over the ${tokens} tokens of their one pool (each runs its first job on the token the hub took for it): ${seen}`).toBeLessThanOrEqual(tokens);
  } finally {
    writeFileSync(join(marks, 'go'), 'go\n');
    await until(() => ['first', 'second'].every((label) => !existsSync(join(marks, `${label}.held.json`)) || existsSync(join(marks, `${label}.ended`))), MINUTE);
  }
}

describe(`${AC2} On Windows, builds that deep leases run share one compile job pool`, () => {
  it(`${AC2} two builds run by deep lease at once join one jobserver, a named semaphore in MAKEFLAGS and CARGO_MAKEFLAGS, and together never hold more jobs than its tokens`, () => twoBuildsShareOnePool(), 8 * MINUTE);

  it(`${AC2} (wrong program) a hub that gives each build a jobserver of its own (jobserver-per-build) fails, naming the two jobservers`, async () => {
    const right = await plantedFailure(() => twoBuildsShareOnePool());
    if (right) blocked(`the right program fails this criterion itself, so its wrong program proves nothing: ${right.slice(0, 400)}`);
    await cleanup();
    expect(await plantedFailure(() => twoBuildsShareOnePool('jobserver-per-build'))).toMatch(/the two builds must join one pool, the same jobserver/);
  }, 16 * MINUTE);
});

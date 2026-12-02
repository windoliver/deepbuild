import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import net from 'node:net';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AC2, CLI, MINUTE, NODE, blocked, built, cleanup, makeWorld, plantedFailure, requireWindows, start, startHub, tilde, until, type World } from './helpers.ts';

afterEach(cleanup, 3 * MINUTE);

const CORES = 8;

interface Held { label: string; makeflags: string | null; cargo_makeflags: string | null; auth: string | null; opened: boolean; error: number; held: number }
interface Leased { output: () => string; ended: () => boolean }
interface Builds { pipe: string; held: Map<string, Held>; connected: net.Socket[]; open: () => number; close: () => void }

function listenForBuilds(): Promise<Builds> {
  const pipe = `\\\\.\\pipe\\dh4156-${randomBytes(8).toString('hex')}`;
  const held = new Map<string, Held>();
  const connected: net.Socket[] = [];
  let open = 0;
  const server = net.createServer((socket) => {
    connected.push(socket);
    open += 1;
    let text = '';
    socket.setEncoding('utf8');
    socket.on('data', (chunk: string) => {
      text += chunk;
      const end = text.indexOf('\n');
      if (end >= 0) { const line = JSON.parse(text.slice(0, end)) as Held; held.set(line.label, line); text = text.slice(end + 1); }
    });
    socket.on('error', () => undefined);
    socket.on('close', () => { open -= 1; });
  });
  return new Promise((resolve, reject) => {
    server.once('error', (error) => reject(Error(`BLOCKED: the test's pipe ${pipe} couldn't listen: ${error.message}`)));
    server.listen(pipe, () => resolve({ pipe, held, connected, open: () => open, close: () => server.close() }));
  });
}

function leaseBuild(w: World, holder: string, builds: Builds, label: string, leave: number): Leased {
  const cwd = join(w.dir, label);
  mkdirSync(cwd);
  let output = '';
  let ended = false;
  const child = start(NODE, [CLI, 'lease', '--', holder], cwd, { ...w.env, DH4156_PIPE: builds.pipe, DH4156_LABEL: label, DH4156_LEAVE: String(leave) }, ['ignore', 'pipe', 'pipe']);
  child.stdout!.setEncoding('utf8').on('data', (text: string) => { output += text; });
  child.stderr!.setEncoding('utf8').on('data', (text: string) => { output += text; });
  child.once('close', () => { ended = true; });
  return { output: () => tilde(output).slice(-800), ended: () => ended };
}

async function heldBy(builds: Builds, label: string, build: Leased, what: string): Promise<Held> {
  await until(() => builds.held.has(label) || build.ended(), 2 * MINUTE);
  const line = builds.held.get(label);
  if (!line) throw Error(`${AC2} ${what} never started under deep lease ${build.ended() ? 'before deep lease ended' : 'within 2 minutes'}; deep lease said ${JSON.stringify(build.output())}`);
  return line;
}

async function twoBuildsShareOnePool(plant?: string): Promise<void> {
  requireWindows();
  const w = makeWorld();
  const holder = built(w, 'holder');
  await startHub(w, { DEEP_HUB_TEST_CORES: String(CORES), DEEP_HUB_PLANT: plant });
  const builds = await listenForBuilds();
  try {
    const first = leaseBuild(w, holder, builds, 'first', 1);
    const a = await heldBy(builds, 'first', first, 'the first build');
    const second = leaseBuild(w, holder, builds, 'second', 0);
    const b = await heldBy(builds, 'second', second, 'the second build, started while the first held all but one of the free tokens,');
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
    for (const socket of builds.connected) socket.end('go\n');
    await until(() => builds.open() === 0, MINUTE);
    builds.close();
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

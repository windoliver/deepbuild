import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import net from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { Host } from '@deepbuild/supervisor';
import { afterEach, expect, test, vi } from 'vitest';
import { composeKind, composeRefusal, downStack, portKind, upStack, WarmStack, type WarmProducts } from './index.js';

const dirs: string[] = [];
const { PATH: path, DOCKER_CONFIG: config } = process.env;
afterEach(() => {
  vi.unstubAllEnvs();
  process.env.PATH = path;
  if (config === undefined) delete process.env.DOCKER_CONFIG; else process.env.DOCKER_CONFIG = config;
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});
const repo = (ready: string): string => {
  const dir = mkdtempSync(join(tmpdir(), 'env-local-'));
  dirs.push(dir);
  mkdirSync(join(dir, '.deepbuild'));
  writeFileSync(join(dir, '.deepbuild', 'done.yaml'), `environment:\n  up: "true"\n  ports: [web]\n  ready: { http: ${JSON.stringify(ready)}, within: 1 }\n`);
  return dir;
};
// Nothing may start for a block that can't be checked; a start here fails the test.
const noStart = { start: () => { throw Error('started a stack whose health route was never checkable'); } } as unknown as Host;

test.each([
  ['an https route', 'https://127.0.0.1:${web}/health'],
  ['a variable that names no port', 'http://127.0.0.1:${WEB}/health'],
  ['a route off this machine', 'http://example.invalid:${web}/health'],
  ['a fixed port beside leased ones', 'http://127.0.0.1:8080/health'],
])('a health route with %s is BLOCKED before anything starts', async (_, ready) => {
  const up = await upStack(noStart, { run: 'run:TEST', folder: repo(ready) });
  expect(up).toMatchObject({ status: 'BLOCKED', cause: expect.stringContaining('environment.ready.http') });
});

test('a port nothing listens on is free, on this platform\'s lsof', async () => {
  // A port the kernel just handed out and that was given back: nothing listens on it now.
  const server = net.createServer();
  await new Promise<void>((resolve) => server.listen({ port: 0, host: '127.0.0.1' }, resolve));
  const port = (server.address() as net.AddressInfo).port;
  await new Promise((resolve) => server.close(resolve));
  expect(await portKind().free!(String(port))).toBe(true);
});

test('a port something listens on at ::1 alone is not free', async () => {
  const server = net.createServer();
  await new Promise<void>((resolve) => server.listen({ port: 0, host: '::1' }, resolve));
  try {
    const port = (server.address() as net.AddressInfo).port;
    expect(await portKind().free!(String(port))).toBe(false);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

// Compose's containers run outside the sandbox, so what `docker compose config --format json` resolves is judged.
const service = (extra: Record<string, unknown>, top: Record<string, unknown> = {}) => ({ name: 'shop', services: { web: { image: 'busybox', ...extra } }, networks: { default: { name: 'shop_default' } }, ...top });
test.each([
  ['a mount of the agents\' hook folder', () => service({ volumes: [{ type: 'bind', source: join(homedir(), '.claude'), target: '/c' }] }), /mounts/],
  ['a mount of a hook folder inside the worktree', (dir: string) => service({ volumes: [{ type: 'bind', source: join(dir, '.claude'), target: '/c' }] }), /mounts/],
  ['a mount of the Docker socket', () => service({ volumes: [{ type: 'bind', source: '/var/run/docker.sock', target: '/s' }] }), /mounts/],
  ['a privileged service', () => service({ privileged: true }), /privileged/],
  ['the machine\'s PID namespace', () => service({ pid: 'host' }), /pid/],
  ['the machine\'s network', () => service({ network_mode: 'host' }), /network_mode/],
  ['added capabilities', () => service({ cap_add: ['SYS_ADMIN'] }), /cap_add/],
  ['a lifecycle hook', () => service({ post_start: [{ command: ['sh'], privileged: true, user: 'root' }] }), /post_start/],
  ['reserved devices', () => service({ deploy: { resources: { reservations: { devices: [{ capabilities: ['gpu'] }] } } } }), /devices/],
  ['a port it wasn\'t leased', () => service({ ports: [{ target: 5432, published: '5432' }] }), /publishes port 5432/],
  ['a leased port published on every address', () => service({ ports: [{ target: 80, published: '1', host_ip: '0.0.0.0' }] }), /not on loopback/],
  ['a volume bound by driver options', () => service({}, { volumes: { v: { name: 'shop_v', driver_opts: { type: 'none', o: 'bind', device: '/' } } } }), /volume v/],
  ['another project\'s volume', () => service({}, { volumes: { v: { name: 'someoneelses_pgdata' } } }), /volume v/],
  ['an outside network', () => service({}, { networks: { default: { name: 'host', external: true } } }), /network default/],
  ['a secret read from outside', () => service({}, { secrets: { s: { file: '/etc/passwd' } } }), /secret s/],
  ['the Docker API socket', () => service({ use_api_socket: true }), /use_api_socket/],
  ['a provider program', () => service({ provider: { type: './x' } }), /provider/],
  ['GPUs', () => service({ gpus: 'all' }), /gpus/],
  ['a top-level key compose added later', () => service({}, { models: { m: { model: 'x' } } }), /models/],
  ['the folder itself mounted writable', (dir: string) => service({ volumes: [{ type: 'bind', source: dir, target: '/app' }] }), /writable/],
  ['a subfolder mounted writable, where a container could plant a link a later mount follows', (dir: string) => service({ volumes: [{ type: 'bind', source: join(dir, 'sub'), target: '/s' }] }), /writable/],
  ['a path compose reads again as a variable', (dir: string) => {
    // `config` writes `$${HOME}` for a literal `${HOME}`, which `up` reads as the variable: a link by that name points out.
    symlinkSync(homedir(), join(dir, '${HOME}'));
    return service({ volumes: [{ type: 'bind', source: join(dir, '$${HOME}'), target: '/m' }] });
  }, /mounts/],
  // `up` reads a relative path from the judged file's folder, not the worktree; `config` writes every path absolute.
  ['a relative path, which up reads from elsewhere', () => service({ volumes: [{ type: 'bind', source: 'www', target: '/www', read_only: true }] }), /mounts www/],
  // `up` runs under the leased project whatever the file names itself, so names are its, not the file's.
  ['a volume named for the project the file names, not the one it runs as', () => service({}, { name: 'myapp', volumes: { v: { name: 'myapp_v' } } }), /volume v/],
  // A shape the judge didn't judge is refused, not left to compose's own checks.
  ['ports given other than as a list', () => service({ ports: { a: { target: 80, published: '5432' } } }), /ports/],
  ['a read-only mount whose submounts are writable', (dir: string) => service({ volumes: [{ type: 'bind', source: join(dir, 'www'), target: '/w', read_only: true, bind: { recursive: 'writable' } }] }), /bind/],
])('a compose stack with %s is refused', (_, config, why) => {
  const dir = repo('http://127.0.0.1:${web}/health');
  expect(composeRefusal(config(dir), dir, ['1'], 'shop')).toMatch(why);
});
test('a compose stack mounting only its own folder, read-only, on its leased port, may run', () => {
  const dir = repo('http://127.0.0.1:${web}/health');
  const config = service({ ports: [{ target: 3000, published: '1' }], volumes: [{ type: 'bind', source: join(dir, 'www'), target: '/www', read_only: true }, { type: 'volume', source: 'data', target: '/data' }] }, { volumes: { data: { name: 'shop_data' } } });
  expect(composeRefusal(config, dir, ['1'], 'shop')).toBeUndefined();
});

// A stand-in Docker CLI first on PATH, with a compose plugin in its own config: `script` is its body, and each call
// appends its arguments to `calls`. The compose kind made then finds it, as a hub starting then would.
const fakeDocker = (script: string) => {
  const dir = mkdtempSync(join(tmpdir(), 'env-local-docker-'));
  dirs.push(dir);
  const calls = join(dir, 'calls');
  writeFileSync(join(dir, 'docker'), `#!/bin/sh\necho "$*" >> '${calls}'\n${script}\n`);
  chmodSync(join(dir, 'docker'), 0o755);
  mkdirSync(join(dir, 'config', 'cli-plugins'), { recursive: true });
  writeFileSync(join(dir, 'config', 'cli-plugins', 'docker-compose'), '');
  writeFileSync(join(dir, 'config', 'config.json'), '{}');
  process.env.DOCKER_CONFIG = join(dir, 'config');
  process.env.PATH = `${dir}:${path}`;
  return () => (readFileSync(calls, 'utf8').trim().split('\n'));
};
test('a compose stack whose Docker context reaches its daemon over TCP is BLOCKED before anything starts', async () => {
  fakeDocker('case "$1" in context) echo tcp://192.0.2.1:2376;; esac');
  const dir = repo('http://127.0.0.1:${web}/health');
  writeFileSync(join(dir, '.deepbuild', 'done.yaml'), 'environment:\n  compose: compose.yaml\n  ports: [web]\n  ready: { http: "http://127.0.0.1:${web}/health", within: 1 }\n');
  const hub = mkdtempSync(join(tmpdir(), 'env-local-hub-'));
  dirs.push(hub);
  const up = await upStack(noStart, { run: 'run:TEST', folder: dir, compose: { dir: hub, docker: composeKind(hub).docker } });
  expect(up).toMatchObject({ status: 'BLOCKED', cause: expect.stringContaining('tcp://192.0.2.1:2376') });
});
test('a daemon that stops answering fails a compose lease at once, not once per key', async () => {
  const calls = fakeDocker('exit 1');
  const dir = mkdtempSync(join(tmpdir(), 'env-local-hub-'));
  dirs.push(dir);
  const kind = composeKind(dir);
  for (const key of kind.keys.slice(0, 50)) expect(await kind.free!(key)).toBe(false);
  expect(calls().filter((call) => /^(ps|volume) /.test(call))).toHaveLength(2);
});
test('the Docker CLI a compose stack runs is the one the hub found when it started, not one planted on PATH after', async () => {
  const first = fakeDocker('case "$1" in context) echo unix:///nonexistent.sock;; version) echo "config $DOCKER_CONFIG" >> "$(dirname "$0")/calls"; exit 1;; esac');
  const hub = mkdtempSync(join(tmpdir(), 'env-local-hub-'));
  dirs.push(hub);
  const kind = composeKind(hub);
  const planted = fakeDocker('exit 0');
  const dir = repo('http://127.0.0.1:${web}/health');
  writeFileSync(join(dir, '.deepbuild', 'done.yaml'), 'environment:\n  compose: compose.yaml\n  ports: [web]\n  ready: { http: "http://127.0.0.1:${web}/health", within: 1 }\n');
  expect(await upStack(noStart, { run: 'run:TEST', folder: dir, compose: { dir: hub, docker: kind.docker } })).toMatchObject({ status: 'BLOCKED' });
  expect(() => planted()).toThrow(/ENOENT/);
  // The hub asks the daemon with its own config, which links compose alone, and never with `info`, which runs every plugin.
  expect(first().filter((call) => /^(info|version|config)/.test(call))).toEqual(['version --format {{.Server.Version}}', `config ${join(hub, 'docker')}`]);
  // Where it was found, and where one planted later would be found first, no run writes.
  const found = dirname(kind.docker!);
  expect(kind.guarded).toEqual(expect.arrayContaining([found, join(found, 'config', 'cli-plugins'), join(found, 'config', 'config.json'), '/usr/local/lib/docker/cli-plugins']));
});
test('compose runs with remote includes off and a home of the hub\'s, so loading a file fetches and reads nothing a run planted', () => {
  fakeDocker('case "$1" in context) echo unix:///nonexistent.sock;; esac');
  const hub = mkdtempSync(join(tmpdir(), 'env-local-hub-'));
  dirs.push(hub);
  const env = composeKind(hub).release!.env!;
  expect(env).toMatchObject({ COMPOSE_EXPERIMENTAL_GIT_REMOTE: '0', COMPOSE_EXPERIMENTAL_OCI_REMOTE: '0', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' });
  expect(env.HOME).toBe(join(hub, 'home'));
});

// A login command as a credential's source (#332): run as you, its output is the stack's variable and nothing else's.
// The stand-in host runs each step for real and stops at the stack's own start, keeping what it would have been given.
const loginHost = () => {
  const stack: Record<string, string>[] = [];
  const exits = new Map<string, number | null>();
  const host = {
    name: 'test',
    start: async (spec: { run: string; argv: string[]; cwd: string; env?: Record<string, string>; output?: { stdout: (c: Buffer) => void } }) => {
      if (!spec.output) {
        stack.push(spec.env ?? {});
        return { run: spec.run, status: 'BLOCKED', cause: 'resource', kind: 'port' };
      }
      const ran = spawnSync(spec.argv[0]!, spec.argv.slice(1), { cwd: spec.cwd });
      spec.output.stdout(ran.stdout);
      exits.set(spec.run, ran.status);
      return { run: spec.run, status: 'started', pid: 1, pgid: 1, start: '0', leases: [] };
    },
    wait: async (run: string) => ({ run, code: exits.get(run) ?? null, signal: null, evidence: { stdout: '', stderr: '' } }),
  } as unknown as Host;
  return { host, stack };
};
const withLogin = (argv: string[]): string => {
  const dir = repo('http://127.0.0.1:${web}/health');
  writeFileSync(join(dir, '.deepbuild', 'done.yaml'), `environment:\n  up: "true"\n  ports: [web]\n  ready: { http: "http://127.0.0.1:\${web}/health", within: 1 }\n  credentials:\n    SHOP_KEY: { cli: ${JSON.stringify(argv)} }\n`);
  return dir;
};
test('a credential from a login command reaches the stack under its variable, without its trailing newline', async () => {
  const { host, stack } = loginHost();
  await upStack(host, { run: 'run:TEST', folder: withLogin(['/bin/sh', '-c', 'printf "sk_test_from_login\\n"']) });
  expect(stack.map((env) => env.SHOP_KEY)).toEqual(['sk_test_from_login']);
});
test('a login command that fails is BLOCKED naming the variable and the command, never what it printed, and nothing starts', async () => {
  const { host, stack } = loginHost();
  const up = await upStack(host, { run: 'run:TEST', folder: withLogin(['/bin/sh', '-c', 'echo sk_test_leaked; exit 7']) });
  expect(up).toMatchObject({ status: 'BLOCKED', cause: expect.stringMatching(/SHOP_KEY.*\/bin\/sh.*exit 7/) });
  expect(JSON.stringify(up)).not.toContain('sk_test_leaked');
  expect(stack).toEqual([]);
});
test('a credential dotfile inside the worktree is BLOCKED, naming the variable, and nothing starts', async () => {
  const { host, stack } = loginHost();
  const dir = repo('http://127.0.0.1:${web}/health');
  writeFileSync(join(dir, '.env'), 'SHOP_KEY=sk_test_in_checkout\n');
  writeFileSync(join(dir, '.deepbuild', 'done.yaml'), 'environment:\n  up: "true"\n  ports: [web]\n  ready: { http: "http://127.0.0.1:${web}/health", within: 1 }\n  credentials:\n    SHOP_KEY: { dotfile: .env }\n');
  const up = await upStack(host, { run: 'run:TEST', folder: dir });
  expect(up).toMatchObject({ status: 'BLOCKED', cause: expect.stringMatching(/SHOP_KEY.*inside the worktree/) });
  expect(stack).toEqual([]);
});
test('a credential too short to scrub by value without mangling the record is BLOCKED, naming the variable, and nothing starts', async () => {
  const { host, stack } = loginHost();
  const up = await upStack(host, { run: 'run:TEST', folder: withLogin(['/bin/sh', '-c', 'printf test']) });
  expect(up).toMatchObject({ status: 'BLOCKED', cause: expect.stringMatching(/SHOP_KEY.*too short/) });
  expect(stack).toEqual([]);
});
test('a credential dotfile inside the worktree whose name starts with two dots is BLOCKED too', async () => {
  const { host, stack } = loginHost();
  const dir = repo('http://127.0.0.1:${web}/health');
  writeFileSync(join(dir, '..env'), 'SHOP_KEY=sk_test_in_checkout\n');
  writeFileSync(join(dir, '.deepbuild', 'done.yaml'), 'environment:\n  up: "true"\n  ports: [web]\n  ready: { http: "http://127.0.0.1:${web}/health", within: 1 }\n  credentials:\n    SHOP_KEY: { dotfile: ..env }\n');
  const up = await upStack(host, { run: 'run:TEST', folder: dir });
  expect(up).toMatchObject({ status: 'BLOCKED', cause: expect.stringMatching(/SHOP_KEY.*inside the worktree/) });
  expect(stack).toEqual([]);
});
test('a credential dotfile linked into the worktree from outside it is BLOCKED, since the agent reads it through the link', async () => {
  const { host, stack } = loginHost();
  const dir = repo('http://127.0.0.1:${web}/health');
  const outside = mkdtempSync(join(tmpdir(), 'dh332-outside-'));
  writeFileSync(join(outside, 'shop.env'), 'SHOP_KEY=sk_test_linked_in\n');
  symlinkSync(join(outside, 'shop.env'), join(dir, '.env'));
  writeFileSync(join(dir, '.deepbuild', 'done.yaml'), 'environment:\n  up: "true"\n  ports: [web]\n  ready: { http: "http://127.0.0.1:${web}/health", within: 1 }\n  credentials:\n    SHOP_KEY: { dotfile: .env }\n');
  const up = await upStack(host, { run: 'run:TEST', folder: dir });
  rmSync(outside, { recursive: true, force: true });
  expect(up).toMatchObject({ status: 'BLOCKED', cause: expect.stringMatching(/SHOP_KEY.*inside the worktree/) });
  expect(stack).toEqual([]);
});

test('a warm stack that could not open leaves neither of its folders once it is taken down', async () => {
  const dir = repo('http://127.0.0.1:${web}/health');
  writeFileSync(join(dir, '.deepbuild', 'done.yaml'), 'environment:\n  compose: compose.yaml\n  ports: [web]\n  ready: { http: "http://127.0.0.1:${web}/health", within: 1 }\n');
  // The stack's two folders are made under these: the hub's folder for its stacks, and the temp folder.
  const [hub, temp] = [join(dir, 'hub'), join(dir, 'tmp')];
  mkdirSync(temp);
  vi.stubEnv('TMPDIR', temp);
  // The hub found no Docker CLI, so nothing starts; the host knows no run of the stack's.
  const unknown = () => Promise.reject(Error('no such run'));
  const host = { ...noStart, wait: unknown, signal: unknown } as unknown as Host;
  const stack = new WarmStack({ host, compose: { dir: hub }, products: {} as WarmProducts, take: async () => ({ key: '' }), scrub: () => undefined });
  expect(await stack.open(dir)).toMatch(/no Docker CLI/);
  await downStack(host, stack.id);
  expect([readdirSync(join(hub, 'warm')), readdirSync(temp)]).toEqual([[], []]);
});

test("a warm run whose app never answers its health route has the app's run cleaned up, not only signalled", async () => {
  // A port the kernel just handed out and that was given back: nothing answers on it.
  const server = net.createServer();
  await new Promise<void>((resolve) => server.listen({ port: 0, host: '127.0.0.1' }, resolve));
  const port = (server.address() as net.AddressInfo).port;
  await new Promise((resolve) => server.close(resolve));
  const dir = repo('http://127.0.0.1:${web}/health');
  writeFileSync(join(dir, '.deepbuild', 'done.yaml'), 'environment:\n  up: "sleep 30"\n  ports: [web]\n  ready: { http: "http://127.0.0.1:${web}/health", within: 1 }\n');
  // The stand-in host starts nothing: a run ends when it is signalled, and the host keeps which runs it was asked to clean up.
  const runs = new Map<string, { ended: Promise<unknown>; end: () => void }>();
  const cleaned: string[] = [];
  const host = {
    name: 'test',
    start: async (spec: { run: string; leases?: { kind: string }[] }) => {
      let end = (): void => undefined;
      const ended = new Promise((resolve) => { end = () => resolve({ run: spec.run, code: null, signal: 'SIGTERM', evidence: { stdout: '', stderr: '' } }); });
      runs.set(spec.run, { ended, end });
      return { run: spec.run, status: 'started', pid: 1, pgid: 1, start: '0', leases: (spec.leases ?? []).map((l) => ({ kind: l.kind, key: String(port) })) };
    },
    wait: (run: string) => runs.get(run)!.ended,
    signal: async (run: string) => runs.get(run)!.end(),
    cleanup: async (run: string) => { cleaned.push(run); },
  } as unknown as Host;
  const stack = new WarmStack({ host, compose: { dir: join(dir, 'hub') }, products: {} as WarmProducts, take: async () => ({ key: '' }), scrub: () => undefined });
  try {
    expect(await stack.open(dir)).toBeUndefined();
    const served = await stack.serve({ run: 'run:01K0UN1T000000000000000000', folder: dir, worktree: dir, began: Date.now() });
    expect(served).toMatchObject({ cause: expect.stringContaining('/health') });
    const app = [...runs.keys()].find((run) => run !== stack.id)!;
    expect(cleaned).toEqual([app]);
  } finally {
    await downStack(host, stack.id);
  }
}, 30_000);

// Docker Desktop keeps its keychain credential helpers in the folder its CLI is in. A CLI that finds one on its PATH
// asks the keychain for every build's credentials, which the sandbox denies, so `docker compose build` fails (#2315).
test('a compose step finds the Docker CLI the hub found on its PATH, and no credential helper kept beside it', () => {
  fakeDocker('case "$1" in context) echo unix:///nonexistent.sock;; esac');
  const cli = process.env.PATH!.split(':')[0]!;
  writeFileSync(join(cli, 'docker-credential-osxkeychain'), '#!/bin/sh\nexit 1\n');
  chmodSync(join(cli, 'docker-credential-osxkeychain'), 0o755);
  const hub = mkdtempSync(join(tmpdir(), 'env-local-hub-'));
  dirs.push(hub);
  const kind = composeKind(hub);
  const env = kind.release!.env!;
  const found = (name: string): string => spawnSync('/bin/sh', ['-c', `command -v ${name}`], { env, encoding: 'utf8' }).stdout.trim();
  expect(found('docker-credential-osxkeychain'), 'the credential helper beside the CLI').toBe('');
  expect(found('docker'), 'the CLI on the step\'s PATH').not.toBe('');
  expect(realpathSync(found('docker'))).toBe(realpathSync(kind.docker!));
});

// A stand-in host that runs each step for real, on the machine; the stack's own run is one it doesn't know.
const machineHost = (): Host => {
  const unknown = () => Promise.reject(Error('no such run'));
  const exits = new Map<string, number | null>();
  return {
    name: 'test',
    start: async (spec: { run: string; argv: string[]; cwd: string; env?: Record<string, string>; output?: { stdout: (c: Buffer) => void } }) => {
      const ran = spawnSync(spec.argv[0]!, spec.argv.slice(1), { cwd: spec.cwd, env: spec.env });
      spec.output?.stdout(ran.stdout);
      exits.set(spec.run, ran.status);
      return { run: spec.run, status: 'started', pid: 1, pgid: 1, start: '0', leases: [] };
    },
    wait: async (run: string) => (exits.has(run) ? { run, code: exits.get(run) ?? null, signal: null, evidence: { stdout: '', stderr: '' } } : unknown()),
    signal: unknown,
  } as unknown as Host;
};

// Docker Desktop's VM shows each host folder it shares under /host_mnt, and `docker inspect` can give a bind's source as
// the VM sees it. The core places each bind by its host path, so read back as the VM's it's in no tree and the run uncounted.
test("a container's bind mount reads back as the folder on this machine it binds, not Docker Desktop's /host_mnt view of it", async () => {
  const dir = repo('http://127.0.0.1:${web}/health');
  const [init, data] = [join(dir, 'db', 'init'), join(dir, 'data')];
  mkdirSync(init, { recursive: true });
  mkdirSync(data);
  const tools = mkdtempSync(join(tmpdir(), 'env-local-docker-'));
  dirs.push(tools);
  const shown = [{ Config: { Image: 'postgres:16', Labels: { 'com.docker.compose.service': 'db' } }, Mounts: [
    { Type: 'bind', Source: `/host_mnt${init}`, Destination: '/docker-entrypoint-initdb.d' },
    { Type: 'bind', Source: data, Destination: '/data' },
    { Type: 'volume', Source: '/var/lib/docker/volumes/x/_data', Destination: '/var/lib/postgresql/data' }] }];
  writeFileSync(join(tools, 'inspect.json'), JSON.stringify(shown));
  writeFileSync(join(tools, 'docker'), `#!/bin/sh\ncase "$1" in context) echo unix:///nonexistent.sock;; ps) echo c1;; inspect) cat '${join(tools, 'inspect.json')}';; esac\n`);
  chmodSync(join(tools, 'docker'), 0o755);
  const host = machineHost();
  const stack = new WarmStack({ host, compose: { dir: join(dir, 'hub'), docker: join(tools, 'docker') }, products: {} as WarmProducts, take: async () => ({ key: '' }), scrub: () => undefined });
  try {
    stack.project = 'deep-c000';
    const { containers, mounts } = await stack.containers();
    expect(containers.map((c) => c.binds)).toEqual([[init, data]]);
    expect(mounts.map((m) => m.source)).toEqual([init, data]);
  } finally {
    await downStack(host, stack.id);
  }
});

// Docker Desktop shows a recreated container's new bind as the VM's path, so a service is removed and made anew, but
// only one whose container holds no anonymous volume: recreating is what carries an anonymous volume (an image's own
// VOLUME, say a database's data) over to the new container, and removing it would start that service empty.
test('a service whose container holds an anonymous volume is recreated, keeping it; one with none is removed and made anew', async () => {
  const dir = repo('http://127.0.0.1:${web}/health');
  const tools = mkdtempSync(join(tmpdir(), 'env-local-docker-'));
  dirs.push(tools);
  const calls = join(tools, 'calls');
  writeFileSync(join(tools, 'docker'), `#!/bin/sh\necho "$*" >> '${calls}'\ncase "$*" in\n  context*) echo unix:///nonexistent.sock;;\n  *" ps -aq db") echo id-db;;\n  *" ps -aq web") echo id-web;;\n  "inspect "*" id-db") echo "${'a'.repeat(64)} deep-c000_shared ";;\n  "inspect "*" id-web") echo "deep-c000_web-data ";;\nesac\n`);
  chmodSync(join(tools, 'docker'), 0o755);
  const host = machineHost();
  const stack = new WarmStack({ host, compose: { dir: join(dir, 'hub'), docker: join(tools, 'docker') }, products: {} as WarmProducts, take: async () => ({ key: '' }), scrub: () => undefined });
  try {
    stack.project = 'deep-c000';
    // up() reads the file for its bind mounts (#3377) before it starts anything; this one has none.
    writeFileSync(join(dir, 'compose.json'), '{}');
    const up = (stack as unknown as { up: (file: string, folder: string, services: string[]) => Promise<string | undefined> }).up.bind(stack);
    expect(await up(join(dir, 'compose.json'), dir, ['db', 'web'])).toBeUndefined();
    const ran = readFileSync(calls, 'utf8').trim().split('\n').filter((c) => / (rm|up) /.test(c)).map((c) => c.replace(/^.* (rm|up) /, '$1 '));
    expect(ran).toEqual(['rm -f web', "up -d --wait -t 3 --no-deps --no-build --pull never --force-recreate db web"]);
  } finally {
    await downStack(host, stack.id);
  }
});
test('a docker context inspect that failed is asked again once its hold has passed, never kept for the hub\'s life', () => {
  const marks = mkdtempSync(join(tmpdir(), 'env-local-inspected-'));
  dirs.push(marks);
  fakeDocker(`case "$1" in context) if [ -e '${marks}/once' ]; then echo unix:///nonexistent.sock; else touch '${marks}/once'; exit 1; fi;; esac`);
  const hub = mkdtempSync(join(tmpdir(), 'env-local-hub-'));
  dirs.push(hub);
  const kind = composeKind(hub);
  vi.useFakeTimers({ toFake: ['Date'] });
  try {
    expect(kind.release!.grant!.sockets).toEqual([]);
    vi.setSystemTime(Date.now() + 31_000);
    expect(kind.release!.grant!.sockets).toEqual(['/nonexistent.sock']);
  } finally {
    vi.useRealTimers();
  }
});

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { secretServiceStore } from '../../../packages/extension-host/src/index.ts';
import { REPO, WORK, besidesTheHelper, runToTheEnd, spawnsDuring, withoutGit } from './spawns.ts';

const B1 = 'B1 #4636.6960b8fe';
const INSIDE = process.env.DEEP_4636_INSIDE;
const IMAGE = 'deepbuild-headless-builder:secrets-4636';
const READER = '/opt/reader-4636';
const LINUX = join(WORK, 'linux');
const VALUE = 'mk/test+51f0c9= "quoted" and \\ spaced';
const OTHER = 'mk/second+7a21=';
const keyOf = (name: string): string => `deepbuild/acceptance-4636/${name}_${process.pid}`;

async function throughTheHelperOnly<T>(call: () => Promise<T>): Promise<T> {
  const run = await spawnsDuring(call);
  expect(besidesTheHelper(run.spawned), 'programs the store spawned besides the supervisor helper').toEqual([]);
  if (run.settled.status === 'rejected') throw run.settled.reason;
  return run.settled.value;
}

const secretTool = (args: string[], input?: string) => spawnSync(join(READER, 'secret-tool'), args, { encoding: 'utf8', input, timeout: 30_000 });
const sessionBusCall = (method: string, argument: string) =>
  spawnSync(join(READER, 'gdbus'), ['call', '--session', '--dest', 'org.freedesktop.secrets', '--object-path', '/org/freedesktop/secrets', '--method', `org.freedesktop.Secret.Service.${method}`, argument], { encoding: 'utf8', timeout: 30_000 });

function itemAsSecretToolSeesIt(key: string): { value: string | null; label: string | null; inTheDefaultCollection: boolean } {
  const lookup = secretTool(['lookup', 'service', 'deepbuild.secret', 'account', key]);
  const search = secretTool(['search', '--all', 'service', 'deepbuild.secret', 'account', key]);
  const collection = /'(\/[^']*)'/.exec(sessionBusCall('ReadAlias', 'default').stdout ?? '')?.[1];
  const items = [...(sessionBusCall('SearchItems', `{'service': 'deepbuild.secret', 'account': '${key}'}`).stdout ?? '').matchAll(/'(\/[^']*)'/g)].map((match) => match[1]!);
  return {
    value: lookup.status === 0 ? lookup.stdout : null,
    label: /^label = (.*)$/m.exec(search.stdout ?? '')?.[1] ?? null,
    inTheDefaultCollection: collection !== undefined && collection !== '/' && items.some((item) => item.startsWith(`${collection}/`)),
  };
}

describe.runIf(INSIDE === 'service')(`${B1} the Secret Service store on a session bus with an unlocked Secret Service`, () => {
  it(`${B1} the store keeps a value secret-tool reads under service deepbuild.secret and the key, labelled DeepBuild <key> in the default collection, replaces it on a second set and removes it, spawning nothing but the supervisor helper`, async () => {
    const store = secretServiceStore();
    const key = keyOf('kept');
    try {
      await throughTheHelperOnly(() => store.set(key, VALUE));
      expect(itemAsSecretToolSeesIt(key)).toEqual({ value: VALUE, label: `DeepBuild ${key}`, inTheDefaultCollection: true });
      await throughTheHelperOnly(() => store.set(key, OTHER));
      expect(itemAsSecretToolSeesIt(key).value, 'set again replaces the value').toBe(OTHER);
      await throughTheHelperOnly(() => store.delete(key));
      expect(itemAsSecretToolSeesIt(key).value, 'delete removes the item').toBeNull();
    } finally {
      secretTool(['clear', 'service', 'deepbuild.secret', 'account', key]);
    }
  });

  it(`${B1} the store reads a value secret-tool stored under service deepbuild.secret and the key, and reads a key nothing holds as undefined, spawning nothing but the supervisor helper`, async () => {
    const store = secretServiceStore();
    const key = keyOf('stored-outside');
    try {
      const stored = secretTool(['store', `--label=DeepBuild ${key}`, 'service', 'deepbuild.secret', 'account', key], VALUE);
      expect(stored.status, `secret-tool store: ${stored.stderr}`).toBe(0);
      expect(await throughTheHelperOnly(() => store.get(key))).toBe(VALUE);
      expect(await throughTheHelperOnly(() => store.get(keyOf('never-set')))).toBeUndefined();
    } finally {
      secretTool(['clear', 'service', 'deepbuild.secret', 'account', key]);
    }
  });
});

describe.runIf(INSIDE === 'nobus')(`${B1} the Secret Service store with no session bus`, () => {
  it(`${B1} with no session bus, get, set and delete each reject with an error naming the key, spawning nothing but the supervisor helper`, async () => {
    expect(process.env.DBUS_SESSION_BUS_ADDRESS, 'this run has a session bus address').toBeUndefined();
    expect(existsSync(join(process.env.XDG_RUNTIME_DIR ?? '/nonexistent-4636', 'bus')), 'this run has a bus in XDG_RUNTIME_DIR').toBe(false);
    const store = secretServiceStore();
    const key = keyOf('no-bus');
    const calls: [string, () => Promise<unknown>][] = [['get', () => store.get(key)], ['set', () => store.set(key, VALUE)], ['delete', () => store.delete(key)]];
    for (const [name, call] of calls) {
      const run = await spawnsDuring(call);
      expect(besidesTheHelper(run.spawned), `programs ${name} spawned besides the supervisor helper`).toEqual([]);
      expect(run.settled.status, `${name} with no session bus`).toBe('rejected');
      expect(String((run.settled as PromiseRejectedResult).reason), `${name}'s error`).toContain(key);
    }
  });
});

const CONTAINER_SCRIPT = String.raw`
cd /src
mkdir -p ${READER}
for program in secret-tool gdbus dbus-send busctl; do found=$(command -v "$program") && mv "$found" ${READER}/; done
npm ci --no-audit --no-fund >/reports/npm-ci.log 2>&1 || { echo npm-ci-failed >>/reports/steps.txt; exit 0; }
node packages/supervisor/build-helper.mjs >/reports/build-helper.log 2>&1 || { echo build-helper-failed >>/reports/steps.txt; exit 0; }
echo built >>/reports/steps.txt
KEYRING_PASSWORD=$(head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')
export KEYRING_PASSWORD
dbus-run-session -- sh -c 'printf %s "$KEYRING_PASSWORD" | gnome-keyring-daemon --unlock --components=secrets >/dev/null && DEEP_4636_INSIDE=service node node_modules/vitest/vitest.mjs run tests/acceptance/4636/secret-service.test.ts --reporter=json --outputFile.json=/reports/service.json' >/reports/service.log 2>&1
mkdir -p /tmp/no-bus-4636
env -u DBUS_SESSION_BUS_ADDRESS -u KEYRING_PASSWORD XDG_RUNTIME_DIR=/tmp/no-bus-4636 DEEP_4636_INSIDE=nobus node node_modules/vitest/vitest.mjs run tests/acceptance/4636/secret-service.test.ts --reporter=json --outputFile.json=/reports/nobus.json >/reports/nobus.log 2>&1
echo ran >>/reports/steps.txt
`;

const docker = (args: string[], timeout: number) => spawnSync('docker', ['--context', 'colima', ...args], { encoding: 'utf8', timeout, env: withoutGit() });
const lastLines = (path: string): string => (existsSync(path) ? readFileSync(path, 'utf8').trim().split('\n').slice(-25).join('\n') : `(no ${path})`);

function testsOfReport(path: string): { ran: number; failed: string[] } {
  if (!existsSync(path)) return { ran: 0, failed: [`no report at ${path}`] };
  const results = (JSON.parse(readFileSync(path, 'utf8')) as { testResults: { assertionResults: { title: string; status: string; failureMessages: string[] }[] }[] }).testResults.flatMap((file) => file.assertionResults);
  const ran = results.filter((test) => test.status !== 'skipped' && test.status !== 'pending' && test.status !== 'todo');
  return { ran: ran.length, failed: ran.filter((test) => test.status !== 'passed').map((test) => `${test.title}: ${(test.failureMessages[0] ?? '').split('\n').slice(0, 6).join(' | ')}`) };
}

describe.skipIf(INSIDE !== undefined)(`${B1} the Secret Service store in Linux`, () => {
  it(`${B1} in a Linux container with a headless Secret Service, the store's three checks pass: two on an unlocked Secret Service and one with no session bus`, async () => {
    const info = docker(['info', '--format', '{{.Architecture}}'], 60_000);
    if (info.status !== 0) throw Error(`BLOCKED: no container runtime answers (docker --context colima info: ${(info.stderr ?? info.error?.message ?? '').trim().split('\n').at(-1)}); B1 runs in Linux, which this host reaches only through colima`);
    if (docker(['image', 'inspect', '--format', '{{.Id}}', IMAGE], 60_000).status !== 0) throw Error(`BLOCKED: Docker holds no ${IMAGE}, and this suite never pulls one`);
    const reports = join(LINUX, 'reports');
    for (const folder of ['src', 'cargo-target', 'cargo-registry', 'npm-cache', 'reports']) mkdirSync(join(LINUX, folder), { recursive: true });
    for (const name of ['service.json', 'nobus.json', 'steps.txt', 'container-id']) rmSync(join(reports, name), { force: true });
    const copied = await runToTheEnd('rsync', ['-a', '--delete', '--exclude', '.git', '--exclude', 'node_modules', '--exclude', 'target', `${REPO}/`, `${join(LINUX, 'src')}/`], { timeout: 900_000 });
    expect(copied.status, `rsync of the checkout: ${copied.stderr}`).toBe(0);
    const run = await runToTheEnd('docker', ['--context', 'colima', 'run', '--rm', '--pull', 'never', '--user', '0', '--cidfile', join(reports, 'container-id'),
      '-v', `${join(LINUX, 'src')}:/src`, '-v', `${join(LINUX, 'cargo-target')}:/cargo-target`, '-v', `${join(LINUX, 'cargo-registry')}:/usr/local/cargo/registry`,
      '-v', `${join(LINUX, 'npm-cache')}:/npm-cache`, '-v', `${reports}:/reports`, '-w', '/src',
      '-e', 'CARGO_TARGET_DIR=/cargo-target', '-e', 'CARGO_INCREMENTAL=0', '-e', 'CARGO_PROFILE_DEV_DEBUG=0', '-e', 'npm_config_cache=/npm-cache', '-e', 'NO_COLOR=1',
      IMAGE, 'bash', '-c', CONTAINER_SCRIPT], { timeout: 2_700_000, env: withoutGit() });
    if (run.error || run.status === null) {
      const id = existsSync(join(reports, 'container-id')) ? readFileSync(join(reports, 'container-id'), 'utf8').trim() : '';
      if (id) docker(['rm', '-f', id], 120_000);
      throw Error(`BLOCKED: the container run didn't finish in 45 minutes (${run.error?.message ?? run.signal})`);
    }
    const steps = existsSync(join(reports, 'steps.txt')) ? readFileSync(join(reports, 'steps.txt'), 'utf8') : '';
    if (!steps) throw Error(`BLOCKED: the container wrote nothing to ${reports}, so colima doesn't share this checkout's folder (exit ${run.status}): ${run.stderr.trim().split('\n').slice(-5).join(' | ')}`);
    if (steps.includes('npm-ci-failed')) throw Error(`BLOCKED: npm ci failed in the container:\n${lastLines(join(reports, 'npm-ci.log'))}`);
    expect(steps.includes('build-helper-failed') ? lastLines(join(reports, 'build-helper.log')) : 'built', 'node packages/supervisor/build-helper.mjs in Linux').toBe('built');
    const service = testsOfReport(join(reports, 'service.json'));
    const noBus = testsOfReport(join(reports, 'nobus.json'));
    expect({ service: service.failed, noBus: noBus.failed }, `the container's runs:\n${lastLines(join(reports, 'service.log'))}\n${lastLines(join(reports, 'nobus.log'))}`).toEqual({ service: [], noBus: [] });
    expect([service.ran, noBus.ran], 'checks that ran on the Secret Service and with no session bus').toEqual([2, 1]);
  }, 3_000_000);
});

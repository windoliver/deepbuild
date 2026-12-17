import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, test } from 'node:test';
import assert from 'node:assert/strict';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const TRIAL = mkdtempSync('/tmp/deep-5310-');
after(() => rmSync(TRIAL, { recursive: true, force: true }));

let ran;

function builtTestBinary() {
  const build = spawnSync('cargo', ['test', '--locked', '-p', 'deep-app', '--test', 'acceptance_5310', '--no-run', '--message-format=json'], { cwd: REPO, encoding: 'utf8', timeout: 7_200_000, maxBuffer: 256 * 1024 * 1024 });
  assert.equal(build.status, 0, `cargo built deep-app's acceptance_5310\n${build.stderr.slice(-20_000)}`);
  const artifact = build.stdout.split('\n').filter((line) => line.startsWith('{')).map((line) => JSON.parse(line))
    .find((message) => message.reason === 'compiler-artifact' && message.target?.name === 'acceptance_5310' && message.executable);
  assert.ok(artifact, 'cargo named the acceptance_5310 executable');
  return artifact.executable;
}

function runOnAPrivateSecretService() {
  if (ran) return ran;
  const binary = builtTestBinary();
  const folders = Object.fromEntries(['home', 'data', 'config', 'cache', 'runtime'].map((name) => {
    const path = join(TRIAL, name);
    mkdirSync(path, { mode: 0o700 });
    return [name, path];
  }));
  const spawns = join(TRIAL, 'execve.log');
  const env = {
    PATH: process.env.PATH,
    HOME: folders.home,
    XDG_DATA_HOME: folders.data,
    XDG_CONFIG_HOME: folders.config,
    XDG_CACHE_HOME: folders.cache,
    XDG_RUNTIME_DIR: folders.runtime,
    KEYRING_PASSWORD: randomBytes(24).toString('hex'),
    DEEP_5310_PRIVATE_BUS: '1',
    DEEP_5310_BINARY: binary,
    DEEP_5310_SPAWNS: spawns,
  };
  const inner = 'printf %s "$KEYRING_PASSWORD" | gnome-keyring-daemon --unlock --components=secrets >/dev/null && unset KEYRING_PASSWORD && gdbus wait --session --timeout 20 org.freedesktop.secrets && strace -f -qq -e trace=execve,execveat -o "$DEEP_5310_SPAWNS" "$DEEP_5310_BINARY" --test-threads=1';
  const run = spawnSync('dbus-run-session', ['--', 'sh', '-c', inner], { cwd: REPO, env, encoding: 'utf8', timeout: 600_000, maxBuffer: 64 * 1024 * 1024 });
  ran = { said: `${run.stdout}\n${run.stderr}`, status: run.status, spawns: existsSync(spawns) ? readFileSync(spawns, 'utf8') : '' };
  return ran;
}

function passed(said, id) {
  const lines = said.split('\n').filter((line) => line.startsWith('test ') && line.includes(id));
  return lines.length > 0 && lines.every((line) => line.trimEnd().endsWith('... ok'));
}

test('#5310.75176100 the app moves its key into the Secret Service item service=deepbuild.device account=<hub root> labelled "DeepBuild device key" in the default collection, and no process of the run executes secret-tool', () => {
  const { said, spawns } = runOnAPrivateSecretService();
  assert.match(spawns, /execve\(".*acceptance_5310/, `strace recorded the test binary itself, so its record of every execve is live\n${said.slice(-20_000)}`);
  const secretTool = spawns.split('\n').filter((line) => /execve(at)?\(.*secret-tool"/.test(line));
  assert.deepEqual(secretTool, [], 'no execve of secret-tool, found or not');
  assert.ok(passed(said, '5310_75176100'), `the item test ran and passed\n${said.slice(-20_000)}`);
});

test('#5310.8db78579 on a host without secret-tool installed the app keeps its key in the Secret Service and reads back the key it holds', () => {
  assert.equal(existsSync('/usr/bin/secret-tool'), false, 'BLOCKED: this host has /usr/bin/secret-tool, so it is not the host the criterion names');
  const { said, status } = runOnAPrivateSecretService();
  assert.equal(said.split('\n').filter((line) => line.startsWith('test ') && line.includes('5310_8db78579')).length, 2, `both keeping tests ran\n${said.slice(-20_000)}`);
  assert.ok(passed(said, '5310_8db78579'), `both keeping tests passed\n${said.slice(-20_000)}`);
  assert.equal(status, 0, 'the whole binary passed');
});

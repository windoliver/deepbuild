import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { userInfo } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { appBinary, cleanup, failsWith, NODE, run, script, shown, tempDir, type Ran } from '../../41/app/helpers.ts';

afterAll(cleanup, 60_000);
const BUILD = 3_600_000;
const LAUNCHD_PATH = '/usr/bin:/bin:/usr/sbin:/sbin';
const DEEP_SETUP_LINE = "DeepBuild's hooks are in your agents' settings, watch-only until you approve a project's checks; deep setup --undo removes it all.";
const APP_THAT_RUNS_DEEP_ON_ITS_OWN_PATH = fileURLToPath(new URL('./twins/deep-app-runs-deep-on-its-own-path.mjs', import.meta.url));

interface Account { tmp: string; home: string; loginBin: string; ranLog: string; shellLog: string }

function makeTestAccountWithDeepAndNodeOnlyOnLoginPath(): Account {
  for (const dir of LAUNCHD_PATH.split(':')) {
    for (const name of ['deep', 'node']) if (existsSync(join(dir, name))) throw Error(`BLOCKED: ${join(dir, name)} is on launchd's PATH on this machine, so it can't stand for an account whose ${name} is only on the login shell's PATH`);
  }
  const tmp = tempDir();
  const home = join(tmp, 'h');
  const loginBin = join(tmp, 'login-bin');
  const ranLog = join(tmp, 'deep-ran.jsonl');
  mkdirSync(home, { recursive: true });
  script(join(loginBin, 'node'), `#!/bin/sh\nexec '${NODE}' "$@"\n`);
  script(join(loginBin, 'deep'), [
    '#!/usr/bin/env node',
    "const { appendFileSync } = require('node:fs');",
    `appendFileSync(${JSON.stringify(ranLog)}, JSON.stringify({ args: process.argv.slice(2), path: process.env.PATH }) + '\\n');`,
    "if (process.argv[2] === '--version') console.log('0.0.0');",
    `if (process.argv[2] === 'setup') console.log(${JSON.stringify(DEEP_SETUP_LINE)});`,
    '',
  ].join('\n'));
  for (const name of ['launchctl', 'systemctl', 'dead-launcher']) script(join(loginBin, name), '#!/bin/sh\nexit 0\n');
  const profile = `export PATH='${loginBin}':"$PATH"\n`;
  writeFileSync(join(home, '.zprofile'), profile);
  writeFileSync(join(home, '.bash_profile'), profile);
  return { tmp, home, loginBin, ranLog, shellLog: join(tmp, 'shell-started.log') };
}

function loginShellThatLogsEachStart(a: Account, real: string): string {
  return script(join(a.tmp, 'shells', real.split('/').at(-1)!), `#!/bin/sh\nprintf '%s\\n' "$*" >> '${a.shellLog}'\nexec ${real} "$@"\n`);
}

function setUpFromFinder(a: Account, shell: string, app: string): Promise<Ran> {
  const { username } = userInfo();
  const env = {
    HOME: a.home, USER: username, LOGNAME: username, TMPDIR: `${a.tmp}/`, SHELL: shell, PATH: LAUNCHD_PATH,
    DEEP_HUB_LAUNCHER: join(a.loginBin, 'dead-launcher'),
  };
  return run(app, ['--set-up'], { env, cwd: '/', timeoutMs: 150_000 }); // deadline: a Set up that never ends is killed by PID and fails, instead of holding the lane
}

const deepRuns = (a: Account) => (existsSync(a.ranLog) ? readFileSync(a.ranLog, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l) as { args: string[]; path: string }) : []);
const loginShellStarts = (a: Account) => (existsSync(a.shellLog) ? readFileSync(a.shellLog, 'utf8').trim().split('\n').filter(Boolean).length : 0);

async function expectSetUpFromFinderSucceeds(real: string, app: string): Promise<void> {
  const a = makeTestAccountWithDeepAndNodeOnlyOnLoginPath();
  const ran = await setUpFromFinder(a, loginShellThatLogsEachStart(a, real), app);
  if (ran.code !== 0) expect.fail(`#41 AC17 Set up from an app opened by Finder must succeed when deep and its runtime are on the login shell's PATH: ${shown(ran)}`);
  const runs = deepRuns(a);
  if (runs.length !== 1 || runs[0]!.args[0] !== 'setup') expect.fail(`#41 AC17 Set up must run the login shell's deep (${join(a.loginBin, 'deep')}) once, as deep setup: it ran ${JSON.stringify(runs)}`);
  expect(runs[0]!.path.split(':'), 'deep ran with the login shell\'s PATH, so its runtime was found').toContain(a.loginBin);
  expect(ran.stdout.trim().length, 'Set up says what it did in one line').toBeGreaterThan(0);
  expect(loginShellStarts(a), 'the login shell\'s PATH is read once at Set up').toBe(1);
}

describe('AC17 #41.fb18eabe Set up from an app opened by Finder', () => {
  for (const real of ['/bin/zsh', '/bin/bash']) {
    it(`AC17 #41.fb18eabe with ${real} as the login shell and deep and its runtime only on its PATH, Set up succeeds, running that deep with that runtime, reading the login shell once (redraft ac5)`, async () => {
      await expectSetUpFromFinderSucceeds(real, await appBinary());
    }, BUILD);
  }

  it('AC17 #41.fb18eabe (wrong program) an app that runs deep on its own launchd PATH instead of the login shell\'s fails the /bin/zsh test: Set up doesn\'t succeed (redraft ac5)', async () => {
    const app = script(join(tempDir(), 'deep-app'), `#!/bin/sh\nexec '${NODE}' '${APP_THAT_RUNS_DEEP_ON_ITS_OWN_PATH}' "$@"\n`);
    await failsWith(() => expectSetUpFromFinderSucceeds('/bin/zsh', app), /must succeed when deep and its runtime are on the login shell's PATH/);
  }, BUILD);
});

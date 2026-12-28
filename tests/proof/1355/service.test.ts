import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { MINUTE, REPO, blocked, cleanup, deep, makeWorld, own, parsed, requireOwnHome, requireWindows, shown, tilde, type World } from '../../acceptance/1355/helpers.ts';

const tasks: string[] = [];
const schtasks = (...args: string[]) => spawnSync('schtasks', args, { encoding: 'utf8', windowsHide: true });
afterEach(async () => {
  for (const task of tasks.splice(0)) { schtasks('/End', '/TN', task); schtasks('/Delete', '/TN', task, '/F'); }
  await cleanup();
}, 3 * MINUTE);

function registersTheTaskUnderATestsOwnName(w: World): string {
  const program = join(w.dir, 'registers-the-task.exe');
  try {
    execFileSync('rustc', ['--edition', '2021', '-C', 'target-feature=+crt-static', '-o', program, join(REPO, 'tests', 'proof', '1355', 'fixtures', 'registers-the-task.rs')], { cwd: REPO, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  } catch (error) {
    blocked(`rustc could not build the launcher this test hands the logon task to: ${tilde(String((error as { stderr?: unknown }).stderr ?? error)).slice(0, 400)}`);
  }
  return program;
}

const hubOf = async (w: World): Promise<number | undefined> => {
  const status = await deep(w, ['hub', 'status'], {}, MINUTE);
  return status.code === 0 ? Number(parsed(status.stdout.trim())?.pid) : undefined;
};
const until = async <T>(read: () => Promise<T | undefined>, ms: number): Promise<T | undefined> => {
  for (const deadline = Date.now() + ms; Date.now() < deadline;) {
    const value = await read();
    if (value !== undefined) return value;
    await new Promise((done) => setTimeout(done, 500)); // deadline: the pause between two reads of `until`'s poll, which its own `ms` ends
  }
  return undefined;
};

describe('#1355 the hub at login on Windows', () => {
  it('#1355 deep hub start writes a logon task Task Scheduler takes from you as you are, which starts the hub in this home, writes its log, and starts it again when it is killed', async () => {
    requireWindows();
    const w = makeWorld();
    await requireOwnHome(w);
    const task = `DeepBuild proof ${process.pid}`;
    tasks.push(task);
    const started = await deep(w, ['hub', 'start'], { DEEP_HUB_LAUNCHER: registersTheTaskUnderATestsOwnName(w), DH1355_TASK: task }, 3 * MINUTE);
    const first = await hubOf(w);
    if (first) own(first);
    expect(started.code, `deep hub start exits 0: ${shown(started)}`).toBe(0);
    expect(first, 'the hub the task started answers deep hub status in this home').toBeGreaterThan(0);
    const definition = readFileSync(join(w.root, 'hub-task.xml'), 'utf16le');
    expect(definition, 'the task starts at your logon, as you, with no time limit and on battery too').toMatch(/<LogonTrigger>[\s\S]*<LogonType>InteractiveToken<\/LogonType>[\s\S]*<RunLevel>LeastPrivilege<\/RunLevel>[\s\S]*<DisallowStartIfOnBatteries>false<\/DisallowStartIfOnBatteries>[\s\S]*<ExecutionTimeLimit>PT0S<\/ExecutionTimeLimit>/);
    expect(schtasks('/Query', '/TN', task).status, 'Task Scheduler holds the task').toBe(0);
    expect(existsSync(join(w.root, 'logs', 'hub.log')), 'the hub the task started has its log').toBe(true);
    process.kill(first!);
    const second = await until(async () => { const pid = await hubOf(w); return pid && pid !== first ? pid : undefined; }, MINUTE);
    if (second) own(second);
    expect(second, 'a hub killed is started again, as another process').toBeGreaterThan(0);
    schtasks('/End', '/TN', task);
    expect(await until(async () => ((await hubOf(w)) === undefined ? true : undefined), MINUTE), 'the task ended, no hub of it answers').toBe(true);
  }, 10 * MINUTE);

  it('#1355 with no launcher standing in, a home under a temp folder gets no logon task, and Task Scheduler is not asked', async () => {
    requireWindows();
    const w = makeWorld();
    await requireOwnHome(w);
    const held = (): boolean => schtasks('/Query', '/TN', 'DeepBuild hub').status === 0;
    const before = held();
    const started = await deep(w, ['hub', 'start'], {}, 3 * MINUTE);
    if (!before && held()) tasks.push('DeepBuild hub');
    expect(started.code, `deep hub start exits 3: ${shown(started)}`).toBe(3);
    expect(started.stderr, 'it says why').toMatch(/a temp home gets no login service/);
    expect(held(), 'Task Scheduler holds the task named DeepBuild hub only if it did before').toBe(before);
  }, 5 * MINUTE);
});

import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join, sep } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { CLI, MINUTE, NODE, REPO, blocked, cleanup, events, makeWorld, own, parsed, requireWindows, startHub, tilde } from '../../acceptance/1355/helpers.ts';

afterEach(cleanup, 3 * MINUTE);

const PIPES = ['', '', '.', 'pipe', ''].join(sep);
const POWERSHELL = join(process.env.SystemRoot ?? 'C:/Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');

function accessOf(pipe: string): { sddl: string; me: string } {
  const read = [
    '$stream = [System.IO.Pipes.NamedPipeClientStream].GetConstructor([type[]]@([string],[string],[System.IO.Pipes.PipeAccessRights],[System.IO.Pipes.PipeOptions],[System.Security.Principal.TokenImpersonationLevel],[System.IO.HandleInheritability]))',
    `$pipe = $stream.Invoke(@('.', '${pipe.slice(PIPES.length)}', [System.IO.Pipes.PipeAccessRights]'ReadData, ReadPermissions', [System.IO.Pipes.PipeOptions]::None, [System.Security.Principal.TokenImpersonationLevel]::None, [System.IO.HandleInheritability]::None))`,
    '$pipe.Connect(5000)',
    "$pipe.GetAccessControl().GetSecurityDescriptorSddlForm('Access')",
    '$pipe.Dispose()',
    '[System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value',
  ].join('; ');
  const [sddl, me] = execFileSync(POWERSHELL, ['-NoProfile', '-NonInteractive', '-Command', read], { encoding: 'utf8', windowsHide: true }).trim().split(/\s+/);
  return { sddl: sddl ?? '', me: me ?? '' };
}

describe('#1355 the hub on Windows: where its files live, its local socket, and deep-hook reaching it', () => {
  it('#1355 the hub keeps its files in DeepBuild under %LOCALAPPDATA%, none under the home, and listens on a named pipe whose one access entry is yours', async () => {
    requireWindows();
    const w = makeWorld();
    const hub = await startHub(w);
    expect(hub.socket.startsWith(PIPES), `the ready line's socket, ${hub.socket}, is a named pipe`).toBe(true);
    expect(['ledger.db', 'control.token'].filter((file) => !existsSync(join(w.root, file))), `the hub's record and control token are in ${tilde(w.root)}`).toEqual([]);
    expect(existsSync(join(w.home, '.deepbuild')), 'the hub wrote a .deepbuild folder under the home').toBe(false);
    const { sddl, me } = accessOf(hub.socket);
    expect(sddl.replaceAll(me, '<you>'), "the pipe's access list: protected, with full control for you and no entry for anyone else").toBe('D:P(A;;FA;;;<you>)');
  }, 10 * MINUTE);

  it('#1355 a tool call an agent hook hands to deep-hook reaches the hub over that pipe and is recorded', async () => {
    requireWindows();
    const hook = join(REPO, 'target', 'debug', 'deep-hook.exe');
    if (!existsSync(hook)) blocked('target/debug/deep-hook.exe is missing; run cargo build --locked -p deep-hook first');
    const w = makeWorld();
    const hub = await startHub(w);
    const call = { session_id: 'b1946ac9-2f0a-4c55-9f0e-1c2d3e4f5a6b', transcript_path: join(w.home, 'transcript.jsonl'), cwd: w.dir, hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'echo dh1355' } };
    const ran = spawnSync(hook, ['claude-code', 'PreToolUse'], { input: JSON.stringify(call), env: w.env, cwd: w.dir, encoding: 'utf8', windowsHide: true });
    expect(ran.status, `deep-hook exits 0 for a call no guard matches: ${tilde(ran.stderr).slice(0, 400)}`).toBe(0);
    const commands = async (): Promise<unknown[]> => (await events(hub)).filter((e) => e.kind === 'tool.before').map((e) => e.data.command);
    let recorded = await commands();
    for (const deadline = Date.now() + MINUTE; !recorded.length && Date.now() < deadline;) recorded = await commands();
    expect(recorded, "the hub's record holds the call's command once").toEqual(['echo dh1355']);
  }, 10 * MINUTE);

  it('#1355 a hub started with no console, as a launcher that detaches it starts it, is ready within half a minute, and stops once the process started is gone', async () => {
    requireWindows();
    const w = makeWorld();
    const started = spawn(NODE, [CLI, 'hub', 'run'], { cwd: w.dir, env: w.env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
    if (started.pid) own(started.pid);
    let said = '';
    let complained = '';
    started.stdout.setEncoding('utf8').on('data', (text: string) => { said += text; });
    started.stderr.setEncoding('utf8').on('data', (text: string) => { complained += text; });
    await new Promise<void>((done) => {
      const look = (): void => { if (said.includes('\n')) done(); };
      started.stdout.on('data', look);
      look();
      setTimeout(done, MINUTE / 2); // deadline: only bounds the wait for the hub's ready line
    });
    const ready = parsed(said.split('\n')[0] ?? '');
    expect(ready?.ready, `the hub with no console says it is ready within half a minute: ${tilde(complained).slice(-600)}`).toBe(true);
    const hub = Number(ready?.pid);
    const runs = (): boolean => { try { process.kill(hub, 0); return true; } catch { return false; } };
    expect(runs(), 'the hub the ready line names is running').toBe(true);
    process.kill(started.pid!);
    for (const deadline = Date.now() + MINUTE; runs() && Date.now() < deadline;) await new Promise((done) => setTimeout(done, 100)); // deadline: the pause between two checks that the hub runs, a poll its own one-minute deadline ends
    expect(runs(), 'once the process the launcher started is gone, no hub of it is left running').toBe(false);
  }, 10 * MINUTE);
});

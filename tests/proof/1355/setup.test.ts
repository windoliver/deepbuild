import { generateKeyPairSync } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { CLI, MINUTE, NODE, built, cleanup, deep, makeWorld, own, requireOwnHome, requireWindows, shown } from '../../acceptance/1355/helpers.ts';

afterEach(cleanup, 3 * MINUTE);

const NEWLINE = String.fromCharCode(10);
const INSTALLS_A_STAND_IN_WHERE_THE_AGENTS_INSTALLER_PUTS_IT = [
  "$bin = Join-Path $env:USERPROFILE '.local/bin'",
  'New-Item -ItemType Directory -Force -Path $bin | Out-Null',
  "Copy-Item -Path $env:DH1355_STAND_IN -Destination (Join-Path $bin 'claude.exe')",
].join(NEWLINE);

const ANSWERS_ENROLL_WITH_A_KEY_AS_WINDOWS_HELLO_WOULD = "console.log(JSON.stringify({ public_key: process.env.DH1355_PUBLIC_KEY }));";

describe('#1355 deep setup on Windows', () => {
  it('#1355 in a home with no agent, setup installs one with its installer, adds DeepBuild to it, starts the hub through the login service, and says it finished', async () => {
    requireWindows();
    const w = makeWorld();
    await requireOwnHome(w);
    const launched = join(w.dir, 'launched');
    const installer = join(w.dir, 'installer.ps1');
    writeFileSync(installer, INSTALLS_A_STAND_IN_WHERE_THE_AGENTS_INSTALLER_PUTS_IT);
    writeFileSync(join(w.dir, 'enroll'), ANSWERS_ENROLL_WITH_A_KEY_AS_WINDOWS_HELLO_WOULD);
    const key = generateKeyPairSync('rsa', { modulusLength: 2048 }).publicKey.export({ type: 'spki', format: 'der' }).toString('base64url');
    const setup = await deep(w, ['setup'], { DEEP_HUB_LAUNCHER: built(w, 'launcher'), DH1355_NODE: NODE, DH1355_CLI: CLI, DH1355_LAUNCHED: launched, DEEP_HUB_TEST_INSTALLER: installer, DH1355_STAND_IN: built(w, 'no-proof'), DEEP_HUB_TEST_HELLO: NODE, DH1355_PUBLIC_KEY: key }, 5 * MINUTE);
    for (const pid of existsSync(launched) ? readFileSync(launched, 'utf8').split(NEWLINE).map(Number).filter((n) => n > 0) : []) own(pid);
    expect(setup.code, `deep setup exits 0: ${shown(setup)}`).toBe(0);
    expect(setup.stdout, 'it says the agent was installed and the hub starts at login').toMatch(/Claude Code is installed with its maker's own installer[\s\S]*the hub starts at login/);
    expect(existsSync(join(w.home, '.local', 'bin', 'claude.exe')), "the agent's program is where its installer puts it on Windows").toBe(true);
    const settings = JSON.parse(readFileSync(join(w.home, '.claude', 'settings.json'), 'utf8')) as { hooks?: Record<string, { hooks: { command: string; args?: string[] }[] }[]>; statusLine?: { command?: string } };
    const startedBy = (event: string) => (settings.hooks?.[event] ?? []).flatMap((group) => group.hooks).map((entry) => [/deep-hook\.exe$/.test(entry.command), entry.args]);
    expect([startedBy('PreToolUse'), startedBy('Stop')], "Claude Code starts deep-hook's Windows program itself for a tool call and for a stop, with no shell between, so it runs with Git Bash or without").toEqual([[[true, ['claude-code', 'PreToolUse']]], [[true, ['claude-code', 'Stop']], [true, ['claude-code', 'waiter']]]]);
    const [forwarder = '', ...words] = (settings.statusLine?.command ?? '').split(' ');
    expect([words, forwarder.endsWith('/deep-hook.exe'), [String.fromCharCode(39), String.fromCharCode(34), String.fromCharCode(92)].some((mark) => forwarder.includes(mark))], 'the status line forwarder is a line Git Bash and PowerShell both run: the program by forward slashes, no quote, no backslash').toEqual([['statusline'], true, false]);
    expect(existsSync(join(w.root, 'setup-finished.json')), 'setup recorded that it finished, under DeepBuild in %LOCALAPPDATA%').toBe(true);
    const devices = JSON.parse(readFileSync(join(w.root, 'devices.json'), 'utf8')) as { name: string; kind?: string; public_key: string }[];
    expect(devices.map((device) => [device.name, device.kind, device.public_key]), 'setup recorded the key Windows Hello made, as the one device that confirms you').toEqual([['Windows Hello on this PC', 'enclave', key]]);
    const status = await deep(w, ['hub', 'status'], {}, MINUTE);
    expect(status.code, `the hub the login service started answers deep hub status: ${shown(status)}`).toBe(0);
  }, 10 * MINUTE);
});

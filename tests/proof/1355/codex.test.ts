import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { CLI, MINUTE, NODE, REPO, built, cleanup, deep, events, makeWorld, own, parsed, requireOwnHome, requireWindows, shown, start, tilde, until, type Hub } from '../../acceptance/1355/helpers.ts';

afterEach(cleanup, 3 * MINUTE);

const NEWLINE = String.fromCharCode(10);
const HOOKED = ['SessionStart', 'UserPromptSubmit', 'PreToolUse', 'Stop'];

describe('#1355 Codex on Windows', () => {
  it("#1355 in a home that holds Codex's folder, setup adds DeepBuild's hooks and MCP server to it; run as Codex runs a hook's line, each is answered live and names the agent above the command processor, so the hub reads the session gone when that agent ends", async () => {
    requireWindows();
    const w = makeWorld();
    await requireOwnHome(w);
    mkdirSync(join(w.home, '.codex'));
    const launched = join(w.dir, 'launched');
    const installer = join(w.dir, 'installer.ps1');
    writeFileSync(installer, ["$bin = Join-Path $env:USERPROFILE '.local/bin'", 'New-Item -ItemType Directory -Force -Path $bin | Out-Null', "Copy-Item -Path $env:DH1355_STAND_IN -Destination (Join-Path $bin 'claude.exe')"].join(NEWLINE));
    writeFileSync(join(w.dir, 'enroll'), 'console.log(JSON.stringify({ public_key: process.env.DH1355_PUBLIC_KEY }));');
    const key = generateKeyPairSync('rsa', { modulusLength: 2048 }).publicKey.export({ type: 'spki', format: 'der' }).toString('base64url');
    const setup = await deep(w, ['setup'], { DEEP_HUB_LAUNCHER: built(w, 'launcher'), DH1355_NODE: NODE, DH1355_CLI: CLI, DH1355_LAUNCHED: launched, DEEP_HUB_TEST_INSTALLER: installer, DH1355_STAND_IN: built(w, 'no-proof'), DEEP_HUB_TEST_HELLO: NODE, DH1355_PUBLIC_KEY: key }, 5 * MINUTE);
    for (const pid of existsSync(launched) ? readFileSync(launched, 'utf8').split(NEWLINE).map(Number).filter((n) => n > 0) : []) own(pid);
    expect([setup.code, /Codex was left out/.test(setup.stderr)], `deep setup exits 0 and leaves Codex in: ${shown(setup)}`).toEqual([0, false]);

    const hooksFile = join(w.home, '.codex', 'hooks.json');
    const hooks = (JSON.parse(readFileSync(hooksFile, 'utf8')) as { hooks: Record<string, { hooks: { command: string }[] }[]> }).hooks;
    const fixed = join(w.root, 'bin', 'deep-hook.cmd');
    expect(HOOKED.map((event) => hooks[event]?.[0]?.hooks[0]?.command), "each entry is a line the command processor runs: the root's fixed deep-hook in double quotes, then codex and the hook").toEqual(HOOKED.map((event) => `"${fixed}" codex ${event}`));
    expect(readFileSync(join(w.home, '.codex', 'config.toml'), 'utf8'), "Codex's config names DeepBuild's MCP server").toContain('[mcp_servers.deep]');

    const hub: Hub = { socket: String(parsed(readFileSync(`${launched}.out`, 'utf8').split(NEWLINE)[0]!)?.socket), root: w.root };
    const session = randomUUID();
    const told = join(w.dir, 'agent.json');
    const agent = start(NODE, [join(REPO, 'tests', 'proof', '1355', 'fixtures', 'runs-hooks-as-codex.mjs'), hooksFile, session, w.dir, told], w.dir, w.env, ['pipe', 'ignore', 'ignore']);
    expect(await until(() => existsSync(told), 2 * MINUTE), 'the stand-in for Codex ran its two hooks').toBe(true);
    const ran = JSON.parse(readFileSync(told, 'utf8')) as { pid: number; ran: { event: string; status: number; stderr: string }[] };
    expect(ran.ran.map((hook) => [hook.event, hook.status, tilde(hook.stderr).trim()]), 'each hook ran through the command processor, exited 0 and was answered within its time').toEqual([['SessionStart', 0, ''], ['UserPromptSubmit', 0, '']]);
    agent.kill();
    const gone = async (): Promise<unknown[]> => (await events(hub)).filter((e) => e.kind === 'session.gone').map((e) => e.data.pid);
    let named = await gone();
    for (const deadline = Date.now() + 2 * MINUTE; !named.length && Date.now() < deadline;) { await new Promise((done) => setTimeout(done, 1000)); named = await gone(); } // deadline: the pause between two reads of the record, a poll its own two-minute deadline ends
    expect(named, 'the hub reads the session gone once the agent that ran the hooks ends, and names that agent, not the command processor between').toEqual([ran.pid]);
  }, 15 * MINUTE);
});

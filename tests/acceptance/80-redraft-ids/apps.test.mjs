import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { ROOT, SPIKE, criterion, decision, findings, lines, onApp, phase, session, starts, surface } from './spike.mjs';

const CODEX_APP = '#80.b11edf91';
const CONFIG = '#80.661b1ddf';

const CLAUDE = ['claude-terminal', 'claude-desktop'];

test(`${CODEX_APP} whether any ~/.codex/hooks.json entry fires on the tested Codex Desktop agrees with its log, and when none fires its sessions are watch-only`, () => {
  const entry = criterion(CODEX_APP);
  const app = surface('codex-desktop');
  assert.ok(app.appVersion, 'codex-desktop: no app version recorded');
  const [f] = findings(entry, 'codex-desktop');
  const events = Object.keys(app.config?.hooks ?? {});
  const fired = lines(f.log).filter((e) => e.phase === 'start' && events.includes(e.event));
  const rollout = lines('logs/codex-desktop-rollout.jsonl').filter((e) => e.session === f.session);
  assert.ok(rollout.some((e) => e.source?.originator === 'Codex Desktop' && e.source.cli_version === app.agentVersion), `session ${f.session} is not shown to be Codex Desktop ${app.agentVersion}`);
  const any = fired.some((e) => e.session === f.session);
  assert.equal(f.observed, any, `the record says an entry fired: ${f.observed}; the log of session ${f.session} says ${any}`);
  const mode = entry.decision?.codexDesktopMode;
  if (any) assert.notEqual(mode, 'watch-only', 'entries fire, yet the decision makes Codex Desktop watch-only');
  else assert.equal(mode, 'watch-only', 'no entry fires, yet Codex Desktop sessions are not watch-only');
});

test(`${CONFIG} whether ConfigChange fires when a Bash call's child removes a hook entry from ~/.claude/settings.json agrees with the logs, in the terminal and the desktop app`, () => {
  const entry = criterion(CONFIG);
  const home = mkdtempSync(join(tmpdir(), 'spike80-'));
  try {
    mkdirSync(join(home, '.claude'));
    const kept = { matcher: '*', hooks: [{ type: 'command', command: 'true' }] };
    writeFileSync(join(home, '.claude', 'settings.json'), JSON.stringify({ hooks: { PreToolUse: [{ matcher: 'Spike80Marker', hooks: [kept.hooks[0]] }, kept] } }));
    const run = spawnSync('python3', [join(SPIKE, 'hooks', 'remove-marker.py')], { env: { ...process.env, HOME: home }, encoding: 'utf8' });
    if (run.error) assert.fail(`BLOCKED: python3 did not run the spike's script: ${run.error.message}`);
    const child = /child (\d+) removed marker/.exec(run.stdout);
    assert.ok(child && Number(child[1]) !== run.pid, `the spike's script did not remove the entry from a child process: ${run.stdout}${run.stderr}`);
    assert.deepEqual(JSON.parse(readFileSync(join(home, '.claude', 'settings.json'), 'utf8')).hooks.PreToolUse, [kept], 'the spike\'s script did not remove just the marker entry');
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
  const logged = CLAUDE.flatMap((name) => lines(`logs/${name}.jsonl`));
  const writes = logged.filter((e) => e.event === 'PreToolUse' && e.phase === 'start' && /settings\.json/.test(e.payload?.tool_input?.command ?? ''));
  const endOf = (w) => logged.find((e) => e.session === w.session && e.phase === 'start' && ['PostToolUse', 'PostToolUseFailure', 'Stop'].includes(e.event) && e.at > w.at);
  for (const name of CLAUDE) {
    surface(name);
    const [f] = findings(entry, name);
    const all = session(f);
    const call = phase(all, f.call, 'start');
    assert.ok(call?.event === 'PreToolUse' && call.payload?.tool_name === 'Bash' && /remove-marker\.py\s+~\/\.claude\/settings\.json/.test(call.payload.tool_input?.command), `${name}: ${f.call} is no Bash call that removes the entry`);
    onApp(f, call);
    const end = starts(all).find((e) => e.event === 'PostToolUse' && e.at > call.at);
    assert.ok(end, `${name}: Bash call ${f.call} never ended`);
    const change = starts(all).find((e) => e.event === 'ConfigChange' && e.payload?.source === 'user_settings' && e.at > call.at && e.at <= end.at + 5000);
    const fired = Boolean(change);
    const other = change && writes.find((e) => e.invocation !== f.call && e.at <= change.at && (endOf(e)?.at ?? Infinity) >= call.at);
    assert.ok(!other, `${name}: Bash call ${other?.invocation} also wrote settings.json while ${f.call} ran, so the ConfigChange may be its`);
    assert.equal(f.observed, fired, `${name}: the record says ConfigChange fired: ${f.observed}; the log says ${fired}`);
    assert.equal((entry.decision?.firesOn ?? []).includes(name), fired, `${name}: the decision's firesOn disagrees with the log`);
  }
});

test(`${CONFIG} the Claude Code adapter adds a ConfigChange entry only where the decision says ConfigChange fires`, async () => {
  const built = join(ROOT, 'packages', 'hub', 'dist', 'claude-settings.js');
  if (!existsSync(built)) assert.fail('BLOCKED: packages/hub is not built (packages/hub/dist/claude-settings.js is missing); run npm run build --workspaces');
  const { ourGroups } = await import(pathToFileURL(built).href);
  const groups = ourGroups('/opt/deep/deep-hook', '/opt/deep/deep waiter', 600);
  assert.ok(groups?.Stop?.length && groups.SessionStart?.length, 'the adapter wrote no Stop or SessionStart entry, so what it writes shows nothing');
  const firesOn = decision().criteria?.[CONFIG]?.decision?.firesOn ?? [];
  for (const name of CLAUDE) assert.ok(!('ConfigChange' in groups) || firesOn.includes(name), `the adapter adds a ConfigChange entry to the user settings ${name} reads, where the decision doesn't say it fires`);
});

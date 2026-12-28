import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { askSources, openAsks, type AskKind } from '../../../packages/asks/src/index.ts';
import { openRecord, ulid, type Connection } from '../../../packages/record/src/index.ts';
import { withDeclared } from '../declared.ts';
import { withPlans } from '../plans.ts';
import { AC3, MINUTE, NODE, POWERSHELL, REPO, blocked, cargoBinary, cleanup, freshHome, requireWindows, run, start, stopOwned, tilde, type Home } from './helpers.ts';

afterEach(stopOwned);
afterAll(cleanup);

const CLI = join(REPO, 'packages', 'cli', 'dist', 'main.js');
const SESSIONS = 5;
const ASKS = 3;
const MAC_LINE = '3 asks need you';
const SESSIONS_LINE = '5 asks need you';

const app = (): Promise<string> => cargoBinary('deep-app', ['-p', 'deep-app', '--bin', 'deep-app'], 'deep-app');
const plantedApp = (): Promise<string> => cargoBinary('deep-app', ['-p', 'deep-app', '--bin', 'deep-app', '--features', 'env-plants'], 'deep-app-env-plants');

interface World { home: Home; env: NodeJS.ProcessEnv }
function world(): World {
  const home = freshHome();
  const KEPT_OUT = /^(DEEP_|XDG_|CLAUDE|CODEX|ANTHROPIC_|OPENAI_|AWS_BEARER|GH_|GITHUB_|GIT_|NODE_OPTIONS$|LANG|LC_)/i;
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) if (!KEPT_OUT.test(key) && !Object.keys(home.env).some((k) => k.toUpperCase() === key.toUpperCase())) env[key] = value;
  return { home, env: { ...env, ...home.env, PATH: process.env.PATH ?? '', LANGUAGE: 'en', GIT_CONFIG_NOSYSTEM: '1' } };
}

async function seedRecord(w: World): Promise<void> {
  mkdirSync(w.home.root, { recursive: true });
  const now = Date.now();
  const record = await openRecord({ path: join(w.home.root, 'ledger.db'), now: () => now });
  try {
    const asks = withDeclared(withPlans(await openAsks({ record, now: () => now, deliver: () => undefined })));
    const kind: AskKind = 'authority';
    for (let i = 0; i < SESSIONS; i++) {
      const session = randomUUID();
      const branch = `feature/tray-${i}`;
      const worktree = join(w.home.dir, `w${i}`);
      mkdirSync(worktree);
      await record.append({ writer: 'hook', actor: 'you', scope: 'you', session, project: 'shop', agent: 'claude-code' }, { v: 1, id: ulid(now), kind: 'session.start', ts: now, data: { agent: 'claude-code', worktree, branch, thread: session } });
      if (i >= ASKS) continue;
      const core: Connection = { writer: 'core', actor: 'you', scope: 'you', session, project: 'shop' };
      await asks.raise(core, askSources().find((row) => row.kind === kind)!.source, {
        kind, question: `Push ${branch} to origin?`, options: [{ id: 'approve', label: 'Push it', decision: 'allow' }, { id: 'decline', label: 'Hold the push', decision: 'deny' }],
        recommended: null, deadline: now + 24 * 60 * MINUTE, fallback: 'you', default: 'decline', provisional: false, owner: 'you',
        key: createHash('sha256').update(`authority:${branch}`).digest('hex'), pinned_to: { kind: 'evidence', ref: createHash('sha256').update(branch).digest('hex') },
      });
    }
  } finally {
    await record.close();
  }
}

async function startHub(w: World): Promise<void> {
  if (!existsSync(CLI)) blocked('packages/cli/dist/main.js is missing; run npm run build --workspaces first');
  const answering = await run(NODE, [CLI, 'hub', 'status'], { cwd: w.home.dir, env: w.env, ms: 3 * MINUTE });
  if (answering.code === 0) blocked("a hub already answers in this test's new home, so this build reads another home than the one its environment names; nothing was started");
  const hub = start(NODE, [CLI, 'hub', 'run'], { cwd: w.home.dir, env: w.env });
  let out = '';
  let err = '';
  hub.stderr!.setEncoding('utf8').on('data', (text: string) => { err = `${err}${text}`.slice(-4000); });
  const ready = await new Promise<boolean>((resolve) => {
    const bound = setTimeout(() => resolve(false), 2 * MINUTE);
    hub.stdout!.setEncoding('utf8').on('data', (text: string) => {
      out += text;
      if (out.includes('\n')) { clearTimeout(bound); resolve(/"ready":true/.test(out.split('\n')[0]!)); }
    });
    hub.on('close', () => { clearTimeout(bound); resolve(false); });
  });
  if (!ready) blocked(`no hub starts in this test's home: deep hub run said ${JSON.stringify(tilde(err.trim() || out.trim()).slice(-600))}`);
}

const TRAY = `
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$A = [System.Windows.Automation.AutomationElement]
$S = [System.Windows.Automation.TreeScope]
$C = [System.Windows.Automation.PropertyCondition]
$say = { param($e) [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($e.Current.Name)) }
$taskbar = $A::RootElement.FindFirst($S::Children, (New-Object $C($A::ClassNameProperty, 'Shell_TrayWnd')))
if (-not $taskbar) { exit 3 }
foreach ($e in $taskbar.FindAll($S::Descendants, (New-Object $C($A::AutomationIdProperty, 'NotifyItemIcon')))) { & $say $e }
$more = $taskbar.FindAll($S::Descendants, (New-Object $C($A::AutomationIdProperty, 'SystemTrayIcon'))) | Where-Object { $_.Current.Name -eq 'Show Hidden Icons' } | Select-Object -First 1
if ($more) {
  $flip = $more.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern)
  $flip.Invoke()
  Start-Sleep -Milliseconds 700
  $flyout = $A::RootElement.FindFirst($S::Children, (New-Object $C($A::ClassNameProperty, 'TopLevelWindowForOverflowXamlIsland')))
  if ($flyout) { foreach ($e in $flyout.FindAll($S::Descendants, (New-Object $C($A::AutomationIdProperty, 'NotifyItemIcon')))) { & $say $e } }
  $flip.Invoke()
}
`;
function trayIcons(): string[] {
  let listed: string;
  try {
    listed = execFileSync(POWERSHELL, ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(TRAY, 'utf16le').toString('base64')], { encoding: 'utf8', windowsHide: true, timeout: MINUTE });
  } catch (error) {
    return blocked(`the taskbar's notification area can't be read through UI Automation (it needs a signed-in desktop): ${tilde(String(error)).slice(0, 400)}`);
  }
  return listed.split(/\r?\n/).filter(Boolean).map((line) => Buffer.from(line, 'base64').toString('utf8').replace(/\s+/g, ' ').trim());
}

async function trayWith(binary: string, w: World, plant?: string): Promise<{ before: string[]; after: string[] }> {
  const before = trayIcons();
  start(binary, [], { cwd: w.home.dir, env: { ...w.env, ...(plant ? { DEEP_HUB_PLANT: plant } : {}) } });
  const deadline = Date.now() + 2 * MINUTE;
  let after = trayIcons();
  while (Date.now() < deadline && !after.some((name) => !before.includes(name) && /asks? needs? you|Nothing needs you/.test(name))) {
    await new Promise((turn) => setTimeout(turn, 3000));
    after = trayIcons();
  }
  return { before, after };
}

function trayProblems(t: { before: string[]; after: string[] }): string[] {
  const came = t.after.filter((name) => !t.before.includes(name));
  return came.some((name) => name.includes(MAC_LINE)) ? [] : [`no icon the app put in the tray shows "${MAC_LINE}", the line the Mac's menu bar shows for this record; the icons that came with the app say ${JSON.stringify(came)}`];
}

async function seeded(): Promise<World> {
  const w = world();
  await seedRecord(w);
  await startHub(w);
  return w;
}

describe(`${AC3} The tray shows the count the Mac's menu bar shows`, () => {
  it(`${AC3} with ${ASKS} asks open across ${SESSIONS} sessions on a running hub, the app's icon in the tray says "${MAC_LINE}"`, async () => {
    requireWindows();
    const binary = await app();
    const w = await seeded();
    expect(trayProblems(await trayWith(binary, w))).toEqual([]);
  }, 120 * MINUTE);

  it(`${AC3} (wrong program) an app whose count counts sessions, not asks, shows "${SESSIONS_LINE}" in the tray, and the check fails it`, async () => {
    requireWindows();
    const binary = await plantedApp();
    const w = await seeded();
    const t = await trayWith(binary, w, 'menu-bar-counts-sessions');
    const came = t.after.filter((name) => !t.before.includes(name));
    if (!came.some((name) => name.includes(SESSIONS_LINE))) blocked(`the planted app put no icon in the tray saying "${SESSIONS_LINE}", so the check can't be read on it; the icons that came with it say ${JSON.stringify(came)}`);
    expect(trayProblems(t).join('; '), 'the check names what the planted tray shows').toContain(SESSIONS_LINE);
  }, 120 * MINUTE);
});

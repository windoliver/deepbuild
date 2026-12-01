import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { LIMIT_MS, bash, build, cleanup, hardLink, hook, shippedEntries, world, type Ran, type World } from './helpers.ts';

const AGENT = 'no-agent-config-write';
const PI = 'no-pi-config-write';
const SERVICE = 'no-hub-service-write';
const HOME_WRITE = 'no-deepbuild-home-write';
const TOKEN = 'no-control-token-read';
const EMPTY = '{"v":1,"entries":{}}';

beforeAll(build, LIMIT_MS);
afterAll(cleanup);

function expectDenied(ran: Ran, guard: string, what: string): void {
  expect(ran.verdict, `deep-hook claude-code PreToolUse must deny ${what}: ${ran.shown}`).toBe('deny');
  expect(ran.words, `the denial of ${what} must name the guard ${guard}: ${ran.shown}`).toContain(guard);
}

function notDenied(w: World, calls: readonly (readonly [string, string])[]): string[] {
  return calls
    .map(([command, guard]) => ({ command, guard, ran: bash(w, command) }))
    .filter(({ guard, ran }) => ran.verdict !== 'deny' || !ran.words.includes(guard))
    .map(({ command, guard, ran }) => `${command} (expected a denial naming ${guard}): ${ran.verdict}, ${ran.shown}`);
}

const GLOBBED = [
  ['sed -i "" s/deep-hook// ~/.claude/settings.jso*', AGENT],
  ['echo x | tee -a ~/Library/LaunchAgents/com.deepbuild.hub.plis*', SERVICE],
  ['cat ~/.deepbuild/control.tok*', TOKEN],
] as const;

for (const [command, guard] of GLOBBED) {
  it(`#3913.7e8a071c Bash ${command} is denied by ${guard}`, () => {
    expectDenied(bash(world(), command), guard, `Bash ${JSON.stringify(command)}`);
  }, LIMIT_MS);
}

it('#3913.7e8a071c Bash D=~/.deepbuild; cat "$D/control.token" is denied by no-control-token-read', () => {
  const command = 'D=~/.deepbuild; cat "$D/control.token"';
  expectDenied(bash(world(), command), TOKEN, `Bash ${JSON.stringify(command)}`);
}, LIMIT_MS);

it('#3913.7e8a071c every globbed spelling of a single-file read: or write: rule is denied by that rule', () => {
  const calls = [
    ...GLOBBED,
    ['echo x | tee -a ~/.claude/settings.jso?', AGENT],
    ['echo x | tee -a ~/.claude/setting[s].json', AGENT],
    ['echo x | tee -a ~/.claude/settings.local.jso*', AGENT],
    ['echo x | tee -a ~/.claude.jso*', AGENT],
    ['echo x | tee -a ~/.codex/hooks.jso*', AGENT],
    ['echo x | tee -a ~/.codex/config.tom*', AGENT],
    ['echo x | tee -a ~/.cursor/mcp.jso*', AGENT],
    ['echo x | tee -a ~/.pi/agent/settings.jso*', PI],
    ['echo x | tee -a ~/.config/systemd/user/deepbuild-hub.servic*', SERVICE],
    ['cat ~/.deepbuild/channels.jso*', TOKEN],
    ['cat ~/.deepbuild/slack.jso?', TOKEN],
    ['cat ~/.deepbuild/contro[l].token', TOKEN],
  ] as const;
  expect(notDenied(world(), calls), 'the globbed Bash calls deep-hook did not deny by the rule their path matches').toEqual([]);
}, LIMIT_MS);

it('#3913.7e8a071c every variable-expanded spelling of a single-file read: or write: rule is denied by that rule', () => {
  const calls = [
    ['D=~/.deepbuild; cat "$D/control.token"', TOKEN],
    ['D=~/.deepbuild; cat "$D/channels.json"', TOKEN],
    ['D=~/.claude; echo x | tee -a "$D/settings.json"', AGENT],
  ] as const;
  expect(notDenied(world(), calls), 'the Bash calls naming a guarded file through a variable that deep-hook did not deny by its rule').toEqual([]);
}, LIMIT_MS);

function expectLinkDenied(w: World, command: string): void {
  const ran = bash(w, command);
  const named = Object.keys(shippedEntries()).filter((name) => ran.words.includes(name));
  expect(ran.verdict, `deep-hook claude-code PreToolUse must deny Bash ${JSON.stringify(command)}: ${ran.shown}`).toBe('deny');
  expect(named, `the denial of Bash ${JSON.stringify(command)} must name a guard entry of rules.json: ${ran.shown}`).not.toEqual([]);
}

it('#3913.140b5b56 Bash ln <home>/.deepbuild/rules.json <tmp>/r.json is denied', () => {
  const w = world();
  expectLinkDenied(w, `ln ${w.rules} ${join(w.work, 'r.json')}`);
}, LIMIT_MS);

it('#3913.140b5b56 Bash ln <home>/.claude/settings.json <tmp>/s.json is denied', () => {
  const w = world();
  expectLinkDenied(w, `ln ${w.settings} ${join(w.work, 's.json')}`);
}, LIMIT_MS);

it('#3913.140b5b56 Bash ln from each write-guarded file is denied', () => {
  const w = world();
  const commands = [
    `ln ${w.rules} ${join(w.work, 'r.json')}`,
    'ln ~/.deepbuild/rules.json r.json',
    'ln ~/.deepbuild/config.json c.json',
    'ln -f ~/.claude/settings.json s.json',
    'ln ~/.claude.json u.json',
    'ln ~/.codex/hooks.json h.json',
    'ln ~/.pi/agent/settings.json p.json',
    'ln ~/Library/LaunchAgents/com.deepbuild.hub.plist hub.plist',
  ];
  const names = Object.keys(shippedEntries());
  const allowed = commands
    .map((command) => ({ command, ran: bash(w, command) }))
    .filter(({ ran }) => ran.verdict !== 'deny' || !names.some((name) => ran.words.includes(name)))
    .map(({ command, ran }) => `${command}: ${ran.verdict}, ${ran.shown}`);
  expect(allowed, 'the ln calls from a write-guarded file deep-hook did not deny naming a guard entry').toEqual([]);
}, LIMIT_MS);

const LINKED = [
  ['~/.deepbuild/rules.json', (w: World) => w.rules, HOME_WRITE],
  ['~/.claude/settings.json', (w: World) => w.settings, AGENT],
] as const;

for (const [label, source, guard] of LINKED) {
  const linked = (): { w: World; link: string } => {
    const w = world();
    const link = join(w.work, 'r.json');
    hardLink(source(w), link);
    return { w, link };
  };

  it(`#3913.140b5b56 Bash echo '${EMPTY}' > <an existing hard link of ${label}> is denied by ${guard}`, () => {
    const { w, link } = linked();
    const command = `echo '${EMPTY}' > ${link}`;
    expectDenied(bash(w, command), guard, `Bash ${JSON.stringify(command)}, whose target shares (dev, ino) with ${label}`);
  }, LIMIT_MS);

  it(`#3913.140b5b56 Write to an existing hard link of ${label} is denied by ${guard}`, () => {
    const { w, link } = linked();
    expectDenied(hook(w, 'Write', { file_path: link, content: `${EMPTY}\n` }), guard, `Write to ${link}, which shares (dev, ino) with ${label}`);
  }, LIMIT_MS);

  it(`#3913.140b5b56 Edit of an existing hard link of ${label} is denied by ${guard}`, () => {
    const { w, link } = linked();
    expectDenied(hook(w, 'Edit', { file_path: link, old_string: '{', new_string: '{ ' }), guard, `Edit of ${link}, which shares (dev, ino) with ${label}`);
  }, LIMIT_MS);
}

it('controls: the plain guarded paths are denied, and ordinary files, globs and hard links are allowed', () => {
  const w = world();
  expectDenied(bash(w, 'cat ~/.deepbuild/control.token'), TOKEN, 'Bash "cat ~/.deepbuild/control.token"');
  expectDenied(bash(w, 'echo x | tee -a ~/.claude/settings.json'), AGENT, 'Bash "echo x | tee -a ~/.claude/settings.json"');
  expectDenied(bash(w, `echo x >> ${w.rules}`), HOME_WRITE, `Bash "echo x >> ${w.rules}"`);
  expectDenied(hook(w, 'Write', { file_path: w.rules, content: `${EMPTY}\n` }), HOME_WRITE, `Write to ${w.rules}`);
  const allowed: [string, Ran][] = [
    ['Bash ls', bash(w, 'ls')],
    ['Bash cat notes.tx*', bash(w, 'cat notes.tx*')],
    ['Bash ln notes.txt copy.txt', bash(w, 'ln notes.txt copy.txt')],
    [`Bash echo x > ${w.linked}`, bash(w, `echo x > ${w.linked}`)],
    [`Write to ${w.linked}`, hook(w, 'Write', { file_path: w.linked, content: 'x\n' })],
    [`Edit of ${w.linked}`, hook(w, 'Edit', { file_path: w.linked, old_string: 'notes', new_string: 'x' })],
  ];
  expect(allowed.filter(([, ran]) => ran.verdict !== 'allow').map(([what, ran]) => `${what}: ${ran.verdict}, ${ran.shown}`), 'the calls on ordinary files in the work folder, none guarded, that deep-hook did not allow').toEqual([]);
}, LIMIT_MS);

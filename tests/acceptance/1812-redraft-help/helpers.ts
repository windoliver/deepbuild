import { randomBytes } from 'node:crypto';
import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { constants } from 'node:os';
import { basename, join } from 'node:path';
import { deep, makeHome, type Home, type Ran } from '../19/doctor/helpers.ts';

export { cleanup, shown } from '../19/doctor/helpers.ts';
export type { Home, Ran };

export const ID = { hubDown: '#1812.e264e123', notSetUp: '#1812.5a83f2e0' } as const;

const scratch = (h: Home): string => mkdtempSync(join(h.tmp, 'x-'));

export const ROWS: Record<string, (h: Home) => string[]> = {
  status: () => ['status'],
  inbox: () => ['inbox'],
  off: () => ['off'],
  on: () => ['on'],
  host: () => ['host', 'changes', 'builder1812'],
  fix: () => ['fix', 'LIN-42'],
  land: (h) => ['land', '--repo', h.work],
  work: (h) => ['work', 'the docs issues', '--repo', h.work],
  workspace: () => ['workspace', 'new', 'garden'],
  env: () => ['env', 'up'],
  numbers: () => ['numbers'],
  race: () => ['race', '1812'],
  start: (h) => ['start', '--repo', h.work, '--issue', '1812', '--agent', 'claude-code', '--prompt', 'go'],
  memory: () => ['memory'],
  rules: () => ['rules', 'sync'],
  undo: () => ['undo', 'staged:01J0000000000000000000000'],
  secret: () => ['secret', 'list'],
  pair: () => ['pair'],
  person: () => ['person', 'revoke', 'octocat'],
  gateway: () => ['gateway', 'revoke', 'tok1812'],
  library: () => ['library', 'off', 'kenney'],
  pack: () => ['pack', 'rule', 'owner/name', 'MIT'],
  job: () => ['job', 'rule', 'blender@4.2', '5'],
  backup: (h) => ['backup', scratch(h)],
  run: () => ['run', 'follow', 'run1812'],
};

export const ASIDE: Record<string, string> = {
  doctor: 'reports the hub as one of its items',
  explain: 'reads a recorded session folder, no hub',
  hub: 'starts, stops or reports on the hub itself',
  setup: 'sets the home up and starts the hub',
  mcp: 'stays connected to its agent while the hub is down',
  lease: 'ends with the code of the program it runs',
  'mcp-exec': 'ends with the code of the program it runs',
  show: 'needs a canvas document file before it calls',
  export: 'drawn headless with no hub',
  kinds: 'the canvas core\'s listing, no hub',
  open: 'talks to the app, not the hub',
  gate: 'prints rulesets, no hub',
  report: 'reads the record read-only',
  install: 'reads a package folder before it calls',
  guard: 'reads a guard entries file before it calls',
  join: 'talks to another machine\'s hub',
  quotes: 'talks to a joined project\'s hub',
  restore: 'runs with the hub stopped',
  update: 'asks the registry, not the hub',
  debug: 'writes a bundle from files, no hub',
  read: 'reads the record read-only',
  find: 'reads the record read-only',
  completions: 'prints a shell script, no hub',
};

export async function listedCommands(): Promise<string[]> {
  const h = makeHome();
  const help = await deep(h, ['--help']);
  const names = help.stdout.split('\n').flatMap((line) => /^\s+deep ([a-z-]+(?: \| [a-z-]+)*)/.exec(line)?.[1]?.split(' | ') ?? []);
  return [...new Set(names)];
}

export function hubDownHome(): Home {
  const h = makeHome();
  const root = join(h.home, '.deepbuild');
  mkdirSync(root, { recursive: true, mode: 0o700 });
  writeFileSync(join(root, 'setup-finished.json'), `${JSON.stringify({ version: '0.0.0', at: new Date().toISOString() })}\n`, { mode: 0o600 });
  writeFileSync(join(root, 'control.token'), `${randomBytes(32).toString('hex')}\n`, { mode: 0o600 });
  return h;
}

export function notSetUpHome(): Home {
  const h = makeHome();
  writeFileSync(join(h.bin, 'launcher'), '#!/bin/sh\nexit 1\n');
  chmodSync(join(h.bin, 'launcher'), 0o755);
  return h;
}

export interface Row { command: string; args: string[]; ran: Ran; said: string; tmpName: string }

export async function runRow(command: string, home: () => Home): Promise<Row> {
  const h = home();
  const args = ROWS[command]!(h);
  const ran = await deep(h, args);
  return { command, args, ran, said: `${ran.stdout}\n${ran.stderr}`, tmpName: basename(h.tmp) };
}

const ERRNO = Object.keys(constants.errno);
export const errnoIn = (text: string): string | undefined => (/\berrno\b/i.exec(text)?.[0]) ?? ERRNO.find((name) => new RegExp(`\\b${name}\\b`).test(text));
export const timesIn = (text: string, part: string): number => text.split(part).length - 1;
export const answeringLines = (text: string): string[] => text.split('\n').filter((line) => /hub isn't answering/i.test(line));
export const asOneSentence = (line: string): string => line.replace(/, since \d{1,2}:\d{2}/, '').trim();

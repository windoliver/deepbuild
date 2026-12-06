import { existsSync } from 'node:fs';
import { HELPER, readsShellLines, withShell } from './procs.js';
import { markerOf } from './seatbelt.js';
import type { Grant, Launch, SandboxBackend } from './types.js';

const REACHES_THE_NETWORK: (keyof Grant)[] = ['hosts', 'listen'];
const NOT_HELD: Record<'low' | 'box', (keyof Grant)[]> = { low: ['sockets', 'own'], box: ['hosts', 'sockets', 'listen', 'own'] };

export const inJob = (launch: Launch, run: string, how = 'job', folders: string[][] = []): Launch => {
  const shell = withShell(launch);
  return { ...shell, argv: [HELPER, how, markerOf(run), ...folders.flat(), '--', ...shell.argv] };
};

export const jobObjectWith = (unread: readonly string[], unreadAsYou = unread): SandboxBackend => ({
  name: 'job-object',
  platform: 'win32',
  confine(launch: Launch, grant: Grant, run?: string): Promise<Launch> {
    const names = (word: keyof Grant): boolean => Boolean((grant[word] as string[] | undefined)?.length);
    if (!run) return Promise.reject(Error('on Windows a run is held by its job object, which is named for the run: a launch with no run is refused'));
    const held = (list: readonly string[]): string[][] => list.filter((path) => existsSync(path)).map((path) => ['--unread', path]);
    if (grant.run_as_you === true) return Promise.resolve(inJob(launch, run, 'job', held(unreadAsYou)));
    const how = readsShellLines(launch.argv) || REACHES_THE_NETWORK.some(names) ? 'low' : 'box';
    const unheld = NOT_HELD[how].filter(names);
    if (unheld.length) {
      return Promise.reject(Error(`on Windows no backend holds a run to ${unheld.join(', ')} yet: ${how === 'box' ? 'an AppContainer reaches no host and no socket at all' : 'a run at low integrity opens no local socket of yours'}, so a grant that names one is refused, and nothing runs outside what its grant can be held to`));
    }
    const write = (grant.write ?? []).map((path) => ['--write', path]);
    return Promise.resolve(inJob(launch, run, how, how === 'low' ? [...write, ...held(unread)] : [...[...new Set([launch.cwd, ...(grant.read ?? [])])].map((path) => ['--read', path]), ...write]));
  },
});

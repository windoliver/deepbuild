import { HELPER, readsShellLines, withShell } from './procs.js';
import { markerOf } from './seatbelt.js';
import type { Grant, Launch, SandboxBackend } from './types.js';

const WORDS_NO_BACKEND_HOLDS: (keyof Grant)[] = ['hosts', 'sockets', 'listen', 'own'];

export const jobObject: SandboxBackend = {
  name: 'job-object',
  platform: 'win32',
  confine(launch: Launch, grant: Grant, run?: string): Promise<Launch> {
    const unheld = WORDS_NO_BACKEND_HOLDS.filter((word) => (grant[word] as string[] | undefined)?.length);
    if (unheld.length || !run) {
      return Promise.reject(Error(`on Windows no backend holds a run to ${unheld.join(', ') || 'a grant with no run'} yet: an AppContainer reaches no host and no socket at all, so a grant that names one is refused, and nothing runs outside what its grant can be held to`));
    }
    const started = (how: string, folders: string[][]): Launch => ({ ...launch, argv: [HELPER, how, markerOf(run), ...folders.flat(), '--', ...withShell(launch.argv)] });
    if (grant.run_as_you === true) return Promise.resolve({ ...launch, argv: [HELPER, 'job', markerOf(run), '--', ...withShell(launch.argv)] });
    const write = (grant.write ?? []).map((path) => ['--write', path]);
    if (readsShellLines(launch.argv)) return Promise.resolve(started('low', write));
    return Promise.resolve(started('box', [...[...new Set([launch.cwd, ...(grant.read ?? [])])].map((path) => ['--read', path]), ...write]));
  },
};

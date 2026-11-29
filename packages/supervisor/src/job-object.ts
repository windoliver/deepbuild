import { HELPER } from './procs.js';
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
    if (grant.run_as_you === true) return Promise.resolve({ ...launch, argv: [HELPER, 'job', markerOf(run), '--', ...launch.argv] });
    const folders = [['--read', launch.cwd], ...(grant.read ?? []).map((path) => ['--read', path]), ...(grant.write ?? []).map((path) => ['--write', path])];
    return Promise.resolve({ ...launch, argv: [HELPER, 'box', markerOf(run), ...folders.flat(), '--', ...launch.argv] });
  },
};

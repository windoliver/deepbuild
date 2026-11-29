import { HELPER } from './procs.js';
import { markerOf } from './seatbelt.js';
import type { Grant, Launch, SandboxBackend } from './types.js';

const WORDS_NO_BACKEND_HOLDS: (keyof Grant)[] = ['read', 'write', 'hosts', 'sockets', 'listen', 'own'];

export const jobObject: SandboxBackend = {
  name: 'job-object',
  platform: 'win32',
  confine(launch: Launch, grant: Grant, run?: string): Promise<Launch> {
    const unheld = WORDS_NO_BACKEND_HOLDS.filter((word) => (grant[word] as string[] | undefined)?.length);
    if (grant.run_as_you !== true || unheld.length || !run) {
      return Promise.reject(Error(`on Windows a run starts only run-as-you yet, in a job object that owns its processes: no backend there holds a run to ${unheld.length ? unheld.join(', ') : 'a grant that is not run-as-you'}, and nothing runs outside what its grant can be held to`));
    }
    return Promise.resolve({ ...launch, argv: [HELPER, 'job', markerOf(run), '--', ...launch.argv] });
  },
};

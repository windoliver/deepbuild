import test from 'node:test';
import { allPass, HOURS, onReferenceMac, REFERENCE_MAC, sandbox, unrun, vitest } from './helpers.mjs';

const FILES = ['tests/acceptance/1477/built.test.ts', 'tests/acceptance/1477/redraft/record.test.ts'];

test('#1121.57264dc8 on macOS lists_1477 reads and judges as it does today: #1477\'s tests pass unchanged', HOURS, async (t) => {
  if (!onReferenceMac()) return t.skip(unrun(`${REFERENCE_MAC}, quiet, whose real window #1477's tests read`));
  const box = sandbox(t);
  // deadline: #1477's README runs its files with this per-test bound; a hung bench ends as a failure
  allPass(await vitest(box, FILES, { args: ['--testTimeout=600000'] }), FILES);
});

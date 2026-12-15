import test from 'node:test';
import { allPass, childEnv, HOURS, onReferenceMac, REFERENCE_MAC, sandbox, unrun, vitest } from './helpers.mjs';

const HEADLESS = ['ac1-group-opacity', 'ac2-frost', 'ac3-slot-order', 'ac4-card', 'ac5-unchanged'].map((name) => `tests/acceptance/1434/${name}.test.ts`).concat('tests/acceptance/1434/redraft-ac4/ac4-card.test.ts');
const LIVE = ['ac6-idle', 'ac7-budgets', 'ac8-snapshots'].map((name) => `tests/acceptance/1434/${name}.live.test.ts`);

test('#1121.b5b700b7 on macOS the scene still yields PrimitiveBatch::Chrome: #1434\'s headless suites pass unchanged', HOURS, async (t) => {
  if (process.platform !== 'darwin') return t.skip(unrun('macOS with Metal'));
  const box = sandbox(t);
  allPass(await vitest(box, HEADLESS), HEADLESS);
});

test('#1121.b5b700b7 on macOS #1434\'s live suites pass unchanged, in the real window on a reference Mac, by hand with DEEP_1434_LIVE=1', HOURS, async (t) => {
  if (!onReferenceMac()) return t.skip(unrun(`${REFERENCE_MAC}'s screen`));
  if (process.env.DEEP_1434_LIVE !== '1') return t.skip('INCONCLUSIVE: the live window is drawn on this Mac\'s screen by hand, with DEEP_1434_LIVE=1 set; unrun here, never a pass');
  const box = sandbox(t);
  allPass(await vitest(box, LIVE, { env: childEnv(box, { DEEP_1434_LIVE: '1' }) }), LIVE);
});

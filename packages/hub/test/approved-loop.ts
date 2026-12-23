import { Clock, Session, TASK, opened, startHub, world } from '../../../tests/acceptance/965/helpers.ts';
import { approveChecks } from './approve-checks.js';

export async function begin(plant?: string) {
  const w = await world();
  const hub = await startHub(w, plant);
  await approveChecks(w.root, w.home, w.repo);
  const clock = new Clock(hub);
  const s = new Session(w, clock);
  await s.start();
  await s.typed(TASK);
  await opened(hub, s);
  await s.stop('I will keep the cart total right in a loop.');
  return { hub, s, clock };
}

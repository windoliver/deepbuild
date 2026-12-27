import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { openRecord, ulid } from '../packages/record/dist/index.js';

export const DAY = 86_400_000;
export const END = Date.now() - 60_000;
let counter = 0n;
export const ulidAt = (ms) => ulid(ms, (counter++).toString(16));
export function recordIn(home) {
  mkdirSync(join(home, '.deepbuild'), { recursive: true, mode: 0o700 });
  return openRecord({ path: join(home, '.deepbuild', 'ledger.db'), now: () => END });
}

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AppKey } from './forge-port.js';
import { isObj, type Obj } from './hub-shared.js';
import { keychain } from './keychain.js';

function configIn(dir: string): unknown {
  try { return JSON.parse(readFileSync(join(dir, 'config.json'), 'utf8')); } catch { return undefined; }
}

export function forgeAppIn(dir: string, which: 'gate' | 'agents'): AppKey | undefined {
  const config = configIn(dir) as { github?: Obj } | null | undefined;
  const app = config?.github?.[which];
  if (!isObj(app) || !Number.isSafeInteger(app.app_id) || typeof app.key !== 'string' || !app.key) return undefined;
  const service = app.key;
  return { app_id: app.app_id as number, key: () => keychain(service) };
}

export function stackSlotsIn(dir: string): number {
  const config = configIn(dir) as { stack?: { slot?: unknown } } | null | undefined;
  const slot = config?.stack?.slot;
  return typeof slot === 'number' && Number.isInteger(slot) && slot > 0 ? slot : 4;
}

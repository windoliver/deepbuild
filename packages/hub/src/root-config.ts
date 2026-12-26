import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { auditOf, type AuditConfig } from './audits.js';
import type { AppKey } from './forge-port.js';
import { isRecord as isObj } from '@deepbuild/contracts/json';
import type { Obj } from './hub-shared.js';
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

export const auditIn = (dir: string): AuditConfig => auditOf(configIn(dir));

export function stackSlotsIn(dir: string): number {
  const config = configIn(dir) as { stack?: { slot?: unknown } } | null | undefined;
  const slot = config?.stack?.slot;
  return typeof slot === 'number' && Number.isInteger(slot) && slot > 0 ? slot : 4;
}

export function gatewayIn(dir: string): { host: string; port: number; origins: string[]; webhooks: string[] } | undefined {
  const config = configIn(dir) as { mcp?: { gateway?: { listen?: unknown; origins?: unknown; webhooks?: { allow?: unknown } } } } | null | undefined;
  const gateway = config?.mcp?.gateway;
  const at = typeof gateway?.listen === 'string' ? /^\[?([^\]]*)\]?:(\d{1,5})$/.exec(gateway.listen) : null;
  if (!at) return undefined;
  const origins = Array.isArray(gateway?.origins) ? gateway.origins.filter((o): o is string => typeof o === 'string') : [];
  const allow = gateway?.webhooks?.allow;
  const webhooks = Array.isArray(allow) ? allow.filter((o): o is string => typeof o === 'string') : [];
  return { host: at[1]!, port: Number(at[2]), origins, webhooks };
}

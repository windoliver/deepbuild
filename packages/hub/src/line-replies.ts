import type { DeprecatedNotice } from './contracts.js';
import { refusal, type Refusal } from './wire.js';

type Obj = Record<string, unknown>;

export function noticed<C extends object>(conn: C & { write(value: Obj): void }, id: unknown, notice: DeprecatedNotice): C {
  const write = (value: Obj): void => conn.write(value.id === id && 'result' in value ? { ...value, deprecated: notice } : value);
  return new Proxy(conn, {
    get: (target, key) => (key === 'write' ? write : Reflect.get(target, key, target)),
    set: (target, key, value) => Reflect.set(target, key, value, target),
  });
}

export const versionRefusal = (value: Obj): Refusal =>
  refusal('v' in value ? 'const' : 'required', '/v', 'Send every line with "v": 1, the socket protocol version.', value.v);

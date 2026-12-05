import { isRecord as isObj } from '@deepbuild/contracts/json';
import { refuse, type Refused, type Scope } from './wire.js';

export function scopeOf(given: unknown): Scope | undefined | Refused {
  if (given === undefined) return undefined;
  if (isObj(given) && given.kind === 'list') return { kind: 'list' };
  if (!isObj(given) || given.kind !== 'session') return refuse('enum', '/params/scope/kind', 'Scope the stream to one session, {"kind": "session", "session": <its ID>}, or to the list\'s rows, {"kind": "list"}.', isObj(given) ? given.kind : given);
  if (typeof given.session !== 'string' || !given.session) return refuse('required', '/params/scope/session', 'Name the session the stream is scoped to by its ID.', given.session);
  return { kind: 'session', session: given.session };
}

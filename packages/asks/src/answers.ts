// Who may answer an ask, and what an answer may carry: the one check of what an ask declared may answer it, the
// kinds typed text may answer and an answer's fields.

import type { JsonValue } from '@deepbuild/contracts';
import { AskRefused, isObj, type Ask, type Obj } from './model.js';

/**
 * The one check of that declaration: whether a channel you verified may answer the ask, as its account link does
 * (#65), that ask alone. An ask the record holds from before asks declared it takes the trusted path alone.
 */
export const channelMayAnswer = (ask: { may_answer?: unknown }): boolean => ask.may_answer === 'verified_channel';
const LEFT_BLOCKED = { id: 'wait', label: 'Leave it blocked', decision: 'none' };
const HANDED_BACK = { id: 'agent', label: 'The agent can do it', decision: 'none' };
export function withTaskAnswers(raised: unknown, inSession: boolean): unknown {
  if (!isObj(raised) || raised.kind !== 'unblock' || !Array.isArray(raised.options)) return raised;
  const given = raised.options as Obj[];
  const task = raised.default === 'done' ? { ...raised, default: LEFT_BLOCKED.id } : raised;
  const missing = [...(task.default === LEFT_BLOCKED.id ? [LEFT_BLOCKED] : []), ...(inSession ? [HANDED_BACK] : [])].filter((answer) => !given.some((o) => o.id === answer.id));
  return { ...task, options: [...given, ...missing] };
}
export const ANSWER_FIELDS = new Set(['option', 'words', 'image', 'plan_hash', 'token', 'steps', 'pictures', 'rows']);
export const SHA256 = /^[0-9a-f]{64}$/;
export const PROVISIONAL_KINDS = new Set(['taste', 'choice']);
/** Kinds typed text can answer: questions that need no authority. An unblock closes only on its check. */
export const TYPED_KINDS = new Set(['taste', 'choice', 'exception', 'definition']);

/** The document `doc:<id>` a pin to one of its revisions, `doc:<id>@<rev>`, names; undefined for another pin. */
export const docOf = (pin: { kind?: unknown; ref?: unknown } | undefined): string | undefined => {
  const at = pin?.kind === 'doc_revision' && typeof pin.ref === 'string' ? pin.ref.lastIndexOf('@') : -1;
  const doc = at > 0 ? (pin!.ref as string).slice(0, at) : undefined;
  return doc?.startsWith('doc:') ? doc : undefined;
};

/**
 * What the answer records of the pictures a taste call judges (#3234): the card's entries, one per picture its
 * evidence lists, in that order; from anywhere nothing is drawn, every picture not shown. Undefined when the call
 * judges no pictures.
 */
export function picturesOf(ask: Ask, via: 'card' | 'inbox' | 'channel', given: unknown, listed: string[] | undefined): JsonValue[] | undefined {
  if (given === undefined) return listed?.length ? listed.map((sha256) => ({ sha256, shown: false, scale: 0, ms: 0 })) : undefined;
  if (via !== 'card') throw new AskRefused('only the question card draws pictures: an answer from anywhere else records them not shown', { field: 'pictures' });
  const entry = (p: unknown): boolean => isObj(p) && Object.keys(p).length === 4 && typeof p.sha256 === 'string' && SHA256.test(p.sha256) && typeof p.shown === 'boolean'
    && typeof p.scale === 'number' && p.scale >= 0 && p.scale <= 1000 && Number.isInteger(p.ms) && (p.ms as number) >= 0;
  if (!Array.isArray(given) || !given.every(entry)) throw new AskRefused('pictures are entries of {sha256, shown, scale, ms}', { field: 'pictures' });
  const shas = (given as { sha256: string }[]).map((p) => p.sha256);
  if (listed && shas.join() !== listed.join()) throw new AskRefused(`${ask.handle}'s evidence lists ${listed.length} pictures, and the answer's entries name others`, { field: 'pictures' });
  return given.length ? given as JsonValue[] : undefined;
}

export function rowsOf(ask: Ask, option: unknown, given: unknown): number[] | undefined {
  if (given === undefined) return undefined;
  const held = ask.plan?.steps.length ?? 0;
  if (typeof option !== 'string') throw new AskRefused('rows go with the option you chose for them', { field: 'rows' });
  if (!Array.isArray(given) || !given.length || !given.every((n) => Number.isInteger(n) && n >= 1 && n <= held)) throw new AskRefused(`${ask.handle} has ${held} row${held === 1 ? '' : 's'}: name each by its number, from 1`, { field: 'rows' });
  const rows = [...new Set(given as number[])].sort((a, b) => a - b).map((n) => n - 1);
  return rows.length === held ? undefined : rows;
}

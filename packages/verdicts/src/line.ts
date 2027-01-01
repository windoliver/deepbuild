// The verdict in the chat (#83; design: The verdict in the chat). One line a stop reply carries, no wider than the
// narrowest chat it goes to, in this order: what wasn't verified, if anything; the outcome and its count; the one
// cause, with file and line; a taste call answered where none of its pictures was drawn (#3234); the call that spent a
// held-out variant (#3229); the first file nothing shows is up to date (ADR 0183); the tests its checks ran (#669); the next step's owner; the receipt. A line that would
// pass the width drops the receipt, then shortens that file's part to a count, then the cause; "not verified", the outcome with its count and the tests run are never dropped.
import type { Outcome, Result, Unproven } from './types.js';

/** The narrowest chat: 80 columns in a terminal. */
export const LINE_WIDTH = 80;
/** The parts' separator. */
const DOT = ' · ';
/** The most send-backs a claim gets before it stalls (design: Stalled claims). */
export const ROUNDS = 3;
/** What joins the outcome to its cause, and what ends a cut cause. */
const CAUSE_SEP = ': ';
const ELLIPSIS = '…';
const NAME_WIDTH = 24;

/** One requirement as the line reads it: its handle, its outcome, and for a failing one the smallest case and where it points. */
export interface LineRequirement { req: string; outcome: Result; smallest: string | null; points_to: string | null }
/** The record state a line is written from. */
export interface LineState {
  /** The claim's verdict, or null while none is made yet. */
  outcome: Outcome | null;
  /** The verdict's requirements; with no verdict, what its runs show so far. */
  requirements: LineRequirement[];
  /** For FAIL: which send-back this is, of three. */
  round?: number;
  /** Checks still running, each with the time it is expected to take, in seconds, where known. */
  running: { check: string; about_s: number | null }[];
  /** Checks queued for a slot, each with the time it is expected to take, in seconds, where known (#3562). */
  queued?: { check: string; about_s: number | null }[];
  /** Checks held in their places for a loop, each with what it waits for (#965). */
  held?: { check: string; reason: string }[];
  unchecked?: string;
  /** The tests the claim's checks ran on its commit, as their reports counted them (#669); none shown when none were counted. */
  tests?: number;
  /** The verdict's own smallest case and where it points: the cause when no requirement holds it, as a review's finding (#1537). */
  cause?: { smallest: string | null; points_to: string | null };
  /** The address of the claim's page, which `deep open` takes (#1460); no receipt part without one. */
  receipt?: string;
  /**
   * Its session's holds only watch (#2019), and why in a few words; its row carries the fix. `unsent` is a FAIL no
   * send-back reached, since no stop was held: the line reads FAIL with its count, and the next step is yours.
   */
  watch?: { why: string; unsent: boolean };
  /** Its requirements whose taste call was answered where no picture it judges was drawn (#3234), by handle. */
  unseen?: string[];
  /** The calls that spent held-out variants of its task's checks (#3229): named whole, however narrow the chat. */
  spent?: string[];
  unproven?: Unproven[];
}
/** Who takes the next step: the agent (a send-back), you (a PASS or something only you can clear) or DeepBuild (checks still to run). */
type Owner = 'agent' | 'you' | 'DeepBuild';

const UNVERIFIED = new Set<Result>(['BLOCKED', 'INVALID', 'INCONCLUSIVE']);
const name = (req: string): string => req.slice(req.indexOf('#') + 1);
const columns = (s: string): number => [...s].length;

/** The next step's owner for a verdict. */
function ownerOf(outcome: Outcome | null): Owner {
  return outcome === 'FAIL' ? 'agent' : outcome === 'PASS' || outcome === 'BLOCKED' || outcome === 'INVALID' ? 'you' : 'DeepBuild';
}
/** "about 4 min", or "about 30 s" under a minute. */
function about(seconds: number): string {
  return seconds >= 60 ? `about ${Math.round(seconds / 60)} min` : `about ${Math.round(seconds)} s`;
}

/** The parts of the line, in order, before any shortening. */
interface Parts { watch: string; unverified: string; outcome: string; unseen: string; spent: string; unproven: string; unprovenCount: string; cause: string; points: string; tests: string; running: string[]; owner: string; receipt: string }
function parts(s: LineState): Parts {
  const watch = s.watch ? (s.watch.why ? `watch-only: ${s.watch.why}` : 'watch-only') : '';
  const unverified = s.requirements.filter((r) => UNVERIFIED.has(r.outcome)).map((r) => name(r.req));
  const passed = s.requirements.filter((r) => r.outcome === 'PASS').length;
  const total = s.requirements.length;
  const count = `${passed}/${total}`;
  let outcome: string;
  const running: string[] = [];
  if (s.outcome === null) {
    outcome = passed ? `says done ${count}` : 'says done';
    if (s.running.length) {
      running.push(`${s.running.length} check${s.running.length === 1 ? '' : 's'} running`);
      const longest = Math.max(...s.running.map((r) => r.about_s ?? -1));
      if (longest >= 0) running.push(about(longest));
    }
  } else if (s.outcome === 'FAIL' && !s.watch?.unsent) outcome = `sent back ${Math.max(1, s.round ?? 1)}/${ROUNDS}`;
  else outcome = total ? `${s.outcome} ${count}` : s.outcome;
  if (s.queued?.length) {
    running.push(`${s.queued.length} check${s.queued.length === 1 ? '' : 's'} queued`);
    const longest = Math.max(...s.queued.map((q) => q.about_s ?? -1));
    if (longest >= 0) running.push(about(longest));
  }
  if (s.held?.length) running.push(`${s.held.length} check${s.held.length === 1 ? ' waits' : 's wait'} for the loop`, [...new Set(s.held.map((h) => h.reason))].join(', '));
  if (s.unchecked) running.push(s.unchecked);
  let cause = '';
  let points = '';
  if (s.outcome === 'FAIL' || s.outcome === 'BLOCKED') {
    const own = s.requirements.filter((r) => r.outcome === s.outcome);
    const failing = own.find((r) => r.smallest) ?? (s.outcome === 'BLOCKED' ? s.cause : undefined) ?? own[0] ?? s.cause;
    cause = failing?.smallest?.replace(/^\(run\): /, '') ?? '';
    points = failing?.points_to ?? '';
  }
  const tests = s.tests ? `${s.tests} test${s.tests === 1 ? '' : 's'}` : '';
  const unseen = s.unseen?.length ? `${s.unseen.map(name).join(', ')} answered unseen` : '';
  const spent = s.spent?.length ? `spent by ${s.spent[0]}${s.spent.length > 1 ? ` +${s.spent.length - 1}` : ''}` : '';
  const files = [...new Map(s.unproven?.map((u) => [`${u.doc} ${u.entry}`, u.entry])).values()];
  const first = [...(files[0] ?? '')];
  const unprovenCount = files.length ? `unproven: ${files.length}` : '';
  const unproven = files.length ? `unproven: ${first.slice(0, NAME_WIDTH).join('')}${first.length > NAME_WIDTH ? ELLIPSIS : ''}${files.length > 1 ? ` +${files.length - 1}` : ''}` : '';
  return { watch, unverified: unverified.length ? `not verified: ${unverified.join(', ')}` : '', outcome, unseen, spent, unproven, unprovenCount, cause, points, tests, running, owner: s.unchecked && s.outcome === null ? '' : `next: ${s.watch?.unsent && s.outcome === 'FAIL' ? 'you' : ownerOf(s.outcome)}`, receipt: s.receipt ?? '' };
}

/**
 * The line for a record state, within `width` columns. Over the width, the receipt gives way first, then the name of a file nothing shows is up to date, to a count, then the cause,
 * cut from its end and marked `…`, then where it points and the owner; what wasn't verified and the outcome with its
 * count never do.
 */
export function verdictLine(s: LineState, width = LINE_WIDTH): string {
  let p = parts(s);
  const join = (cause: string, keep: { points: boolean; owner: boolean; receipt: boolean }): string =>
    [p.watch, p.unverified, `${p.outcome}${cause ? `${CAUSE_SEP}${cause}` : ''}`, p.unseen, p.spent, p.unproven, keep.points ? p.points : '', ...p.running, p.tests, keep.owner ? p.owner : '', keep.receipt ? p.receipt : ''].filter(Boolean).join(DOT);
  const all = { points: true, owner: true, receipt: true };
  let line = join(p.cause, all);
  if (columns(line) <= width) return line;
  if (columns(join(p.cause, { ...all, receipt: false })) > width) p = { ...p, unproven: p.unprovenCount };
  // How many columns the cause may take with the given parts kept, and the line with it cut to that.
  const cut = (keep: typeof all): string | undefined => {
    const whole = join(p.cause, keep);
    if (columns(whole) <= width) return whole;
    const room = width - columns(join('', keep)) - CAUSE_SEP.length - ELLIPSIS.length;
    if (room < 1) return undefined;
    const kept = [...p.cause].slice(0, room).join('').trimEnd();
    return join(`${kept}${ELLIPSIS}`, keep);
  };
  if (!p.cause) {
    for (const keep of [{ ...all, receipt: false }, { points: false, owner: true, receipt: false }, { points: false, owner: false, receipt: false }]) {
      line = join('', keep);
      if (columns(line) <= width) return line;
    }
    return line;
  }
  return cut({ ...all, receipt: false }) ?? cut({ points: false, owner: true, receipt: false }) ?? cut({ points: false, owner: false, receipt: false }) ?? join('', { points: false, owner: false, receipt: false });
}

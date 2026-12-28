import { hiddenReasons, unhidden, waivedByYou, type RecordedRun, type Silenced, type TempCheckout } from '@deepbuild/gate';
import { ulid } from '@deepbuild/record';
import type { Waiver } from '@deepbuild/verdicts';
import type { Admission } from './admission.js';
import type { Bare, Claim, Entry } from './claim-types.js';
import type { GateOptions } from './gate-options.js';
import { missingRun } from './shared-runs.js';
import { ownCopy } from './shown-output.js';

interface BareJudged { directives: Silenced[]; counts: RecordedRun | null; reasons: string[] }
type Raw = (query: string, params?: readonly (string | number | bigint | null)[]) => Promise<unknown[]>;

const PROPOSED_TEXT = 4000;
const TARGET = 'known-failure:';
export const proposalQuestion = (target: string, change: string): string => `Apply this change an agent proposed to ${target}? ${change}`;
export const PROPOSAL_OPTIONS = [{ id: 'apply', label: 'Apply it', decision: 'none' }, { id: 'keep', label: 'Keep it as it is', decision: 'none' }];
export const YOURS_OPTIONS = [{ id: 'apply', label: 'I made the change', decision: 'none' }, { id: 'keep', label: 'Keep it as it is', decision: 'none' }];
export const isKnownFailure = (target: string): boolean => target.startsWith(TARGET);

const cut = (text: string): string => text.slice(0, PROPOSED_TEXT).replace(/[\uD800-\uDBFF]$/, '');

export function foundIn(bare: Bare, record: RecordedRun): NonNullable<Bare['found']> {
  const un = unhidden(bare.mine, record.outcome === 'failed' ? record.failures : [], bare.dir);
  return ownCopy({ directives: un.directives.map((d) => ({ ...d, hid: d.hid.map(cut) })), texts: un.texts.map(cut), failures: un.failures.map((f) => ({ ...f, stack: null, message: cut(f.message) })) });
}

function judgedBare(check: string, bare: Bare, record: RecordedRun, known: Waiver[], now: number): BareJudged {
  if (!bare.mine.length) return { directives: [], counts: record, reasons: record.failures.map((f) => f.message) };
  const failed = record.outcome === 'failed';
  const { directives, texts, failures } = bare.found ?? foundIn(bare, record);
  const approved = failed && texts.length > 0 && texts.every((t) => waivedByYou(known, check, t, now));
  if (record.outcome === 'passed' || approved) return { directives, counts: null, reasons: [] };
  return { directives, counts: failed ? { ...record, failures } : record, reasons: hiddenReasons(check, directives, record.outcome) };
}

const DEFINITION = 'definition';
export function bareOf(records: Map<string, RecordedRun>, c: Claim, e: Entry, now: number): BareJudged | undefined {
  return e.bare && judgedBare(e.check.check, e.bare, records.get(e.bare.run) ?? missingRun(e.bare.run, DEFINITION, `${e.check.check}'s run without the claim's silencing directives left no record`), c.known ?? [], now);
}

interface Runner {
  o: Pick<GateOptions, 'silencers' | 'checkouts' | 'start' | 'ended' | 'now'>;
  records: Map<string, RecordedRun>;
  checkoutOf(c: Claim): Promise<TempCheckout>;
  admitted(check: Entry['check']): Promise<Admission>;
  hold(dir: string, files: Record<string, string>): Promise<void>;
  dependencies: string[];
}

export async function unsilence(g: Runner, c: Claim, e: Entry): Promise<void> {
  const check = e.check;
  if (e.bare || e.outcome !== 'passed' || check.check === DEFINITION || check.commit || check.review || check.document !== undefined || check.timing || check.depth === 'journey' || !g.o.silencers) return;
  const token = `${e.claim} ${check.check} bare`;
  let t: TempCheckout | undefined;
  try {
    const { dir } = await g.checkoutOf(c);
    if (c.silencers?.dir !== dir) c.silencers = { dir, of: g.o.silencers.added({ worktree: c.cwd, onto: c.base, commit: c.snapshot, dir }) };
    const mine = (await c.silencers.of)(check.command);
    if (!mine.length) return;
    t = await g.o.checkouts().checkout({ worktree: c.cwd, commit: c.snapshot, dependencies: g.dependencies, runs: [token] });
    if (c.state) await g.hold(t.dir, c.state.files);
    await g.o.silencers.bare(t.dir, mine);
    const run = await g.o.start({ claim: e.claim, check: check.check, approved: check.approved, command: check.command, commit: e.commit, cwd: t.dir, lane: e.lane, expected_ms: null, deadline_ms: check.deadline_ms ?? null, ...(check.references ? { references: check.references } : {}), memory: await g.admitted(check) });
    e.bare = { run, mine, dir: t.dir };
    await g.o.ended(run);
    if (!g.records.has(run)) throw Error(`${run} left no record`);
  } catch (error) {
    const run = `run:${ulid(g.o.now())}`;
    g.records.set(run, missingRun(run, DEFINITION, `${check.check} never ran without the silencing directives the claim added: ${error instanceof Error ? error.message : String(error)}`));
    e.bare = { run, mine: e.bare?.mine ?? [], dir: e.bare?.dir ?? '' };
  } finally {
    if (t) await g.o.checkouts().ended(t, token).catch(() => undefined);
  }
}

export function listed(all: Silenced[]): Silenced[] {
  const out = new Map<string, Silenced>();
  for (const d of all) {
    const key = `${d.file}\0${d.line}\0${d.directive}`;
    const had = out.get(key);
    out.set(key, had ? { ...had, hid: [...new Set([...had.hid, ...d.hid])] } : d);
  }
  return [...out.values()];
}

export async function knownFailures(raw: Raw, task: string): Promise<Waiver[]> {
  const proposed = (await raw(`SELECT target, diff, evidence FROM learned_layer WHERE kind = 'learn.proposed' AND target LIKE '${TARGET}%' AND (state IS NULL OR state <> 'refused') ORDER BY log_pos`)) as { target: string; diff: string | null; evidence: string }[];
  const known: Waiver[] = [];
  for (const p of proposed) {
    const cited = (JSON.parse(p.evidence) as { at: string }[]).map((q) => q.at);
    const claims = cited.filter((at) => at.startsWith('claim:'));
    const ask = cited.at(-1);
    if (!ask?.startsWith('ask:') || cited.filter((at) => at.startsWith('ask:')).length !== 1 || !claims.length || p.diff === null) continue;
    const error = p.diff.replace(/^\+ /, '');
    const [asked] = (await raw(`SELECT json_extract(data, '$.question') AS question, json_extract(data, '$.may_answer') AS may, json_extract(data, '$.options') AS options FROM events WHERE kind = 'ask.created' AND id = ?`, [ask.slice(4)])) as { question: unknown; may: unknown; options: string | null }[];
    const options = (JSON.parse(asked?.options ?? '[]') as { id?: unknown; label?: unknown }[]).map((o) => `${String(o.id)}\0${String(o.label)}`).join('\n');
    if (asked?.question !== proposalQuestion(p.target, error) || asked.may !== 'trusted_path' || options !== PROPOSAL_OPTIONS.map((o) => `${o.id}\0${o.label}`).join('\n')) continue;
    const on = await raw(`SELECT 1 FROM claims WHERE subject_ref = ? AND id IN (${claims.map(() => '?').join(', ')}) LIMIT 1`, [task, ...claims.map((c) => c.slice(6))]);
    if (!on.length) continue;
    const [answer] = (await raw(`SELECT json_extract(data, '$.option') AS answer FROM events WHERE kind = 'ask.answered' AND writer = 'core' AND subject = ? ORDER BY log_pos DESC LIMIT 1`, [ask])) as { answer: unknown }[];
    if (answer?.answer !== 'apply') continue;
    known.push({ check: p.target.slice(TARGET.length), error, owner: 'you', approved_by: 'you', ends: { condition: `${task} closes`, met: false } });
  }
  return known;
}

import { approvedByYou, hiddenReasons, unhidden, type Added, type RecordedRun, type Silenced } from '@deepbuild/gate';
import type { Waiver } from '@deepbuild/verdicts';

export interface Bare { run: string; mine: Added[]; dir: string }
export interface BareJudged { directives: Silenced[]; counts: RecordedRun | null; reasons: string[] }
type Raw = (query: string, params?: readonly (string | number | bigint | null)[]) => Promise<unknown[]>;

const PROPOSED_TEXT = 4000;
const TARGET = 'known-failure:';
export const proposalQuestion = (target: string, change: string): string => `Apply this change an agent proposed to ${target}? ${change}`;
export const PROPOSAL_OPTIONS = [{ id: 'apply', label: 'Apply it', decision: 'none' }, { id: 'keep', label: 'Keep it as it is', decision: 'none' }];
export const isKnownFailure = (target: string): boolean => target.startsWith(TARGET);

export function judgedBare(check: string, agent: string, bare: Bare, record: RecordedRun, known: Waiver[], now: number): BareJudged {
  if (!bare.mine.length) return { directives: [], counts: record, reasons: record.failures.map((f) => f.message) };
  const failed = record.outcome === 'failed';
  const un = unhidden(bare.mine, failed ? record.failures : [], bare.dir);
  const cut = (text: string): string => text.slice(0, PROPOSED_TEXT).replace(/[\uD800-\uDBFF]$/, '');
  const directives = un.directives.map((d) => ({ ...d, hid: d.hid.map(cut) }));
  const approved = failed && un.texts.length > 0 && un.texts.every((t) => approvedByYou(known, agent, check, cut(t), now));
  if (record.outcome === 'passed' || approved) return { directives, counts: null, reasons: [] };
  return { directives, counts: failed ? { ...record, failures: un.failures.map((f) => ({ ...f, message: cut(f.message) })) } : record, reasons: hiddenReasons(check, directives, record.outcome) };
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
    const [answer] = (await raw(`SELECT json_extract(data, '$.option') AS answer, actor FROM events WHERE kind = 'ask.answered' AND subject = ? ORDER BY log_pos DESC LIMIT 1`, [ask])) as { answer: unknown; actor: string }[];
    if (answer?.answer !== 'apply') continue;
    known.push({ check: p.target.slice(TARGET.length), error, owner: 'you', approved_by: answer.actor, ends: { condition: `${task} closes`, met: false } });
  }
  return known;
}

import { createHash } from 'node:crypto';
import { ulid } from '@deepbuild/record';
import type { Plant } from './plant.js';
import { letters } from './hub-shared.js';
import type { WikiBuild, WikiClaim } from './knowledge-port.js';
import type { TaskListFacts } from '@deepbuild/gate';
import { adapterOf } from './adapter-facts.js';
import { planSteps } from './open-items.js';

type Obj = Record<string, unknown>;
interface Step { text: string; status: string }
interface Line { req: string; outcome: string; line: string; evidence: string[]; runs: string[] }
export interface DeadEnd { entry: string; attempt: number; agent: string; approach: string | null; lines: Line[]; check: boolean }
interface Tried { ask: string; repo: string; issue: number; prs: number[]; attempt: number; run: string; agent: string; session: string | undefined }
interface Verdict { handle: string; outcome: string; lines: Line[] }

interface DeadEndsOptions {
  raw(query: string, params?: readonly (string | number | null)[]): Promise<unknown[]>;
  appendCore(kind: string, data: Obj, extra: { id?: string; subject: string }): Promise<void>;
  plan(session: string): Promise<Step[] | undefined>;
  resolve(handle: string): Promise<{ text: string } | undefined>;
  learn: WikiBuild['learn'];
  keep(project: string, text: string): Promise<string>;
  now(): number;
  plant: Plant | undefined;
}

const KIND = 'dead_end.recorded';
const words = (text: string): string => text.normalize('NFC').replace(/\s+/g, ' ').trim();
const sameApproach = (a: string, b: string): boolean => words(a).toLowerCase() === words(b).toLowerCase();
const QUOTE_CHARS = 300;
const EMPTY = createHash('sha256').digest('hex');
const pageOf = (project: string): string => `repos/${project.toLowerCase()}`;
const idOf = (e: DeadEnd): string => `dead-end-${e.entry.toLowerCase()}`;
const HEAD = 'Dead ends, from the record: each earlier attempt that ended without landing, or whose landing was reverted, with the verdict lines and evidence handles that ended it.';

export class DeadEnds {
  private learning: Promise<void> = Promise.resolve();
  constructor(private readonly o: DeadEndsOptions) {}

  private later(what: string, job: () => Promise<void>): void {
    this.learning = this.learning.then(job).catch((error: unknown) => void process.stderr.write(`deep hub: a dead end's wiki claim wasn't ${what}: ${error instanceof Error ? error.message : String(error)}\n`));
  }

  async record(t: Tried): Promise<void> {
    if ((await this.o.raw(`SELECT 1 FROM events WHERE kind = '${KIND}' AND subject = ? AND json_extract(data, '$.run') = ? AND json_extract(data, '$.step') = 'recorded' LIMIT 1`, [t.ask, t.run])).length) return;
    const [approaches, verdict] = await Promise.all([this.approaches(t.session), this.verdictOf(t)]);
    const failed = verdict?.lines.filter((l) => l.outcome !== 'PASS') ?? [];
    const check = failed.some((l) => l.runs.length > 0);
    const lines = this.o.plant === 'dead-end-drops-evidence-handles' ? failed.map((l) => ({ ...l, evidence: [], runs: [] })) : failed;
    if (this.o.plant === 'dead-end-entries-written-slowly') await new Promise((done) => setTimeout(done, 50));
    const made: DeadEnd[] = [];
    for (const approach of approaches.length ? approaches : [null]) {
      const entry = ulid(this.o.now());
      await this.o.appendCore(KIND, { ask: t.ask, step: 'recorded', entry, issue: t.issue, attempt: t.attempt, run: t.run, agent: t.agent, approach, lines, check, by: null }, { id: entry, subject: t.ask });
      made.push({ entry, attempt: t.attempt, agent: t.agent, approach, lines, check });
    }
    if (check && t.session) this.later('learned', () => this.claim(t, made));
    if (!check && t.session && this.o.plant === 'dead-end-note-to-wiki') await this.plantedNotes(t.session, made);
  }

  async passed(t: Tried): Promise<void> {
    const used = await this.approaches(t.session);
    if (!used.length || this.o.plant === 'dead-end-kept-after-pass') return;
    const verdict = await this.verdictOf(t);
    if (!verdict) return;
    const passing = new Map(verdict.lines.filter((l) => l.outcome === 'PASS').map((l) => [l.req, l]));
    for (const e of await this.of(t.ask, t.issue)) {
      if (e.attempt === t.attempt || !e.approach || !used.some((u) => sameApproach(u, e.approach!))) continue;
      const named = e.lines.map((l) => l.req);
      if (named.length ? !named.every((r) => passing.has(r)) : verdict.outcome !== 'PASS') continue;
      const lines = named.length ? named.map((r) => passing.get(r)!) : verdict.lines;
      await this.o.appendCore(KIND, { ask: t.ask, step: 'marked wrong', entry: e.entry, issue: t.issue, attempt: t.attempt, run: t.run, agent: t.agent, approach: e.approach, lines, check: true, by: verdict.handle }, { subject: t.ask });
      if (e.check && t.session) this.later('superseded', () => this.unclaim(t, e, lines));
    }
  }

  async of(ask: string, issue: number): Promise<DeadEnd[]> {
    const rows = (await this.o.raw(`SELECT data FROM events WHERE kind = '${KIND}' AND subject = ? AND json_extract(data, '$.issue') = ? ORDER BY log_pos`, [ask, issue])) as { data: string }[];
    const out = new Map<string, DeadEnd>();
    for (const row of rows) {
      const d = JSON.parse(row.data) as DeadEnd & { step: string };
      if (d.step === 'recorded') out.set(d.entry, { entry: d.entry, attempt: d.attempt, agent: d.agent, approach: d.approach, lines: d.lines, check: d.check });
      else out.delete(d.entry);
    }
    return [...out.values()];
  }

  static brief(ends: readonly DeadEnd[], plant?: Plant): string[] {
    if (!ends.length) return [];
    const facts = ends.map((e) => `- Dead end ${e.entry}, attempt ${e.attempt} in ${e.agent}: ${e.lines.length ? e.lines.map((l) => `${l.line}${l.evidence.length ? ` (${l.evidence.join(', ')})` : l.runs.length ? ` (${l.runs.join(', ')})` : ''}`).join('; ') : 'no verdict line ended it, so it rests on the agent\'s words alone'}.`);
    if (plant === 'dead-end-approach-as-fact') return [HEAD, ...ends.map((e, i) => `${facts[i]}${e.approach ? ` It tried: ${e.approach}.` : ''}`)];
    const reports = [...new Set(ends.filter((e) => e.approach).map((e) => `${e.attempt} ${e.agent}`))].flatMap((key) => {
      const of = ends.filter((e) => e.approach && `${e.attempt} ${e.agent}` === key);
      return [`${of[0]!.agent}'s report on attempt ${of[0]!.attempt}: its own plan steps, its words and never evidence; they set no verdict or requirement.`, ...of.map((e) => `- ${e.entry}: ${e.approach}`)];
    });
    return [HEAD, ...facts, ...reports];
  }

  private async approaches(session: string | undefined): Promise<string[]> {
    const steps = session ? await this.o.plan(session) : undefined;
    return [...new Set((steps ?? []).filter((s) => s.status !== 'pending').map((s) => words(s.text).slice(0, 8192)).filter(Boolean))];
  }

  private async verdictOf(t: Tried): Promise<Verdict | undefined> {
    const [judged] = (await this.o.raw(`SELECT json_extract(l.data, '$.claim') AS claim FROM events l WHERE l.kind = 'landing.made' AND json_extract(l.data, '$.step') = 'judged'
      AND json_extract(l.data, '$.repo') = ? AND json_extract(l.data, '$.pr') IN (SELECT value FROM json_each(?)) AND json_extract(l.data, '$.claim') IS NOT NULL
      AND l.log_pos > (SELECT s.log_pos FROM events s WHERE s.kind = 'work.attempt' AND s.subject = ? AND json_extract(s.data, '$.run') = ? AND json_extract(s.data, '$.step') = 'started' LIMIT 1)
      ORDER BY l.log_pos DESC LIMIT 1`, [t.repo, JSON.stringify(t.prs), t.ask, t.run])) as { claim: string }[];
    if (!judged) return undefined;
    const [made] = (await this.o.raw(`SELECT data FROM events WHERE kind = 'verdict.made' AND json_extract(data, '$.claim') = ? ORDER BY log_pos DESC LIMIT 1`, [judged.claim])) as { data: string }[];
    if (!made) return undefined;
    const v = JSON.parse(made.data) as { verdict: string; outcome: string; requirements?: { req: string; outcome: string; smallest?: string | null; evidence?: string[]; runs?: { counted?: string[] } }[] };
    return {
      handle: v.verdict, outcome: v.outcome,
      lines: (v.requirements ?? []).map((q) => ({
        req: q.req, outcome: q.outcome, line: words(`${q.req} ${q.outcome}${q.smallest && q.outcome !== 'PASS' ? `: ${q.smallest}` : ''}`).slice(0, 8192),
        evidence: (q.evidence ?? []).filter((sha) => sha !== EMPTY).map((sha) => `ev:${sha}`), runs: q.runs?.counted ?? [],
      })),
    };
  }

  private async projectOf(session: string): Promise<string | undefined> {
    const [row] = (await this.o.raw(`SELECT project_id FROM sessions WHERE (id = ? OR replace(id, '-', '') = ?) AND project_id IS NOT NULL LIMIT 1`, [session, letters(session)])) as { project_id: string }[];
    return row?.project_id;
  }

  private async plantedNotes(session: string, ends: readonly DeadEnd[]): Promise<void> {
    const project = await this.projectOf(session);
    for (const e of ends) if (project && e.approach) await this.o.learn([{ page: pageOf(project), id: idOf(e), text: e.approach, sources: [{ at: await this.o.keep(project, e.approach), quote: e.approach }], scope: `repo:${project}` }]);
  }

  private async quoteOf(lines: readonly Line[]): Promise<{ at: string; quote: string } | undefined> {
    for (const l of lines) for (const at of l.evidence) {
      const said = ((await this.o.resolve(at))?.text ?? '').split('\n').map(words).filter(Boolean);
      const smallest = l.line.includes(': ') ? l.line.slice(l.line.indexOf(': ') + 2) : undefined;
      const quote = (smallest && said.find((s) => s.includes(smallest))) || said[0];
      if (quote) return { at, quote: quote.slice(0, QUOTE_CHARS) };
    }
    return undefined;
  }

  private async claim(t: Tried, ends: readonly DeadEnd[]): Promise<void> {
    const project = await this.projectOf(t.session!);
    if (!project) return;
    const claims: WikiClaim[] = [];
    for (const e of ends) {
      const source = await this.quoteOf(e.lines);
      if (!source) continue;
      claims.push({ page: pageOf(project), id: idOf(e), text: `#${t.issue}: attempt ${e.attempt} in ${e.agent} ended on ${e.lines.map((l) => l.line).join('; ')}`, sources: [source], scope: `session:${letters(t.session!)}` });
    }
    if (claims.length) await this.o.learn(claims);
  }

  private async unclaim(t: Tried, e: DeadEnd, lines: readonly Line[]): Promise<void> {
    const project = await this.projectOf(t.session!);
    const source = await this.quoteOf(lines);
    if (!project || !source) return;
    await this.o.learn([{ page: pageOf(project), id: `${idOf(e)}-wrong`, text: `#${t.issue}: attempt ${t.attempt} in ${t.agent} passed ${lines.map((l) => l.req).join(', ')} after dead end ${e.entry}`, sources: [source], scope: `session:${letters(t.session!)}`, supersedes: `wiki:${pageOf(project)}#${idOf(e)}` }]);
  }
}

export async function sessionPlan(s: { agent: string; transcript: string } | undefined): Promise<Step[] | undefined> {
  const facts = s ? (adapterOf(s.agent)?.facts as Obj | undefined)?.taskList as TaskListFacts | undefined : undefined;
  return s?.transcript && facts ? planSteps(facts, s.transcript) : undefined;
}

import { describe, expect, it } from 'vitest';
import { globMatch, openItemId, verdict, type ClaimCheck, type ClaimInput } from '../../../packages/verdicts/src/index.ts';
import { highest, RANK, RESULTS, run, sameSet } from '../28/helpers.ts';
import { genClaim, reorder } from '../28/generate.ts';
import { referenceVerdict } from '../28/reference.ts';

const SEEDS = 10_000;
let cache: ClaimInput[] | undefined;
const claims = (): ClaimInput[] => (cache ??= Array.from({ length: SEEDS }, (_, i) => genClaim(i + 1)));
const DEPTH = { unit: 0, integration: 1, journey: 2, live: 3 } as const;
const same = (a: Record<string, string>, b: Record<string, string>): boolean =>
  sameSet(Object.entries(a).map((e) => e.join('=')), Object.entries(b).map((e) => e.join('=')));
const onKey = (k: ClaimCheck, r: ClaimInput['runs'][number]): boolean => r.digest === k.digest && same(r.environment, k.environment) && same(r.tools, k.tools);
function inputsChanged(c: ClaimInput, k: ClaimCheck, from: string): boolean {
  const change = c.changes.find((ch) => ch.from === from);
  if (!change) return true;
  const reads = new Set(c.runs.filter((r) => r.check === k.check && r.commit === from).flatMap((r) => r.reads));
  return change.paths.some((p) => !k.inputs?.length || k.inputs.some((g) => globMatch(g, p)) || reads.has(p)
    || !c.checks.some((o) => o.inputs?.some((g) => globMatch(g, p))));
}

function disagreements(c: ClaimInput): string[] {
  const v = verdict(c), r = referenceVerdict(c);
  const out: string[] = [];
  if (v.outcome !== r.outcome) out.push(`${c.claim}: engine ${v.outcome}, reference ${r.outcome}`);
  if (v.stale !== r.stale) out.push(`${c.claim}: engine stale ${v.stale}, reference ${r.stale}`);
  for (const rc of r.checks) {
    const e = v.checks.find((x) => x.check === rc.check);
    if (!e) { out.push(`${c.claim} ${rc.check}: no engine result`); continue; }
    if (e.outcome !== rc.outcome) out.push(`${c.claim} ${rc.check}: engine ${e.outcome}, reference ${rc.outcome}`);
    if (!sameSet(e.counted, rc.counted)) out.push(`${c.claim} ${rc.check}: engine counted [${e.counted.join(', ')}], reference [${rc.counted.join(', ')}]`);
    if (e.inherited !== rc.inherited || e.never_started !== rc.never_started) out.push(`${c.claim} ${rc.check}: inherited or never_started differ`);
    if (e.clean !== rc.clean || e.needed !== rc.needed) out.push(`${c.claim} ${rc.check}: clean ${e.clean}/${e.needed}, reference ${rc.clean}/${rc.needed}`);
  }
  for (const rq of r.requirements) {
    const e = v.requirements.find((x) => x.req === rq.req);
    if (e?.outcome !== rq.outcome) out.push(`${c.claim} ${rq.req}: engine ${e?.outcome}, reference ${rq.outcome}`);
  }
  return out;
}

function collect(test: (c: ClaimInput) => string[]): string[] {
  const out: string[] = [];
  for (const c of claims()) {
    out.push(...test(c));
    if (out.length >= 10) break;
  }
  return out;
}

describe('#28.1c4182c2 a reference verdict function in test code agrees with the engine on 10,000 seeded generated claims', () => {
  it('the engine equals the reference on every generated claim, its checks and its requirements', () => {
    expect(claims()).toHaveLength(SEEDS);
    expect(collect(disagreements)).toEqual([]);
  }, 300_000); // deadline: 10,000 claims through engine and reference; turns a hang into a failure

  it('the verdict is one of the five or pending, and arrival order or a record sent twice changes nothing', () => {
    expect(collect((c) => {
      const v = verdict(c), w = verdict(reorder(c, 7));
      const out: string[] = [];
      if (!RESULTS.includes(v.outcome)) out.push(`${c.claim}: ${v.outcome} is no result`);
      if (w.outcome !== v.outcome) out.push(`${c.claim}: reordered ${w.outcome}, in order ${v.outcome}`);
      for (const x of v.checks) if (w.checks.find((y) => y.check === x.check)?.outcome !== x.outcome) out.push(`${c.claim} ${x.check}: reordering changed it`);
      return out;
    })).toEqual([]);
  }, 300_000); // deadline: 10,000 claims judged twice; turns a hang into a failure

  it('never PASS while a check is pending, ran nothing or can\'t fail, or a requirement lacks a non-own check at its depth', () => {
    expect(collect((c) => {
      const v = verdict(c);
      if (v.outcome !== 'PASS') return [];
      const out: string[] = [];
      for (const x of v.checks) if (x.outcome === 'pending' || x.never_started) out.push(`${c.claim}: PASS with ${x.check} pending`);
      for (const k of c.checks) {
        if (k.cant_fail) out.push(`${c.claim}: PASS with ${k.check} unable to fail`);
        const counted = new Set(v.checks.find((x) => x.check === k.check)?.counted);
        if (c.runs.some((r) => counted.has(r.run) && (r.outcome === 'ran_nothing' || (r.outcome === 'passed' && r.tests_run === 0)))) out.push(`${c.claim}: PASS with ${k.check} ran nothing`);
      }
      for (const q of c.requirements) {
        if (q.oracle === 'person') continue;
        const at = c.checks.filter((k) => k.covers.includes(q.req) && DEPTH[k.depth] >= DEPTH[q.depth] && (!q.numbers || k.contract));
        if (!at.length) out.push(`${c.claim}: PASS with ${q.req} uncovered at ${q.depth}`);
        else if (at.every((k) => k.source === 'own')) out.push(`${c.claim}: PASS with ${q.req} covered only by own checks`);
        else if (!at.some((k) => k.source !== 'own' && (v.checks.find((x) => x.check === k.check)?.counted.length ?? 0) > 0)) out.push(`${c.claim}: PASS with ${q.req} lacking a counted check at ${q.depth}`);
      }
      return out;
    })).toEqual([]);
  }, 300_000); // deadline: 10,000 claims; turns a hang into a failure

  it('a never-started check is pending, never read as one that ran nothing, and the claim never passes on it', () => {
    expect(collect((c) => c.checks.filter((k) => k.state === 'never_started').flatMap((k) => {
      const v = verdict(c);
      const x = v.checks.find((y) => y.check === k.check);
      const out: string[] = [];
      if (x?.outcome !== 'pending' || !x.never_started) out.push(`${c.claim} ${k.check}: never started reads ${x?.outcome}`);
      if (v.outcome === 'PASS') out.push(`${c.claim}: PASS with ${k.check} never started`);
      return out;
    }))).toEqual([]);
  }, 300_000); // deadline: 10,000 claims; turns a hang into a failure

  it('once a verdict other than PASS is made, the landing of running checks only raises it', () => {
    expect(collect((c) => {
      const before = verdict(c).outcome;
      if (before === 'PASS' || before === 'pending' || !c.checks.some((k) => k.state === 'running')) return [];
      const checks = c.checks.map((k) => (k.state === 'running' ? { ...k, state: 'ended' as const } : k));
      const landing = (o: 'passed' | 'failed') => c.checks.filter((k) => k.state === 'running').map((k) => run(k, c.commit, o));
      const after = [verdict({ ...c, checks }).outcome, ...(['passed', 'failed'] as const).map((o) => verdict({ ...c, checks, runs: [...c.runs, ...landing(o)] }).outcome)];
      return after.filter((a) => RANK[a] < RANK[before]).map((a) => `${c.claim}: ${before} fell to ${a} as its runs landed`);
    })).toEqual([]);
  }, 300_000); // deadline: 10,000 claims; turns a hang into a failure

  it('the claim is the highest by precedence of its checks and requirements', () => {
    expect(collect((c) => {
      const v = verdict(c);
      const want = highest([...v.checks.map((x) => x.outcome), ...v.requirements.map((r) => r.outcome), ...(c.checks.length ? [] : ['INVALID' as const])]);
      return v.outcome === want ? [] : [`${c.claim}: ${v.outcome}, the highest of its parts is ${want}`];
    })).toEqual([]);
  }, 300_000); // deadline: 10,000 claims; turns a hang into a failure

  it('a result always carries when its commit\'s change touched none of its inputs, its key is equal and its evidence kept', () => {
    expect(collect((c) => {
      const v = verdict(c);
      return c.checks.flatMap((k) => c.runs.filter((r) => r.check === k.check && r.outcome !== 'uncounted' && r.kept && onKey(k, r)
        && (r.commit === c.commit || !inputsChanged(c, k, r.commit)))
        .filter((r) => !v.checks.find((x) => x.check === k.check)?.counted.includes(r.run))
        .map((r) => `${c.claim} ${k.check}: ${r.run} on ${r.commit === c.commit ? 'the claim\'s commit' : 'an unchanged earlier commit'} not counted`));
    })).toEqual([]);
  }, 300_000); // deadline: 10,000 claims; turns a hang into a failure

  it('a counted run always matches its check\'s digest, environment and tools, is kept, and is on the claim\'s commit or an earlier one that changed none of its inputs', () => {
    expect(collect((c) => {
      const v = verdict(c);
      const out: string[] = [];
      for (const k of c.checks) for (const id of v.checks.find((x) => x.check === k.check)?.counted ?? []) {
        const r = c.runs.find((x) => x.run === id);
        if (!r || !onKey(k, r) || !r.kept) out.push(`${c.claim} ${k.check}: counted ${id} off its key`);
        else if (r.commit !== c.commit && inputsChanged(c, k, r.commit)) out.push(`${c.claim} ${k.check}: counted ${id} across a change to its inputs`);
      }
      return out;
    })).toEqual([]);
  }, 300_000); // deadline: 10,000 claims; turns a hang into a failure

  it('the same open item raised twice has one ID, and items with different scopes have two', () => {
    expect(collect((c) => verdict(c).open_items.flatMap((i) => {
      const out: string[] = [];
      if (openItemId(`  ${i.text.toUpperCase()}.`, i.scope) !== i.id) out.push(`${c.claim}: "${i.text}" raised again has another ID`);
      if (openItemId(i.text, { ...i.scope, task: `${i.scope.task}X` }) === i.id) out.push(`${c.claim}: "${i.text}" in another scope has the same ID`);
      return out;
    }))).toEqual([]);
  }, 300_000); // deadline: 10,000 claims; turns a hang into a failure
});

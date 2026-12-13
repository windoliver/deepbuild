import { kindOf, nameOf } from './core.mjs';

const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v) => JSON.stringify(v ?? null);

export const callLines = (lines) => lines.filter((line) => isObject(line.call));

export function whatCountsOf(answer) {
  const reply = isObject(answer?.reply) ? answer.reply : {};
  return {
    issues: reply.issues ?? null,
    revision_hash: isObject(answer?.presented) ? answer.presented.hash ?? null : null,
    snapshot_hashes: Array.isArray(reply.snapshots) ? reply.snapshots.map((s) => (isObject(s) ? s.sha256 ?? null : null)) : [],
    revisions: Array.isArray(reply.revisions) ? reply.revisions : null,
  };
}

export function firstReplyDifference(lines, answers, reference) {
  for (const line of callLines(lines)) {
    const [got, want] = [whatCountsOf(answers.get(line.id)), whatCountsOf(reference.get(line.id))];
    for (const key of Object.keys(want)) {
      if (text(got[key]) !== text(want[key])) return `${nameOf(line)}: its ${key} is ${text(got[key]).slice(0, 400)}, and the core fed one line at a time gives ${text(want[key]).slice(0, 400)}`;
    }
  }
  return null;
}

export function countsSeen(lines, reference) {
  const seen = { issues: 0, revision_hash: 0, snapshot_hashes: 0, revisions: 0 };
  for (const line of callLines(lines)) {
    const w = whatCountsOf(reference.get(line.id));
    if (Array.isArray(w.issues)) seen.issues += 1;
    if (typeof w.revision_hash === 'string') seen.revision_hash += 1;
    if (w.snapshot_hashes.some((h) => typeof h === 'string')) seen.snapshot_hashes += 1;
    if (w.revisions?.length) seen.revisions += 1;
  }
  return seen;
}

export function patchRevisions(lines, answers) {
  const rows = callLines(lines).filter((l) => kindOf(l) === 'revisions').flatMap((l) => answers.get(l.id)?.reply?.revisions ?? []);
  return new Map(callLines(lines).filter((l) => kindOf(l) === 'patch').map((l) => {
    const id = l.call.patch.patch;
    const row = rows.find((r) => Array.isArray(r?.patches) && r.patches.includes(id));
    const reply = answers.get(l.id)?.reply ?? {};
    return [l.id, { patch: id, writer: l.call.session, outcome: reply.outcome ?? null, rev: reply.rev ?? null, hash: row?.hash ?? null }];
  }));
}

export const ranOf = (answer) => (Array.isArray(answer?.ran) && answer.ran.length === 2 && answer.ran.every(Number.isInteger) && answer.ran[0] <= answer.ran[1] ? answer.ran : null);

export function firstOverlapWithAlone(lines, answers) {
  const calls = callLines(lines).map((line) => ({ line, ran: ranOf(answers.get(line.id)) }));
  const missing = calls.find((c) => c.ran === null);
  if (missing) return `${nameOf(missing.line)} was answered with no record of its run, as "ran": [start, end] in whole microseconds: ${text(answers.get(missing.line.id)).slice(0, 300)}`;
  for (const a of calls.filter((c) => ['revision', 'check'].includes(kindOf(c.line)))) {
    for (const b of calls) {
      if (b === a) continue;
      if (a.ran[0] < b.ran[1] && b.ran[0] < a.ran[1]) return `${nameOf(a.line)} ran ${text(a.ran)} µs, and ${nameOf(b.line)} ran ${text(b.ran)} µs beside it`;
    }
  }
  return null;
}

export function nearestRank(values, p) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(p * sorted.length) - 1)];
}

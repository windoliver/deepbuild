import { describe, it } from 'vitest';
import {
  AC, PROMPT, SOFTER, TIMEOUT, answerAsk, asksAfter, brief, canonicalHash, counted, failsNaming, job, lastPos, none, outputShas, proof, shasOf, show, soundArgs,
  soundResult, soundWorld, type Files, type HubTwin, type Line,
} from './helpers.ts';

const TOOL = 'stub-sound@1.0.0';
const IDS = ['c1', 'c2', 'c3', 'c4'];
const candidates = (prompt: string): Files[] => [1, 2, 3, 4].map((i) => soundResult({ prompt, pad: i - 1, seed: 1064 + i }));
const sorted = (m: Record<string, string>): string => JSON.stringify(Object.fromEntries(Object.keys(m).sort().map((k) => [k, m[k]])));

async function pickFailures(plant?: HubTwin): Promise<string[]> {
  const made = { [PROMPT]: candidates(PROMPT), [SOFTER]: candidates(SOFTER) };
  const w = await soundWorld([{ tool: TOOL, kind: 'sound', answers: made }], plant);
  const args = soundArgs(TOOL, PROMPT, { candidates: 4 });
  const failures: string[] = [];
  const seen: Line = {};
  const pos = await lastPos(w);
  const first = await counted(w, () => job(w, args));
  const opened = await asksAfter(w, pos);
  seen['first'] = { started: first.started, reply: first.outcome.value, asks: opened };
  const v = first.outcome.value;
  if (opened.length > 1) failures.push(`the sound job with candidates: 4 opened ${opened.length} asks for one kind and prompt: the second ask is ${opened[1]!.handle} (${opened[1]!.text.slice(0, 300)})`);
  if (v.status !== 'held' || typeof v.ask !== 'string') {
    failures.push(`the sound job with candidates: 4 isn't held on an ask: ${brief(first)}`);
    proof(`ac3-pick${plant ? `-${plant}` : ''}.json`, seen);
    return failures;
  }
  const ask = opened.find((a) => a.handle === v.ask);
  if (!ask) failures.push(`the held reply's ask ${v.ask} isn't in the record's ask.created events`);
  else {
    if (ask.data.kind !== 'taste' || !ask.text.includes('job.pick')) failures.push(`${ask.handle} isn't a taste ask from job.pick: ${ask.text.slice(0, 600)}`);
    const ids = ((ask.data.options ?? []) as Line[]).map((o) => o.id);
    if (JSON.stringify(ids) !== JSON.stringify(IDS)) failures.push(`${ask.handle}'s options are ${JSON.stringify(ids)}, not one per candidate, c1 to c4`);
  }
  const held = (v.candidates ?? {}) as Line;
  made[PROMPT].forEach((files, k) => {
    const id = IDS[k]!;
    const want = shasOf(files);
    const got = outputShas(held[id] ?? {});
    if (sorted(got) !== sorted(want)) failures.push(`candidate ${id}'s outputs are ${show(got, 400)}, not the stub's ${show(want, 400)}`);
    if (held[id]?.sha256 !== canonicalHash(want)) failures.push(`candidate ${id}'s sha256 is ${show(held[id]?.sha256)}, not ${canonicalHash(want)}, the SHA-256 of its outputs' canonical JSON`);
  });

  const again = await counted(w, () => job(w, args));
  const afterAgain = await asksAfter(w, pos);
  seen['again'] = { started: again.started, reply: again.outcome.value };
  if (again.outcome.value.status !== 'held' || again.outcome.value.ask !== v.ask) failures.push(`asked again before your answer, the job isn't held on the same ask ${v.ask}: ${brief(again)}`);
  if (again.started !== 0) failures.push(`asked again before your answer, the job started ${again.started} process${again.started === 1 ? '' : 'es'}`);
  if (afterAgain.length !== opened.length) failures.push(`asked again before your answer, the job opened ${afterAgain.slice(opened.length).map((a) => a.handle).join(', ')}`);

  const answered = await answerAsk(w, v.ask, 'c2');
  seen['answered'] = answered;
  if (answered.code !== 0) {
    failures.push(`deep inbox answer ${v.ask} c2 wasn't taken: exit ${answered.code}, ${answered.said.slice(0, 600)}`);
    proof(`ac3-pick${plant ? `-${plant}` : ''}.json`, seen);
    return failures;
  }
  const want2 = shasOf(made[PROMPT][1]!);
  const pickPos = await lastPos(w);
  const picked = await counted(w, () => job(w, args));
  const pickedAsks = await asksAfter(w, pickPos);
  seen['picked'] = { started: picked.started, reply: picked.outcome.value, asks: pickedAsks };
  const p = picked.outcome.value;
  if (p.status !== 'done' || p.receipt?.cache !== 'hit') failures.push(`after your pick of c2 the same prompt and model isn't a done cache hit: ${brief(picked)}`);
  if (sorted(outputShas(picked.outcome)) !== sorted(want2)) failures.push(`after your pick the same request answers ${show(outputShas(picked.outcome), 400)}, not the pick c2's outputs ${show(want2, 400)}`);
  if (p.receipt?.pick?.candidate !== 'c2' || p.receipt?.pick?.sha256 !== canonicalHash(want2)) failures.push(`the receipt's pick is ${show(p.receipt?.pick)}, not c2 by its hash ${canonicalHash(want2)}`);
  if (picked.started !== 0) failures.push(`after your pick the same request started ${picked.started} process${picked.started === 1 ? '' : 'es'}`);
  if (pickedAsks.length) failures.push(`after your pick the same prompt and model opened a second ask: ${pickedAsks.map((a) => a.handle).join(', ')}`);

  const changedPos = await lastPos(w);
  const changed = await counted(w, () => job(w, soundArgs(TOOL, SOFTER, { candidates: 4 })));
  const changedAsks = await asksAfter(w, changedPos);
  seen['changed'] = { started: changed.started, reply: changed.outcome.value, asks: changedAsks };
  const c = changed.outcome.value;
  if (c.status !== 'held' || typeof c.ask !== 'string' || c.ask === v.ask) failures.push(`the changed prompt ${JSON.stringify(SOFTER)} isn't held on a new ask: ${brief(changed)}`);
  if (changedAsks.length !== 1 || changedAsks[0]!.handle !== c.ask) failures.push(`the changed prompt opened ${changedAsks.length} asks (${changedAsks.map((a) => a.handle).join(', ')}), not the one it is held on`);
  if (changed.started < 1) failures.push(`the changed prompt is a new key, and it ran no tool: ${brief(changed)}`);
  proof(`ac3-pick${plant ? `-${plant}` : ''}.json`, seen);
  return failures;
}

describe(`${AC[3]} a sound job with candidates: 4 opens one taste ask, and the pick plays by its hash with no second ask`, () => {
  it(`${AC[3]} candidates: 4 opens one taste ask with c1 to c4; asked again it is held on that ask; the pick c2 is recorded by its hash and answered from the cache with no ask or process; a changed prompt opens a new ask`, async () => {
    none(await pickFailures(), 'the sound job with candidates: 4 and its pick');
  }, TIMEOUT);

  it(`${AC[3]} the planted gen-asks-per-candidate opens one ask per candidate and fails, naming the second ask`, async () => {
    failsNaming(await pickFailures('gen-asks-per-candidate'), /the second ask is ask:\d+/, 'the planted gen-asks-per-candidate');
  }, TIMEOUT);
});

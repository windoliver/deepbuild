import { it } from 'vitest';
import {
  AC, PROMPT, SOFTER, TIMEOUT, answerAsk, asksAfter, brief, canonicalHash, counted, done, failsNaming, job, kept, lastPos, none, outputShas, proof, read, shasOf, show, soundArgs, soundResult, soundWorld,
  type Ask, type Files, type HubTwin, type Line, type Run, type World,
} from '../helpers.ts';

const TOOL = 'coin-stub@1.0.0';
const CANDIDATES = ['c1', 'c2', 'c3', 'c4'];
const PICKED = 'c3';

const candidatesFor = (prompt: string): Files[] => CANDIDATES.map((_, i) => soundResult({ prompt, seed: 1064 + i }));
const hashOf = (files: Files): string => canonicalHash(shasOf(files));
const handles = (asks: Ask[]): string => show(asks.map((a) => a.handle));

async function runWithCandidates(w: World, prompt: string): Promise<{ run: Run; asks: Ask[] }> {
  const before = await lastPos(w);
  const run = await counted(w, () => job(w, soundArgs(TOOL, prompt, { candidates: 4 })));
  return { run, asks: await asksAfter(w, before) };
}

function judgeHeldAsk(w: World, held: Line, asks: Ask[], coin: Files[]): string[] {
  const failures: string[] = [];
  if (asks.length !== 1) failures.push(`the first candidates: 4 run of "${PROMPT}" opened ${asks.length} asks where one taste ask for its kind and prompt was due${asks[1] ? `; the second ask, ${asks[1].handle}: ${asks[1].text.slice(0, 400)}` : ''}`);
  CANDIDATES.forEach((id, i) => {
    const candidate = (held['candidates'] as Line | undefined)?.[id] as Line | undefined;
    if (candidate?.['sha256'] !== hashOf(coin[i]!)) failures.push(`the held reply's candidate ${id} reads sha256 ${show(candidate?.['sha256'])}, not ${hashOf(coin[i]!)}, the hash of its outputs by name without the prefix`);
    else if (canonicalHash(outputShas(candidate)) !== hashOf(coin[i]!)) failures.push(`the held reply's candidate ${id} lists the outputs ${show(outputShas(candidate))}, not ${show(shasOf(coin[i]!))}`);
  });
  const ask = asks.find((a) => a.handle === held['ask']);
  if (!ask) return [...failures, `the held reply names the ask ${show(held['ask'])}, which no ask.created event of the run raised; the run raised ${handles(asks)}`];
  if (ask.data['kind'] !== 'taste') failures.push(`${ask.handle} is a ${show(ask.data['kind'])} ask, not a taste ask`);
  const options = ((ask.data['options'] as Line[] | undefined) ?? []).map((o) => o?.['id']);
  if (show(options) !== show(CANDIDATES)) failures.push(`${ask.handle}'s options are ${show(options)}, not one per candidate, ${show(CANDIDATES)}`);
  const pinned = ask.data['pinned_to'] as Line | undefined;
  if (pinned?.['kind'] !== 'evidence' || typeof pinned['ref'] !== 'string' || !kept(w, pinned['ref'])) return [...failures, `${ask.handle} isn't pinned to a manifest the evidence store holds: pinned_to ${show(pinned)}`];
  const manifest = read(w, pinned['ref'], `${ask.handle}'s manifest`).toString('utf8');
  coin.forEach((files, i) => { if (!manifest.includes(hashOf(files))) failures.push(`${ask.handle}'s manifest ${pinned['ref']} doesn't list ${CANDIDATES[i]} by its hash ${hashOf(files)}: ${manifest.slice(0, 600)}`); });
  return failures;
}

async function judgePick(w: World, coin: Files[]): Promise<{ failures: string[]; seen: Line }> {
  const seen: Line = {};
  const first = await runWithCandidates(w, PROMPT);
  const held = first.run.outcome.value;
  seen['first'] = { started: first.run.started, reply: held, asks: first.asks.map((a) => a.text) };
  if (first.run.outcome.isError || held['status'] !== 'held' || typeof held['ask'] !== 'string') {
    return { failures: [`the first candidates: 4 run of "${PROMPT}" isn't held on a taste ask: ${brief(first.run)}; the run raised ${handles(first.asks)}`], seen };
  }
  const failures = judgeHeldAsk(w, held, first.asks, coin);

  const answered = await answerAsk(w, held['ask'], PICKED);
  seen['answered'] = answered;
  if (answered.code !== 0) return { failures: [...failures, `deep inbox answer ${held['ask']} ${PICKED} didn't take the pick: exit ${answered.code}, ${answered.said.slice(-600)}`], seen };

  const pickedFiles = coin[CANDIDATES.indexOf(PICKED)]!;
  const picked = hashOf(pickedFiles);
  const again = await runWithCandidates(w, PROMPT);
  const receipt = (again.run.outcome.value['receipt'] ?? {}) as Line;
  seen['again'] = { started: again.run.started, reply: again.run.outcome.value, asks: again.asks.map((a) => a.text) };
  if (!done(again.run.outcome)) failures.push(`asked again with the same prompt and model after the pick of ${PICKED}, the run isn't done with the pick: ${brief(again.run)}`);
  else {
    if (canonicalHash(outputShas(again.run.outcome)) !== picked) failures.push(`asked again after the pick, the run plays the outputs ${show(outputShas(again.run.outcome))}, not ${PICKED}'s ${show(shasOf(pickedFiles))}`);
    const pick = (receipt['pick'] ?? {}) as Line;
    if (receipt['cache'] !== 'hit' || pick['candidate'] !== PICKED || pick['sha256'] !== picked) failures.push(`asked again after the pick, the receipt ${show(receipt)} doesn't read cache hit with the pick ${PICKED} by its hash ${picked}`);
  }
  if (again.asks.length) failures.push(`asked again with the same prompt and model after the pick, the run raised ${handles(again.asks)} where no ask was due`);
  if (again.run.started) failures.push(`asked again with the same prompt and model after the pick, the run started ${again.run.started} processes where none was due`);

  const changed = await runWithCandidates(w, SOFTER);
  const reply = changed.run.outcome.value;
  seen['changed'] = { started: changed.run.started, reply, asks: changed.asks.map((a) => a.text) };
  if (changed.run.outcome.isError || reply['status'] !== 'held' || reply['ask'] === held['ask'] || changed.asks.length !== 1 || changed.asks[0]!.handle !== reply['ask']) {
    failures.push(`the changed prompt "${SOFTER}" isn't held on one new taste ask (the first run's was ${held['ask']}): ${brief(changed.run)}; the run raised ${handles(changed.asks)}`);
  }
  if (!changed.run.started) failures.push(`the changed prompt "${SOFTER}" started no process: the tool must run for a new key`);
  return { failures, seen };
}

async function judged(plant?: HubTwin): Promise<string[]> {
  const coin = candidatesFor(PROMPT);
  const w = await soundWorld([{ tool: TOOL, kind: 'sound', answers: { [PROMPT]: coin, [SOFTER]: candidatesFor(SOFTER) } }], plant);
  const { failures, seen } = await judgePick(w, coin);
  proof(`ac3-pick${plant ? `-planted-${plant}` : ''}.json`, { failures, seen });
  return failures;
}

it(`${AC[3]} a sound job with candidates: 4 opens one taste ask for its kind and prompt, the pick of c3 by its hash plays when the same prompt and model are asked again with no ask and no process, and a changed prompt runs the tool and opens a new ask`, async () => {
  none(await judged(), 'the candidates: 4 pick flow');
}, TIMEOUT);

it(`${AC[3]} a planted flow that opens one ask per candidate fails, naming the second ask`, async () => {
  failsNaming(await judged('gen-asks-per-candidate'), /the second ask, ask:\S+/, 'gen-asks-per-candidate');
}, TIMEOUT);

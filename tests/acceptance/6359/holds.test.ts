import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { checkFile, MIN, must, mustFail, PERSON, requirement, SHOP, waitUntil, type Line, type World } from '../1332/helpers.ts';
import { names, type ClaudeSession } from '../352/helpers.ts';
import {
  answerKeepBoth, approvedRun, EIGHT, hooksUntil, keepWhich, keepWhichAsked, named, open, rowOf, SEVEN, startedOn, stillLives, waitsForYourSession, yourSession,
} from './helpers.ts';

const BOTH_AT_ONCE = `work through #${SEVEN} and #${EIGHT} with Claude Code, two at a time`;
const ONE_ISSUE = `work through #${SEVEN} with Claude Code, one at a time`;
const URL_OF_SEVEN = `https://github.com/${SHOP}/issues/${SEVEN}`;
const LINK = `Fix the totals as ${URL_OF_SEVEN} asks.`;
const WORDS = `Round the totals to cents, like issue ${EIGHT}.`;

function handDefinition(w: World, ask: string): void {
  const file = join(w.tmp, 'drafts.json');
  const { drafts } = JSON.parse(readFileSync(file, 'utf8')) as { drafts: Line[] };
  drafts.push({ ask, requirements: [requirement('R1', 'the totals are in cents', checkFile(EIGHT))], deliverables: [], budget: null });
  writeFileSync(file, `${JSON.stringify({ drafts }, null, 2)}\n`);
}
function handReading(w: World): void {
  const reading = {
    source_id: `${SHOP}#${SEVEN}`, link: URL_OF_SEVEN, title: `Issue ${SEVEN}`, body: `The shop does ${SEVEN}.`, criteria: [`the shop does ${SEVEN}`],
    authors: [{ handle: PERSON, role: 'owner' }], updated: new Date().toISOString(),
  };
  writeFileSync(join(w.tmp, 'work.json'), `${JSON.stringify({ readings: [reading] }, null, 2)}\n`);
}
async function opensTask(w: World, s: ClaudeSession, titled: (title: string) => boolean): Promise<void> {
  const opened = await hooksUntil(w, s, (its) => its.some((e) => e.kind === 'task.created' && titled(String(e.data.title))));
  must(opened !== undefined, `BLOCKED: session ${s.id}'s prompt opened no task`);
}
interface Prompted { w: World; linked: ClaudeSession; worded: ClaudeSession; run: string }
async function linkAndWords(plant?: string): Promise<Prompted> {
  const w = await open(plant);
  handDefinition(w, WORDS);
  handReading(w);
  const linked = await yourSession(w, 'fix-totals', LINK);
  await opensTask(w, linked, (title) => title === `Issue ${SEVEN}`);
  const worded = await yourSession(w, 'round-totals', WORDS);
  await opensTask(w, worded, () => true);
  return { w, linked, worded, run: await approvedRun(w, BOTH_AT_ONCE) };
}
async function onlyTheLinkHolds({ w, linked, worded, run }: Prompted): Promise<void> {
  const settled = await waitUntil(async () => w.on(EIGHT).length > 0 || names((await rowOf(w, run, EIGHT))?.waits_on ?? '', worded.id), 20 * MIN);
  must(settled === true, `BLOCKED: #${EIGHT} neither started nor waited on a session`);
  must(w.on(EIGHT).length > 0, `#${EIGHT} waits for session ${worded.id}, whose prompt says its number and gave no link`);
  await waitsForYourSession(w, run, SEVEN, linked);
}

test(named(4), async () => {
  await onlyTheLinkHolds(await linkAndWords());

  const planted = await linkAndWords('map-reads-issue-from-words');
  await mustFail('a map that reads the number from the words', () => onlyTheLinkHolds(planted), [`#${EIGHT}`, planted.worded.id]);
}, 75 * MIN);

const SETTLED_MS = 6_000;
async function oneKeepWhich(w: World, yours: ClaudeSession, launch: { started: number; steps: { what: string; at: number }[] }): Promise<void> {
  const compared = await hooksUntil(w, yours, (its) => its.some((e) => e.ts >= (launch.steps.find((s) => s.what === 'turn')?.at ?? Infinity) + SETTLED_MS));
  must(compared !== undefined, `BLOCKED: session ${yours.id} never hooked again after the attempt on #${SEVEN} was in the map`);
  const asks = keepWhich(await w.events(), SEVEN);
  expect(asks.map((e) => e.data.question), `the record holds one "keep which?" ask for #${SEVEN}`).toHaveLength(1);
}
const turning = (w: World, launch: number) => waitUntil(() => w.on(SEVEN).find((l) => l.launch === launch && l.steps.some((s) => s.what === 'turn')), 15 * MIN);

test(named(5, 'given for two sessions of yours before the run starts one'), async () => {
  const w = await open();
  const yours = await yourSession(w, `issue-${SEVEN}`);
  const other = await yourSession(w, `issue-${SEVEN}-again`);
  const ask = await keepWhichAsked(w, SEVEN, other);
  const run = await approvedRun(w, BOTH_AT_ONCE);
  const further = await waitUntil(async () => startedOn(await w.events(), EIGHT).length > 0, 20 * MIN);
  must(further === true, `BLOCKED: the run started no attempt on #${EIGHT}`);
  const answered = await answerKeepBoth(w, ask);

  const attempt = await turning(w, 1);
  expect(attempt, `after "Keep both" on #${SEVEN} the run goes on beside sessions ${yours.id} and ${other.id}: its row reads ${JSON.stringify(await rowOf(w, run, SEVEN) ?? null)}`).toBeDefined();
  expect(startedOn(await w.events(), SEVEN).map((e) => [e.data.attempt, e.log_pos > answered.log_pos]), `#${SEVEN} waited until "Keep both", then attempt 1 started`).toEqual([[1, true]]);
  await oneKeepWhich(w, yours, attempt!);
  await stillLives(w, yours);
  await stillLives(w, other);
}, 60 * MIN);

test(named(5, "given for your session and the run's attempt, before the next one"), async () => {
  const w = await open();
  const run = await approvedRun(w, ONE_ISSUE);
  const first = await turning(w, 1);
  must(first !== undefined, `BLOCKED: the run started no attempt on #${SEVEN}`);
  const yours = await yourSession(w, `issue-${SEVEN}`);
  await answerKeepBoth(w, await keepWhichAsked(w, SEVEN, yours));
  w.kill(first);

  const next = await turning(w, 2);
  expect(next, `after "Keep both" the next attempt on #${SEVEN} starts beside session ${yours.id}: its row reads ${JSON.stringify(await rowOf(w, run, SEVEN) ?? null)}`).toBeDefined();
  expect(startedOn(await w.events(), SEVEN).map((e) => e.data.attempt), `the record's attempts on #${SEVEN}`).toEqual([1, 2]);
  await oneKeepWhich(w, yours, next!);
  await stillLives(w, yours);
}, 60 * MIN);

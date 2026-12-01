import { afterAll, beforeAll, expect, it } from 'vitest';
import { session, tag, type Session } from '../63/corpus.ts';
import { cleanup } from '../63/helpers.ts';
import { openWorld, type World } from '../63/world.ts';
import { recordLinkProblems, walkProblems } from './checks.ts';
import { answerWithOption, confirmWiderMatch, deepRead, raiseChoice } from './world.ts';
import { linksFromText, withoutLinks } from './wrong.ts';

const QUESTION = 'Keep the store on SQLite, which every test fixture already seeds and the nightly backup already copies, or move it to plain files, which the two import scripts would read without a driver but the migration would have to rewrite by hand?';

let w: World;
let asking: Session;
let ask: string;
let decision: string;
let elsewhere: string;

beforeAll(async () => {
  w = await openWorld();
  const earlier = session(1031, { project: 'api', count: 4, size: 200 });
  await w.seed([earlier]);
  const narrower = await answerWithOption(w, await raiseChoice(w, earlier, QUESTION), 'files');
  elsewhere = await raiseChoice(w, earlier, 'Keep the api cache on SQLite or in plain files?');
  asking = session(1030, { project: 'web', count: 5, size: 200, texts: { 3: `${tag(1030, 3)} The port is settled by ask:7, and ${elsewhere} is still open for the api cache, so the web store is what is left to settle.` } });
  await w.seed([asking]);
  ask = await raiseChoice(w, asking, QUESTION);
  decision = await confirmWiderMatch(w, ask, narrower);
  await w.record.sync();
}, 600_000);

afterAll(async () => {
  await w?.close();
  await cleanup();
});

it("#1030.415ed7cb from a session handle, two reads reach the decision that answered the session's ask, with no deep find; a planted slicer that returns no links fails, naming the handle", () => {
  const real = deepRead(w.root);
  const planted = walkProblems(withoutLinks(real), asking.handle, { ask, decision });
  console.log(`a planted slicer that returns no links: ${planted.problems.join('; ')}`);
  expect(planted.problems.length, 'the walk fails on a slicer that returns no links').toBeGreaterThan(0);
  expect(planted.problems.join('\n'), 'naming the handle').toContain(asking.handle);

  const reads: string[] = [];
  const walked = walkProblems((handle, cursor) => { reads.push(handle); return real(handle, cursor); }, asking.handle, { ask, decision });
  for (const [at, reply] of walked.replies.entries()) console.log(`read ${at + 1}, deep read ${reads[at]} --slice --json: ${reply}`);
  expect(walked.problems, `the walk from ${asking.handle} to ${decision}`).toEqual([]);
  expect(reads, 'two reads, each a deep read').toEqual([asking.handle, ask]);
}, 600_000);

it('#1030.b46a06a8 a transcript message whose text holds "ask:7" adds no link to ask 7; a planted slicer that links from text fails, naming the message', () => {
  const message = `${asking.handle}#m3`;
  const record = { refers: [ask], written: [{ message, handle: 'ask:7' }, { message, handle: elsewhere }] };
  const real = deepRead(w.root);
  const planted = recordLinkProblems(linksFromText(real), asking.handle, record);
  console.log(`a planted slicer that links from text: ${planted.join('; ')}`);
  expect(planted.join('\n'), 'the check fails on a slicer that links from text, naming the message').toContain(`${message}: its text holds ask:7`);

  expect(recordLinkProblems(real, asking.handle, record), `the links of ${asking.handle} are the record's, none from its text`).toEqual([]);
}, 600_000);

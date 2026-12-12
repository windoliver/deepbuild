import { describe, it } from 'vitest';
import {
  AC, TIMEOUT, answerTo, brief, drawing, failsNaming, imageModel, install, job, message, modelPackage, mostOpen, none, openFixture, openWorld, outputOf, promptOf,
  startMcp, statusOf, type Call, type Fixture, type World,
} from './helpers.ts';

const NAME = 'single';
const JOINED = 'a windmill on a hill, asked twice';
const FIRST = 'a fox in the snow, one of two';
const SECOND = 'a heron in the reeds, two of two';
const WINDOW_MS = 5000;

interface Judged { join: string[]; bounded: string[] }

async function judgeCalls(plant?: string): Promise<Judged> {
  let w: World;
  let fixture: Fixture;
  try {
    w = await openWorld(plant ? { plant } : {});
    fixture = await openFixture();
  } catch (e) { return { join: [message(e)], bounded: [message(e)] }; }
  const installed = await install(w, modelPackage(w, 'test/images-single', [imageModel(NAME, fixture.endpoint, { concurrent: 1 })]));
  if (!installed.open) { const f = [`test/images-single, registering ${NAME} with concurrent: 1 at ${fixture.endpoint}, isn't installed and loaded: ${installed.reason}`]; return { join: f, bounded: f }; }
  const other = await startMcp(w.base.home, w.base.repo);
  const join: string[] = [];
  const asked = (prompts: string[], n: number) => (calls: readonly Call[]): boolean => calls.filter((c) => prompts.includes(promptOf(c))).length >= n;
  fixture.respond = (body) => (String(body.prompt ?? '') === JOINED ? { ...answerTo(body), wait: fixture.until(asked([JOINED], 2), WINDOW_MS) } : answerTo(body));
  const args = drawing(NAME, JOINED);
  const a = job(w.mcp, args);
  if (!(await fixture.until(asked([JOINED], 1), 300_000))) join.push(`the first drawing never reached the fixture: ${brief(await a)}`);
  const b = job(other, args);
  const [ra, rb] = await Promise.all([a, b]);
  const calls = fixture.calls.filter((c) => promptOf(c) === JOINED);
  if (calls.length !== 1) join.push(`two requests with one key made ${calls.length} calls to the model, not one`);
  const fa = outputOf(ra, 'frame.0')?.sha256;
  const fb = outputOf(rb, 'frame.0')?.sha256;
  if (statusOf(ra) !== 'done' || statusOf(rb) !== 'done' || !fa || fa !== fb || fa !== calls[0]?.sent) join.push(`the two requests with one key aren't both done with the one picture the fixture answered (${String(calls[0]?.sent)}): ${brief(ra)} | ${brief(rb)}`);
  const bounded: string[] = [];
  fixture.respond = (body) => ({ ...answerTo(body), wait: fixture.until(asked([FIRST, SECOND], 2), WINDOW_MS) });
  const [rx, ry] = await Promise.all([job(w.mcp, drawing(NAME, FIRST)), job(other, drawing(NAME, SECOND))]);
  const two = fixture.calls.filter((c) => [FIRST, SECOND].includes(promptOf(c)));
  if (two.length !== 2) bounded.push(`the two drawings with different keys made ${two.length} calls, not two: ${brief(rx)} | ${brief(ry)}`);
  const most = mostOpen(two);
  if (most > 1) bounded.push(`with concurrent: 1, ${most} calls to ${NAME} were open at once at the fixture: ${two.map((c) => `${promptOf(c)} ${c.start}..${c.end}`).join(', ')}`);
  if (statusOf(rx) !== 'done' || statusOf(ry) !== 'done') bounded.push(`the two drawings with different keys aren't both done: ${brief(rx)} | ${brief(ry)}`);
  return { join, bounded };
}

let right: Promise<Judged> | undefined;
const judged = (): Promise<Judged> => (right ??= judgeCalls());

describe(`${AC[5]} two sessions asking the same key make one call, and with concurrent: 1 two keys never overlap at the fixture, which a planted unbounded runner fails`, () => {
  it(`${AC[5]} a second request with a running drawing's key, from another deep mcp, makes no call of its own and gets the same picture`, async () => {
    none((await judged()).join, 'two requests with one key');
  }, TIMEOUT);

  it(`${AC[5]} with concurrent: 1, two drawings with different keys started at once never overlap at the fixture`, async () => {
    none((await judged()).bounded, 'two keys on a model with concurrent: 1');
  }, TIMEOUT);

  it(`${AC[5]} the planted images-unbounded, which starts every call at once, fails it with two calls open at once at the fixture`, async () => {
    failsNaming((await judgeCalls('images-unbounded')).bounded, /calls to single were open at once at the fixture/, 'images-unbounded');
  }, TIMEOUT);
});

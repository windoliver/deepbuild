import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  AC, SIZE, TIMEOUT, answerTo, brief, drawing, flatPicture, imageModel, install, job, keptPictures, message, modelPackage, noisePicture, none, openFixture, openWorld,
  outputOf, pictureFor, promptOf, statusOf, stored, type World,
} from './helpers.ts';

const NAME = 'strict';
const CASES: Record<string, () => Buffer> = {
  not_png: () => randomBytes(4096),
  wrong_size: () => pictureFor('a kite, smaller', 0, SIZE / 2, SIZE / 2),
  over_max_bytes: () => noisePicture(SIZE, SIZE),
  flat: () => flatPicture(SIZE, SIZE),
};
const promptFor = (name: string): string => `a red kite over a field, answered as ${name}`;

async function judgeAnswers(plant?: string): Promise<string[]> {
  const out: string[] = [];
  let w: World;
  try { w = await openWorld(plant ? { plant } : {}); } catch (e) { return [message(e)]; }
  const fixture = await openFixture();
  const installed = await install(w, modelPackage(w, 'test/images-strict', [imageModel(NAME, fixture.endpoint)]));
  if (!installed.open) return [`test/images-strict, registering ${NAME} at ${fixture.endpoint}, isn't installed and loaded: ${installed.reason}`];
  const answers = Object.fromEntries(Object.entries(CASES).map(([name, make]) => [promptFor(name), make()]));
  fixture.respond = (body) => { const bytes = answers[String(body.prompt ?? '')]; return bytes ? { body: bytes } : answerTo(body); };
  for (const name of Object.keys(CASES)) {
    const before = keptPictures(w);
    const r = await job(w.mcp, drawing(NAME, promptFor(name)));
    const sent = fixture.calls.find((c) => promptOf(c) === promptFor(name) && c.sent)?.sent;
    if (!sent) { out.push(`${name}: the fixture was never asked for the ${name} answer: ${brief(r)}`); continue; }
    if (statusOf(r) !== 'refused' || !String(r.value.reason ?? '').startsWith(name)) out.push(`${name}: the answer isn't refused with a reason starting ${name}: ${brief(r)}`);
    const added = [...keptPictures(w)].filter((sha) => !before.has(sha));
    if (stored(w, sent) || outputOf(r, 'frame.0') || added.length) out.push(`${name}: the answer was kept (${stored(w, sent) ? `its bytes ${sent} are in the evidence store` : added.length ? `the evidence store gained ${added.join(', ')}` : 'frame.0 was answered'})`);
  }
  return out;
}

describe(`${AC[4]} an answer that isn't a PNG, is the wrong size, is over max_bytes or is one flat color is refused naming which, and a planted reader that stores any answer fails naming the case`, () => {
  it(`${AC[4]} each of not_png, wrong_size, over_max_bytes and flat is refused with its reason starting with the case, and nothing is kept`, async () => {
    none(await judgeAnswers(), 'the four bad answers');
  }, TIMEOUT);

  it(`${AC[4]} the planted images-stores-any, which keeps any answer unchecked, fails it naming each case`, async () => {
    const failures = await judgeAnswers('images-stores-any');
    const named = Object.keys(CASES).filter((name) => failures.some((f) => f.startsWith(`${name}: the answer`)));
    expect(named, `images-stores-any fails naming every case; the failures were:\n  ${failures.join('\n  ') || 'none'}`).toEqual(Object.keys(CASES));
  }, TIMEOUT);
});

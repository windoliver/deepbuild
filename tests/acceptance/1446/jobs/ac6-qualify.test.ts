import { describe, it } from 'vitest';
import {
  AC, SIZE, TIMEOUT, brief, drawing, imageModel, install, job, listedTools, message, modelPackage, never, none, openFixture, openWorld, pictureFor, statusOf, toolOf,
  type Fixture, type Installed, type World,
} from './helpers.ts';

const GOOD = 'brisk';
const STILL = 'still';
const SLEEPY = 'sleepy';
const TIMEOUT_S = 2;

interface Scene { failures: string[]; w?: World; good?: Installed; still?: Installed; sleepy?: Installed; fixtures: Record<string, Fixture>; lists: Record<string, string[]> }

let made: Promise<Scene> | undefined;
const scene = (): Promise<Scene> => (made ??= build());

async function build(): Promise<Scene> {
  const s: Scene = { failures: [], fixtures: {}, lists: {} };
  try { s.w = await openWorld(); } catch (e) { s.failures.push(message(e)); return s; }
  const w = s.w;
  const one = pictureFor('the one picture this model answers', 0, SIZE, SIZE);
  s.fixtures[GOOD] = await openFixture();
  s.fixtures[STILL] = await openFixture();
  s.fixtures[STILL].respond = () => ({ picture: one });
  s.fixtures[SLEEPY] = await openFixture();
  s.fixtures[SLEEPY].respond = () => ({ wait: never() });
  s.good = await install(w, modelPackage(w, 'test/images-brisk', [imageModel(GOOD, s.fixtures[GOOD].endpoint)]));
  s.still = await install(w, modelPackage(w, 'test/images-still', [imageModel(STILL, s.fixtures[STILL].endpoint)]));
  s.sleepy = await install(w, modelPackage(w, 'test/images-sleepy', [imageModel(SLEEPY, s.fixtures[SLEEPY].endpoint, { timeout: TIMEOUT_S })]));
  for (const kind of ['drawing', 'texture']) s.lists[kind] = await listedTools(w, kind);
  return s;
}

async function judgeRefused(s: Scene, name: string, refused: Installed | undefined, word: string): Promise<string[]> {
  if (!s.w) return s.failures;
  const out: string[] = [];
  if (!s.good?.open) out.push(`the qualification is no wall: test/images-brisk, whose model answers a distinct picture for each prompt in time, isn't installed and loaded: ${s.good?.reason}`);
  for (const kind of ['drawing', 'texture']) if (!s.lists[kind]!.includes(toolOf(GOOD))) out.push(`deep_job lists ${kind} without ${toolOf(GOOD)}: ${s.lists[kind]!.join(', ') || 'no tool'}`);
  if (!refused || refused.open) return [...out, `the model ${name} passed qualification and was installed and loaded`];
  if (!refused.reason.includes('images@1') || !refused.reason.includes(word)) out.push(`the refused install of ${name} doesn't name images@1 and the case ${word}: ${refused.reason.slice(0, 900)}`);
  for (const kind of ['drawing', 'texture']) if (s.lists[kind]!.includes(toolOf(name))) out.push(`deep_job lists ${toolOf(name)} for ${kind} after its install was refused`);
  const fixture = s.fixtures[name]!;
  const before = fixture.calls.length;
  const r = await job(s.w.mcp, drawing(name, `a quiet pond, asked of ${name} after its refusal`));
  if (statusOf(r) === 'done') out.push(`a drawing ran on ${name} after its install was refused: ${brief(r)}`);
  if (fixture.calls.length > before) out.push(`a drawing on ${name}, whose install was refused, reached its endpoint ${fixture.calls.length - before} times`);
  return out;
}

describe(`${AC[6]} a model that returns one fixed picture for every prompt, and one that times out, each fail qualification at install naming the case and never register`, () => {
  it(`${AC[6]} a model answering one fixed picture for every prompt fails qualification at install naming images@1 and fixed, is never listed, and no drawing runs on it`, async () => {
    const s = await scene();
    none(await judgeRefused(s, STILL, s.still, 'fixed'), 'the fixed-picture model');
  }, TIMEOUT);

  it(`${AC[6]} a model answering only after its ${TIMEOUT_S} s timeout fails qualification at install naming images@1 and timeout, is never listed, and no drawing runs on it`, async () => {
    const s = await scene();
    none(await judgeRefused(s, SLEEPY, s.sleepy, 'timeout'), 'the model that times out');
  }, TIMEOUT);
});

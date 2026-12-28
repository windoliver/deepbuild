import { describe, it } from 'vitest';
import {
  AC, TIMEOUT, allEvents, allowOption, answered, brief, drawing, eventsAfter, holdSecret, imageModel, install, job, lastPos, message, modelPackage, newKey, none,
  openFixture, openWorld, outputOf, promptOf, show, statusOf, type Ev, type World,
} from './helpers.ts';

const SERVED = 'kiln';
const HOSTED = 'gilt';
const USD = 0.04;
const HOUR_MS = 3_600_000;
const near = (a: unknown, b: number): boolean => typeof a === 'number' && Math.abs(a - b) < 1e-9;

async function judgeServed(): Promise<string[]> {
  const out: string[] = [];
  let w: World;
  try { w = await openWorld(); } catch (e) { return [message(e)]; }
  const fixture = await openFixture();
  const installed = await install(w, modelPackage(w, 'test/images-served', [imageModel(SERVED, fixture.endpoint)]));
  if (!installed.open) return [`test/images-served, registering ${SERVED} at ${fixture.endpoint}, isn't installed and loaded: ${installed.reason}`];
  const since = await lastPos(w.hub);
  const prompt = 'a potter at the wheel, served here';
  const r = await job(w.mcp, drawing(SERVED, prompt));
  if (statusOf(r) !== 'done') return [`the drawing on the served model ${SERVED} isn't done: ${brief(r)}`];
  const call = fixture.calls.find((c) => promptOf(c) === prompt && c.sent);
  if (!call) return [`the drawing on ${SERVED} is done but the fixture answered no call for its prompt`];
  const cost = (outputOf(r, 'frame.0')?.made_by?.cost ?? {}) as { [key: string]: unknown };
  if (!(typeof cost.gpu_hours === 'number' && cost.gpu_hours > 0) || cost.host !== 'local') out.push(`frame.0's made_by cost isn't {gpu_hours, host: "local"} for a served model: ${show(cost)}`);
  const events = await eventsAfter(w, since);
  const ended = events.filter((e) => e.kind === 'job.ended' && e.data.model === SERVED);
  const held = call.end - call.start;
  if (ended.length !== 1) out.push(`the record holds ${ended.length} job.ended naming the model ${SERVED} for the drawing's one call, not one: ${show(ended.map((e) => e.data))}`);
  else if (ended[0]!.data.state !== 'finished' || !(Number(ended[0]!.data.cost_gpu_hours) >= (held - 2) / HOUR_MS)) out.push(`the call's job.ended isn't finished with cost_gpu_hours at least the ${held} ms the model held it: ${show(ended[0]!.data)}`);
  const gpu = (e: Ev): boolean => e.data.resource?.kind === 'gpu' && e.data.resource?.host === 'local';
  const acquired = events.filter((e) => e.kind === 'lease.acquired' && gpu(e) && e.ts <= call.start);
  const keys = new Set(acquired.map((e) => String(e.data.resource.key)));
  const released = events.filter((e) => e.kind === 'lease.released' && gpu(e) && keys.has(String(e.data.resource.key)) && e.ts >= call.end);
  if (!acquired.length) out.push(`no lease.acquired of {host: "local", kind: "gpu"} came before the call reached the fixture: ${show(events.filter((e) => e.kind.startsWith('lease.')).map((e) => [e.kind, e.ts, e.data.resource]))}`);
  else if (!released.length) out.push(`the local GPU lease taken for the call wasn't released after it: ${show(events.filter((e) => e.kind.startsWith('lease.')).map((e) => [e.kind, e.ts, e.data.resource]))}`);
  return out;
}

async function judgeHosted(): Promise<string[]> {
  const out: string[] = [];
  let w: World;
  try { w = await openWorld({ tls: true }); } catch (e) { return [message(e)]; }
  const key = newKey();
  const fixture = await openFixture({ tls: w.tls!, key });
  holdSecret(w, 'test/images-hosted', 'hosted_images_key', key);
  const installed = await install(w, modelPackage(w, 'test/images-hosted', [imageModel(HOSTED, fixture.endpoint, { secret: 'hosted_images_key', usd: USD })]));
  if (!installed.open) return [`test/images-hosted, registering ${HOSTED} at ${fixture.endpoint} at $${USD} a picture, isn't installed and loaded: ${installed.reason}`];
  const prompt = 'a gilded frame around a small portrait';
  const args = drawing(HOSTED, prompt, 2);
  const from = fixture.calls.length;
  const held = await job(w.mcp, args);
  if (statusOf(held) !== 'held' || !/^ask:/.test(String(held.value.ask ?? ''))) out.push(`a paid drawing with no standing rule and no answered ask isn't held on an ask: ${brief(held)}`);
  if (fixture.calls.length > from) out.push(`a paid call reached the fixture before any rule or yes: ${fixture.calls.slice(from).map((c) => `${c.method} ${c.path}`).join(', ')}`);
  const ask = (await allEvents(w.hub)).find((e) => e.kind === 'ask.created' && `ask:${e.id}` === held.value.ask);
  if (!ask) return [...out, `the record holds no ask ${String(held.value.ask)}`];
  await answered(w.base, ask, allowOption(ask), AC[7]);
  const since = await lastPos(w.hub);
  const ran = await job(w.mcp, args);
  if (statusOf(ran) !== 'done') return [...out, `after your yes to ${String(held.value.ask)} the paid drawing isn't done: ${brief(ran)}`];
  for (const name of ['frame.0', 'frame.1']) {
    const cost = (outputOf(ran, name)?.made_by?.cost ?? {}) as { [key: string]: unknown };
    if (!near(cost.usd, 2 * USD)) out.push(`${name}'s made_by cost isn't {usd: ${2 * USD}}, $${USD} times its two pictures: ${show(cost)}`);
  }
  const ended = (await eventsAfter(w, since)).filter((e) => e.kind === 'job.ended' && e.data.model === HOSTED);
  if (ended.length !== 2 || !ended.every((e) => near(e.data.cost_usd, USD))) out.push(`the record doesn't hold one job.ended with cost_usd ${USD} for each of the two calls: ${show(ended.map((e) => e.data))}`);
  return out;
}

describe(`${AC[7]} a served model's job records GPU-hours under the host's lease, a hosted model's records USD, and a paid call with no standing rule or authority ask is refused before any network call`, () => {
  it(`${AC[7]} a drawing on a served model records GPU-hours under the local GPU lease, in its job.ended and its made_by`, async () => {
    none(await judgeServed(), 'the served model\'s cost');
  }, TIMEOUT);

  it(`${AC[7]} a paid drawing on a hosted model is held on an ask with no call made, and once allowed records USD per picture`, async () => {
    none(await judgeHosted(), 'the hosted model\'s cost');
  }, TIMEOUT);
});

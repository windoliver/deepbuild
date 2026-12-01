import { describe, expect, it } from 'vitest';
import {
  App, answersOf, appBinary, askAt, confirmFile, inconclusive, MIN, realWorld, settled, t26, useCleanup, type Real, type Spec,
} from '../1462/helpers.ts';
import {
  clickAt, fmt, holds, optionPoint, partsOutside, placeWindow, pointOn, readCard, shrinkAndClick, sized,
  type Box, type CardReading,
} from './card-window.ts';

useCleanup();

const AC = '#1843.3a7ab2f8';
const ARMED_AT = { width: 960, height: 640 } as const;
const RESIZED_TO = { width: 700, height: 400 } as const;
const ARM_AFTER_MS = 500;

const storeAsk: Spec['ask'] = {
  kind: 'choice',
  question: 'Which store keeps the cart between visits?',
  options: [
    { id: 'sqlite', label: 'A SQLite file', decision: 'none' },
    { id: 'files', label: 'Plain JSON files', decision: 'none' },
    { id: 'memory', label: 'Memory only', decision: 'none' },
  ],
  recommended: 'sqlite',
  default: 'sqlite',
};

interface Timed { ms: number; reading: CardReading }

const answerOf = (handle: string) => (e: t26.Ev): boolean => e.kind === 'ask.answered' && e.subject === handle;
const said = (e: t26.Ev | undefined): string => JSON.stringify(e ? { answer: e.data?.answer, via: e.data?.via, ts: e.ts } : null);
const tail = (app: App): string => JSON.stringify(app.stderr().slice(-300));
const describeReading = (r: CardReading | null): string =>
  r ? `the card reads ${JSON.stringify(r.value)} at ${fmt(r.card)} in the window ${fmt(r.window)}, its options ${r.options.map((o) => `${o.id} ${fmt(o.frame)}`).join(', ')}` : 'the window shows no question-card';

async function armedWhollyInside(app: App, ms: number): Promise<{ reading: CardReading | null; ok: boolean }> {
  let reading: CardReading | null = null;
  const left = await settled(async () => {
    reading = await readCard(app.pid);
    return reading && reading.value === 'armed' && !partsOutside(reading).length ? [] : ['not armed wholly inside'];
  }, ms);
  return { reading, ok: !left.length };
}

async function readingsFor(app: App, ms: number, from: number): Promise<Timed[]> {
  const out: Timed[] = [];
  for (const end = Date.now() + ms; Date.now() < end;) { // deadline: watches the card for a fixed span after the resize, each probe call its own step
    const reading = await readCard(app.pid);
    if (reading) out.push({ ms: Date.now() - from, reading });
  }
  return out;
}

async function resizeProblems(real: Real, app: App): Promise<string[]> {
  const { hub } = real.world;
  const ask = real.asks[0]!;
  const page = askAt(ask.handle);
  if ((await settled(async () => ((await app.address()) === page ? [] : ['elsewhere']), 20_000)).length) {
    return [`the window opened on ${JSON.stringify(await app.address())}, not ${page}, the one open ask's page with its card`];
  }
  const start = [...(await app.windows())].sort((a, b) => b.frame[2]! * b.frame[3]! - a.frame[2]! * a.frame[3]!)[0]?.frame ?? inconclusive(`deep-app shows no window: ${tail(app)}`);
  const armedFrame: Box = [start[0]!, start[1]!, ARMED_AT.width, ARMED_AT.height];
  const placed = await placeWindow(app.pid, armedFrame);
  if (!sized(placed, ARMED_AT.width, ARMED_AT.height)) inconclusive(`the real window couldn't be set to ${ARMED_AT.width}×${ARMED_AT.height}: it reads ${fmt(placed)}`);

  const armed = await armedWhollyInside(app, 15_000);
  if (!armed.ok) return [`in the ${ARMED_AT.width}×${ARMED_AT.height} window the card never read armed wholly inside it in 15 s: ${describeReading(armed.reading)}`];
  const before = armed.reading!;
  if (!before.active) inconclusive('the app wasn\'t the active app once its card armed, so a click on it would bring the window forward first, another trigger');
  const shrunk: Box = [placed[0], placed[1], RESIZED_TO.width, RESIZED_TO.height];
  const target = optionPoint(before, shrunk) ?? inconclusive(`no option of the armed card lies inside where the ${RESIZED_TO.width}×${RESIZED_TO.height} window will be, ${fmt(shrunk)}: ${describeReading(before)}`);

  const shot = await shrinkAndClick(app.pid, RESIZED_TO.width, RESIZED_TO.height, target.point);
  const from = Date.now();
  if (!sized(shot.frame, RESIZED_TO.width, RESIZED_TO.height)) inconclusive(`the window didn't take the resize to ${RESIZED_TO.width}×${RESIZED_TO.height}: it reads ${fmt(shot.frame)}`);
  if (!shot.active) inconclusive('the app wasn\'t the active app when the click landed, so the click also brought the window forward');
  const after = await readingsFor(app, 2_500, from);
  if (!after.length) return [`resize: after the window was resized to ${RESIZED_TO.width}×${RESIZED_TO.height} it showed no question-card: ${tail(app)}`];
  const outsideAfter = after.filter((t) => partsOutside(t.reading).length);
  const hitOption = after[0]!.reading.options.find((o) => o.id === target.id);
  const problems: string[] = [];

  const first = await t26.eventMatching(hub, answerOf(ask.handle), 4_000);
  if (first) {
    if (shot.down_after_ms >= ARM_AFTER_MS - 50 && !outsideAfter.length) {
      inconclusive(`the click came ${Math.round(shot.down_after_ms)} ms after the resize began, past the interval, on a card wholly inside the ${RESIZED_TO.width}×${RESIZED_TO.height} window, and answered ${said(first)}; this machine was too slow to click inside the interval`);
    }
    return [`resize: a click on ${target.id} at [${target.point.map(Math.round).join(', ')}], ${Math.round(shot.down_after_ms)} ms after the window began its resize from ${ARMED_AT.width}×${ARMED_AT.height} to ${RESIZED_TO.width}×${RESIZED_TO.height}, answered ${ask.handle}: ${said(first)}; ${outsideAfter.length ? `then ${partsOutside(outsideAfter[0]!.reading).join(', ')} lay outside the window ${fmt(outsideAfter[0]!.reading.window)}` : 'the card had to return to presented and restart its interval'}`];
  }
  if (!hitOption || !holds(hitOption.frame, target.point)) {
    inconclusive(`the click at [${target.point.map(Math.round).join(', ')}] after the resize didn't land on ${target.id}, which reads ${hitOption ? fmt(hitOption.frame) : 'gone'}, so its answering nothing proves nothing`);
  }
  if (shot.down_after_ms >= ARM_AFTER_MS - 50 && !outsideAfter.length) {
    inconclusive(`the click came ${Math.round(shot.down_after_ms)} ms after the resize began, past the interval, on a card wholly inside the window, so its answering nothing proves nothing`);
  }

  for (const t of outsideAfter.filter((t) => t.reading.value === 'armed')) {
    problems.push(`resize: ${t.ms} ms after the resize to ${RESIZED_TO.width}×${RESIZED_TO.height} the card read armed while ${partsOutside(t.reading).join(', ')} lay outside the window ${fmt(t.reading.window)}`);
  }

  const latest = after[after.length - 1]!.reading;
  if (partsOutside(latest).length) {
    const inside = optionPoint(latest, latest.window);
    const point = inside?.point ?? pointOn(latest.card, latest.window);
    if (point) {
      const late = await clickAt(app.pid, point);
      if (!late.active) inconclusive('the app wasn\'t the active app for the click on the card left partly outside');
      const second = await t26.eventMatching(hub, answerOf(ask.handle), 4_000);
      if (second) {
        problems.push(`resize: with ${partsOutside(latest).join(', ')} outside the ${RESIZED_TO.width}×${RESIZED_TO.height} window ${fmt(latest.window)}, a click on ${inside?.id ?? 'the card'} ${Date.now() - from} ms after the resize answered ${ask.handle}: ${said(second)}`);
        return problems;
      }
    }
  }
  if (problems.length) return problems;

  const back = await placeWindow(app.pid, armedFrame);
  if (!sized(back, ARMED_AT.width, ARMED_AT.height)) inconclusive(`the window couldn't be set back to ${ARMED_AT.width}×${ARMED_AT.height}: it reads ${fmt(back)}`);
  const rearmed = await armedWhollyInside(app, 15_000);
  if (!rearmed.ok) return [`resize: back in the ${ARMED_AT.width}×${ARMED_AT.height} window, wholly inside it, the card never armed again in 15 s: ${describeReading(rearmed.reading)}`];
  const again = optionPoint(rearmed.reading!, rearmed.reading!.window) ?? inconclusive(`no option of the re-armed card lies inside the window: ${describeReading(rearmed.reading)}`);
  const last = await clickAt(app.pid, again.point);
  if (!last.active) inconclusive('the app wasn\'t the active app for the click on the re-armed card');
  const answered = await t26.eventMatching(hub, answerOf(ask.handle), 20_000);
  if (!answered) return [`resize: back wholly inside the ${ARMED_AT.width}×${ARMED_AT.height} window and armed again, a click on ${again.id} recorded no ask.answered for ${ask.handle} in 20 s: ${tail(app)}`];
  const id = again.id.slice('card-option:'.length);
  if (answered.data?.via !== 'card') problems.push(`the re-armed card's answer came via ${JSON.stringify(answered.data?.via)}, not the card: ${said(answered)}`);
  if (answered.data?.answer !== id && answered.data?.option !== id) problems.push(`a click on ${again.id} recorded the answer ${said(answered)}, not ${id}`);
  const all = answersOf(await t26.events(hub), ask.handle);
  if (all.length !== 1) problems.push(`${ask.handle} holds ${all.length} answers, not one: ${all.map(said).join(', ')}`);
  return problems;
}

describe(`${AC} a card armed in a 960×640 window and resized to 700×400 answers nothing while any of it lies outside`, () => {
  it(`${AC} resize: in the real app, a click on an armed card's option as its window shrinks from 960×640 to 700×400, and while any of the card lies outside, answers nothing; wholly back inside and re-armed, a click answers once`, async () => {
    const real = await realWorld([{ title: 'Cart storage', ask: storeAsk }]);
    const app = await App.launch(real.world.home, await appBinary('test-confirm'), { DEEP_APP_TEST_CONFIRM: confirmFile('confirmed') });
    try {
      expect(await resizeProblems(real, app)).toEqual([]);
    } finally {
      await app.stop();
    }
  }, 30 * MIN);
});

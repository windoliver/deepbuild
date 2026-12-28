import { afterAll, describe, expect, it } from 'vitest';
import { askAt, cardOf, cleanup, copyRecord, DAY, finishWorld, HOUR, ID, MINUTE, NOW, PLANT, Replica, replicaWorld, snapTexts, TASTE, type Ask, type World } from './helpers.ts';

const TZ = 'Etc/GMT-14';
const OFFSET = 14 * HOUR;
const DEFAULT_LABEL = 'Blue header';
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const TIMED = /\b\d{1,2}:\d{2}\b|\b\d+\s*h\b|\b\d+\s*min\b/;
const worlds: World[] = [];
afterAll(async () => {
  for (const w of worlds.splice(0)) await finishWorld(w);
  await cleanup();
}, 5 * MINUTE);

function meant(line: string, now: number): { at: number; slack: number } | null {
  const clock = /\b(\d{1,2}):(\d{2})\b/.exec(line);
  if (clock) {
    const local = now + OFFSET;
    let at = Math.floor(local / DAY) * DAY + Number(clock[1]) * HOUR + Number(clock[2]) * MINUTE;
    const day = WEEKDAYS.findIndex((d) => new RegExp(`\\b${d}\\b`).test(line));
    if (/\btomorrow\b/i.test(line)) at += DAY;
    else if (day >= 0) at += ((day - new Date(local).getUTCDay() + 7) % 7) * DAY;
    return { at: at - OFFSET, slack: MINUTE };
  }
  const hours = /\b(\d+)\s*h\b/.exec(line);
  const minutes = /\b(\d+)\s*min\b/.exec(line);
  if (!hours && !minutes) return null;
  return { at: now + Number(hours?.[1] ?? 0) * HOUR + Number(minutes?.[1] ?? 0) * MINUTE, slack: minutes ? MINUTE : HOUR };
}

async function presentedFor(plant?: string): Promise<{ ask: Ask; failures: string[] }> {
  const w = await replicaWorld([{ key: 'look', title: 'Cart header', question: 'Which header colour for the cart page?', ...TASTE, due: 6 * HOUR + 20 * MINUTE }]);
  worlds.push(w);
  const ask = w.asks.look!;
  const copy = await copyRecord(w);
  const r = await Replica.on(copy.file, { tz: TZ, ...(plant ? { plant } : {}) });
  const failures: string[] = [];
  try {
    await r.at(NOW + MINUTE, 1000);
    await r.open(askAt(ask));
    await r.armedOn(askAt(ask));
    const shown = r.now;
    for (const after of [0, 2 * HOUR, 4 * HOUR]) {
      await r.at(shown + after, after ? MINUTE : 100);
      const seen = await r.see();
      const texts = snapTexts(cardOf(seen));
      const when = `${after / HOUR} h after ${ask.handle}'s card was presented (deadline ${new Date(ask.deadline + OFFSET).toISOString().slice(0, 16)} at UTC+14, now ${new Date(r.now + OFFSET).toISOString().slice(0, 16)})`;
      if (seen.address !== askAt(ask)) { failures.push(`${when}: the window left the card's page for ${String(seen.address)}`); continue; }
      const line = texts.find((t) => t.includes(DEFAULT_LABEL) && TIMED.test(t));
      if (!line) { failures.push(`${when}: the card has no line giving ${DEFAULT_LABEL}'s time as the default; it reads ${texts.map((t) => `"${t}"`).join(', ')}`); continue; }
      const read = meant(line, r.now);
      if (!read) failures.push(`${when}: the line "${line}" gives no time this test can read`);
      else if (Math.abs(read.at - ask.deadline) > read.slack) failures.push(`${when}: the line "${line}" says the default applies at ${new Date(read.at + OFFSET).toISOString().slice(0, 16)}, which isn't true: it applies at ${new Date(ask.deadline + OFFSET).toISOString().slice(0, 16)}`);
    }
  } finally {
    await r.stop();
  }
  return { ask, failures };
}

let clean: Promise<{ ask: Ask; failures: string[] }> | undefined;
const cleanRun = (): Promise<{ ask: Ask; failures: string[] }> => (clean ??= presentedFor());

describe(`#1806 AC4 ${ID.default}`, () => {
  it(`${ID.default} a card left presented for two and four hours on the virtual clock, across midnight, shows a default time that's still true`, async () => {
    const { failures } = await cleanRun();
    expect(failures, failures.join('\n')).toEqual([]);
  }, 300 * MINUTE);

  it(`${ID.default} a planted card that says "in 6 h" hours later (${PLANT.defaultInHours}) fails, naming the line`, async () => {
    const before = (await cleanRun()).failures;
    expect(before, `the clean run already fails, so the plant can't be told from it: ${before.join('\n')}`).toEqual([]);
    const planted = await presentedFor(PLANT.defaultInHours);
    const caught = planted.failures.filter((f) => /the line ".+" says the default applies/.test(f));
    expect(caught, 'the card whose default time is fixed when it opens wasn\'t caught, naming the line').not.toEqual([]);
  }, 300 * MINUTE);
});

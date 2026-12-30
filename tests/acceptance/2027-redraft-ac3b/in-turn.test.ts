import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  actionNamed, askAt, blocked, byId, CARD, confirmFile, Drive, driveBinary, FLICKS, readTable, REPO, requireMacos, shownCalls, useCleanup, words, writes,
  type HubCall, type SNode, type Snapshot,
} from '../1462/helpers.ts';

const CRITERION = '#2027.1b44116e';
const MINUTE = 60_000;
const REFERENCE = [1512, 982];
const FIXTURE = fileURLToPath(new URL('./fixtures/ten-asks.events.jsonl', import.meta.url));
const HOLD_STILL = (JSON.parse(readFileSync(join(REPO, 'crates/deep-app/copy/en.json'), 'utf8')) as Record<string, string>)['arming.hold_still'] ?? blocked('copy/en.json has no arming.hold_still');

interface FixtureAsk { handle: string; options: string[] }
const ASKS: FixtureAsk[] = readFileSync(FIXTURE, 'utf8').trim().split('\n')
  .map((line) => (JSON.parse(line) as { event: { id: string; kind: string; data: { options?: { id: string }[] } } }).event)
  .filter((e) => e.kind === 'ask.created')
  .map((e) => ({ handle: `ask:${e.id}`, options: (e.data.options ?? []).map((o) => o.id) }));

interface Seen { snapshot: Snapshot; hub: HubCall[]; address: string | null; t: number }

class Window {
  private constructor(private readonly drive: Drive) {}
  static async atReference(): Promise<Window> {
    requireMacos();
    const drive = await Drive.start(await driveBinary('test-confirm'), { DEEP_APP_TEST_CONFIRM: confirmFile('confirmed') });
    const launched = await drive.call({ call: 'launch', launch: { from: 'fixture', fixture: FIXTURE, center: 'deepbuild/needs-you', size: REFERENCE } });
    if (launched.ok !== true) { await drive.stop(); blocked(`the replica didn't launch on the ten asks at ${REFERENCE.join(' × ')}: ${JSON.stringify(launched).slice(0, 400)}`); }
    return new Window(drive);
  }
  private async must(what: string, call: Record<string, unknown>): Promise<Record<string, any>> {
    const reply = await this.drive.call(call);
    if (reply.ok !== true) throw Error(`${what}: ${JSON.stringify(reply.error ?? reply).slice(0, 400)}`);
    return reply;
  }
  async see(): Promise<Seen> {
    const r = await this.must('see', { call: 'see' });
    if (!Array.isArray(r.hub)) blocked('deep_drive\'s see gives no hub list of what the app sent its hub');
    return { snapshot: r.snapshot as Snapshot, hub: r.hub as HubCall[], address: (r.address as string | null) ?? null, t: Number(r.t ?? 0) };
  }
  async pass(ms: number): Promise<void> {
    const { t } = await this.see();
    await this.must(`waiting ${ms} ms of the replica's clock`, { call: 'wait_for', wait_for: { t: Math.round(t + (ms * FLICKS) / 1000) }, timeout: ms + 5000 });
  }
  click(id: string): Promise<Record<string, any>> { return this.must(`a click on ${id}`, { call: 'act', locator: { id }, act: { kind: 'click', source: 'hid' } }); }
  drag(from: number[], to: number[]): Promise<Record<string, any>> { return this.must(`a drag from ${JSON.stringify(from)} to ${JSON.stringify(to)}`, { call: 'act', act: { kind: 'drag', point: from, to_point: to, source: 'hid' } }); }
  press(keys: string): Promise<Record<string, any>> { return this.must(`pressing ${keys}`, { call: 'act', act: { kind: 'press', keys, source: 'hid' } }); }
  stop(): Promise<void> { return this.drive.stop(); }
}

const centre = (b: number[]): number[] => [Math.round(b[0]! + b[2]! / 2), Math.round(b[1]! + b[3]! / 2)];
const cardOf = (s: Snapshot): SNode | undefined => byId(s, CARD);
const sentSince = (s: Seen, before: number): HubCall[] => writes(s.hub).slice(before);

async function armedWhileStill(w: Window, still: (s: Snapshot, when: string) => void): Promise<Seen | undefined> {
  for (let i = 0; i < 30; i++) {
    const s = await w.see();
    still(s.snapshot, `while it armed (${i * 100} ms on)`);
    if (cardOf(s.snapshot)?.value === 'armed') return s;
    await w.pass(100);
  }
  return undefined;
}

useCleanup();
beforeAll(async () => { requireMacos(); await driveBinary('test-confirm'); }, 60 * MINUTE);

describe('Needs you answers ten asks in turn on a card that holds still', () => {
  it(`${CRITERION} ten fixture asks at 1512 × 982 are answered in turn by a click and the Next ask key; a click before arming writes nothing and says hold still, a presented card never moves, and a press begun off the card answers nothing`, async () => {
    expect(ASKS.length).toBe(10);
    const nextAsk = actionNamed(readTable(), 'Next ask')?.key ?? blocked('the action table has no key for Next ask');
    const w = await Window.atReference();
    const failures: string[] = [];
    try {
      for (const [k, ask] of ASKS.entries()) {
        const turn = `turn ${k + 1} (${ask.handle})`;
        if (k > 0) await w.press(nextAsk);
        const shown = await w.see();
        if (shown.address !== askAt(ask.handle)) {
          failures.push(`${turn}: ${k ? `${nextAsk} walked to` : 'the window opened on'} ${shown.address ?? 'no page'}, not ${askAt(ask.handle)}, the oldest ask still open`);
          break;
        }
        const first = cardOf(shown.snapshot);
        if (!first) { failures.push(`${turn}: the ask's page shows no ${CARD}`); break; }
        const place = JSON.stringify(first.bounds);
        const still = (s: Snapshot, when: string): void => {
          const now = JSON.stringify(cardOf(s)?.bounds ?? null);
          if (now !== place) failures.push(`${turn}: the presented card moved ${when}, from ${place} to ${now}`);
        };
        const option = `card-option:${ask.options[1]}`;

        if (k > 0 || first.value !== 'armed') {
          if (first.value === 'armed') failures.push(`${turn}: the card was armed as soon as ${nextAsk} presented it`);
          const before = writes(shown.hub).length;
          await w.click(option);
          const early = await w.see();
          still(early.snapshot, 'after a click before it armed');
          const sent = sentSince(early, before);
          if (sent.length) failures.push(`${turn}: a click on ${option} before the card armed wrote ${shownCalls(sent)}`);
          const said = words(cardOf(early.snapshot) ?? early.snapshot.tree);
          if (!said.some((text) => text.includes(HOLD_STILL))) failures.push(`${turn}: a click before the card armed shows no "${HOLD_STILL}" note; the card reads ${JSON.stringify(said).slice(0, 300)}`);
        }

        const ready = await armedWhileStill(w, still);
        if (!ready) { failures.push(`${turn}: the card never armed in 3 s; it reads ${String(cardOf((await w.see()).snapshot)?.value)}`); break; }
        const page = byId(ready.snapshot, askAt(ask.handle));
        const box = cardOf(ready.snapshot)!.bounds;
        const target = byId(ready.snapshot, option);
        if (!page || !target) { failures.push(`${turn}: the armed page shows ${page ? '' : `no node ${askAt(ask.handle)} `}${target ? '' : `no ${option}`}`); break; }
        if (box[0]! - page.bounds[0]! < 8) { failures.push(`${turn}: the card fills its page to the left edge, so no press can begin on the page off the card`); break; }
        const offCard = [Math.round((page.bounds[0]! + box[0]!) / 2), centre(box)[1]!];
        const beforeDrag = writes(ready.hub).length;
        await w.drag(offCard, centre(target.bounds));
        await w.pass(1000);
        const dragged = await w.see();
        still(dragged.snapshot, 'after a press begun off it and released on an option');
        const landed = sentSince(dragged, beforeDrag);
        if (landed.length) failures.push(`${turn}: a press down at ${JSON.stringify(offCard)}, off the card, released on ${option}, wrote ${shownCalls(landed)}`);
        if (cardOf(dragged.snapshot)?.value === 'answered') failures.push(`${turn}: a press begun off the card answered it`);

        const again = await armedWhileStill(w, still);
        if (!again) { failures.push(`${turn}: the card didn't stay armed after a press begun off it`); break; }
        const beforeAnswer = writes(again.hub).length;
        await w.click(option);
        await w.pass(1000);
        const answered = await w.see();
        const answers = sentSince(answered, beforeAnswer).filter((c) => c.method === 'ask.answer');
        const ours = answers.filter((c) => c.params?.ask === ask.handle && c.params?.option === ask.options[1]);
        if (ours.length !== 1 || answers.length !== 1) failures.push(`${turn}: a click on the armed ${option} sent ${shownCalls(answers)}, not one ask.answer of ${ask.handle} with option ${ask.options[1]}`);
      }
    } finally {
      await w.stop();
    }
    expect(failures).toEqual([]);
  }, 20 * MINUTE);
});

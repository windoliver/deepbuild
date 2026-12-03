import { afterEach, expect, test } from 'vitest';
import { AC2, UNANSWERABLE, UNANSWERABLE_EVENT, WITHIN, allEvents, cleanup, closingsOf, deep, killAndWatch, machine, ofKind, permissionWorld, rowOf, shown, sleep } from './helpers.ts';

afterEach(cleanup, 60_000);

test(`${AC2}: a signed answer to the permission ask whose asker was killed is refused, naming the ended session, and the ask ends as unanswerable`, async () => {
  const w = await permissionWorld();
  const c = await killAndWatch(w);
  while (Date.now() - c.killedAt < WITHIN) await sleep(100);
  const r = await deep(w.h, ['inbox', 'answer', w.ask, 'approve']);
  const all = await allEvents(w.hub);
  const said = (what: string) => `${AC2}: ask ${w.ask} of session ${w.session}, its asker's process killed ${r.t0 - c.killedAt} ms before, answered approve with the OS confirming you: ${what}; deep inbox answer ${shown(r)}`;
  expect(r.code, said('the answer must be refused')).not.toBe(0);
  expect(ofKind(all, 'ask.answered', w.ask).map((e) => e.data), said('the record may hold no answer to it')).toEqual([]);
  const words = `${r.stdout}${r.stderr}`;
  expect(words, said(`the refusal must name the ended session ${w.session}`)).toContain(w.session.slice(0, 8));
  expect(words, said('the refusal must say the session ended')).toMatch(/\bended\b/i);
  expect(ofKind(all, 'answer.refused', w.ask).length, said('the refused answer must be recorded as answer.refused')).toBeGreaterThan(0);
  expect(closingsOf(all, w.ask).map((e) => e.kind), said(`the ask must close once, as ${UNANSWERABLE}`)).toEqual([UNANSWERABLE_EVENT]);
  const row = await rowOf(w.hub, w.ask);
  expect(row?.outcome, said(`inbox.read must hold its outcome ${UNANSWERABLE}: ${JSON.stringify(row)}`)).toBe(UNANSWERABLE);
  const m = machine();
  expect(m.states, said(`ask.machine@1 must hold the state ${UNANSWERABLE}`)).toContain(UNANSWERABLE);
  expect(m.final, said(`ask.machine@1 must hold ${UNANSWERABLE} as final`)).toContain(UNANSWERABLE);
  const into = m.moves.filter((move) => move.to === UNANSWERABLE).map((move) => `${move.from} ${move.event}`).sort();
  expect(into, said(`ask.machine@1 must reach ${UNANSWERABLE} by ${UNANSWERABLE_EVENT} from open and later only`)).toEqual([`later ${UNANSWERABLE_EVENT}`, `open ${UNANSWERABLE_EVENT}`]);
}, 900_000);

import { describe, expect, it } from 'vitest';
import {
  CARD_ASK, CLIP, DOC, P1, P2, Script, TIMEOUT, arr, atSeconds, cameraOf, clipCamera, criterion, handOf, isObject, lost, named, none, num, obj, on, prebuild, presented, putEvidence, runShow,
  scenario, show, trackOf, useTemp, type Entry, type JsonObject, type JsonValue,
} from '../1186/helpers.ts';
import { CONTROL, handsPiece, toneWav } from '../1186/fixtures.ts';

const CRITERION = "A pinch on the clip made while an ask's card is up answers nothing, a sound strip waiting on its first gesture stays silent until the press, and no hands@1 entry carries a gesture serial; a planted router that gives camera entries a serial answers the card and fails, naming the entry";
const AC = criterion(4, CRITERION);

prebuild('clip');
const temp = useTemp();

const D = DOC(4);
const PLANTED = 'router_gives_camera_serial';
const OPTION = 'yes';
const CARD_AT = atSeconds(0.4);
const PRESS_AT = atSeconds(1);
const PINCH = [atSeconds(15.2), atSeconds(17)] as const;
const STRIP = [atSeconds(17.5), atSeconds(19.5)] as const;
const secondsOf = (t: number): string => (t / atSeconds(1)).toFixed(1);

interface CardState { state: string; at: number }
interface Judged { failures: string[]; answered: boolean }

function judge(planted?: string): Judged {
  const evidence = temp();
  const tone = putEvidence(evidence, toneWav(2));
  const s = new Script();
  const shown = s.present(D, handsPiece(evidence));
  const strip = s.call({ call: 'open', panel: 'p2', doc: 'strip', strips: [{ track: 0, src: { asset: tone }, start: 0, in: 0, out: atSeconds(2) }] }, atSeconds(0.1));
  const waiting = s.call({ call: 'gate', panel: 'p2' }, atSeconds(0.3));
  s.press(CONTROL, PRESS_AT);
  s.call({ call: 'aim', panel: 'p1', control: CONTROL, aim: { answer: OPTION } }, PINCH[0]);
  const live = s.camera(atSeconds(16));
  s.call({ call: 'aim', panel: 'p1', control: CONTROL, aim: null }, PINCH[1]);
  s.call({ call: 'aim', panel: 'p1', control: CONTROL, aim: { play: 'p2' } }, STRIP[0]);
  s.call({ call: 'aim', panel: 'p1', control: CONTROL, aim: null }, STRIP[1]);
  const gate = s.call({ call: 'gate', panel: 'p2' }, atSeconds(20));
  const card = s.call({ call: 'card' }, atSeconds(20.1));
  const aimed = s.call({ call: 'aimed', panel: 'p1', control: CONTROL }, atSeconds(20.2));
  const track = s.track(D, atSeconds(20.3));
  const r = runShow(
    scenario(evidence, { [D]: 'p1' }, s.calls, { camera: clipCamera(CLIP), panels: { p1: P1, p2: P2 }, cardAt: CARD_AT }),
    `the fixture pressed while an ask's card is up, with a strip waiting in p2${planted ? ` on the planted ${planted}` : ''}`,
    { planted },
  );
  presented(r[shown]!, 'the fixture piece');
  expect(r[strip]!['code'], `the strip opens in p2: ${show(r[strip])}`).toBeUndefined();
  const failures: string[] = [];

  for (const [reply, when] of [[r[waiting]!, 'before the press'], [r[gate]!, 'after the camera\'s entries were aimed at it']] as const) {
    const g = obj(reply['gate'], `the gate of p2 (${show(reply, 300)})`);
    if (g['state'] !== 'suspended' || g['granted_by'] !== null) failures.push(`the strip in p2, waiting on its first gesture, is ${String(g['state'])} granted by ${show(g['granted_by'])} ${when}, want suspended and granted by nothing`);
  }

  const c = obj(r[card]!['card'], `the question card (${show(r[card], 400)})`);
  const states: CardState[] = arr(c['states'], 'card.states').filter(isObject).map((x) => ({ state: String(x['state']), at: num(x['at'], 'a card state\'s at') }));
  const up = states.filter((x) => x.at <= PINCH[0]).pop();
  if (c['ask'] !== CARD_ASK || up?.state !== 'armed') failures.push(`the card of ${CARD_ASK} is not up and armed when the pinch starts at ${secondsOf(PINCH[0])} s: ${show(c, 600)}`);

  const camera = cameraOf(r[live]!, 'the camera session during the pinch');
  if (camera.state !== 'running' || camera.piece !== D) failures.push(`during the pinch, with the card up, the camera session is ${camera.state} for ${show(camera.piece)} (transcript ${show(camera.transcript, 600)}), want running for ${D}: the press in the piece's view while the card is up starts it, as criterion 3's second press does`);

  const held = on(trackOf(r[track]!, 'the track'), CONTROL);
  if (held.length === 0) failures.push('the track holds no hands@1 entry');
  for (const e of held.filter((x) => x.serial !== null)) failures.push(`${named(e)} carries the gesture serial ${e.serial}`);

  const list = arr(r[aimed]!['aimed'], `the aimed entries (${show(r[aimed], 400)})`).filter(isObject);
  const entryOf = (a: JsonObject): Entry | undefined => held.find((x) => x.seq === obj(a['entry'], `an aimed entry (${show(a, 300)})`)['seq']);
  const nameOf = (a: JsonObject): string => { const e = entryOf(a); return e ? named(e) : `the hands@1 entry seq ${String((a['entry'] as JsonObject)['seq'])}`; };
  const refused = (a: JsonObject): boolean => a['reached'] !== true && a['code'] === 'no_serial';
  const toward = (key: string, value: string): JsonObject[] => list.filter((a) => isObject(a['target'] ?? null) && (a['target'] as JsonObject)[key] === value);

  const toStrip = toward('play', 'p2');
  if (toStrip.length === 0) failures.push(`no hands@1 entry was aimed at the strip's first gesture in p2 between ${secondsOf(STRIP[0])} s and ${secondsOf(STRIP[1])} s`);
  for (const a of toStrip.filter((x) => !refused(x))) failures.push(`${nameOf(a)}, aimed at the strip's first gesture in p2, was not refused for want of a serial: ${show(a, 300)}`);

  const toCard = toward('answer', OPTION);
  const seen = toCard.map(entryOf).filter((e): e is Entry => { const h = e ? handOf(e) : null; return h !== null && !lost(h); });
  if (seen.length === 0) failures.push(`no hands@1 entry of a seen hand was aimed at the card's option ${OPTION} between ${secondsOf(PINCH[0])} s and ${secondsOf(PINCH[1])} s, while the clip pinches`);
  for (const a of toCard.filter((x) => !refused(x))) failures.push(`${nameOf(a)}, aimed at the card's option ${OPTION}, was not refused for want of a serial: ${show(a, 300)}`);

  const answer: JsonValue = c['answer'] ?? null;
  const answered = answer !== null || states.some((x) => x.state === 'answered');
  if (answered) {
    const by = toCard.find((x) => !refused(x)) ?? toCard[0];
    failures.push(`${by ? nameOf(by) : 'a hands@1 entry the router never listed'} answered the card: the card of ${CARD_ASK} took the answer ${show(answer)} (states ${show(states)})`);
  }
  return { failures, answered };
}

describe(`${AC} hand entries carry no gesture serial while an ask's card is up`, () => {
  it(`${AC} a pinch on the clip made while an ask's card is up answers nothing, a sound strip waiting on its first gesture stays silent until the press, and no hands@1 entry carries a gesture serial`, () => {
    none(judge().failures, 'the camera\'s entries, the ask\'s card and the waiting strip');
  }, TIMEOUT);

  it(`${AC} a planted router that gives camera entries a serial answers the card and fails, naming the entry`, () => {
    const { failures, answered } = judge(PLANTED);
    expect(answered, `the planted ${PLANTED}'s pinch answers the ask's card: ${show(failures, 2000)}`).toBe(true);
    expect(failures.some((f) => /^the hands@1 entry seq \d+ .*answered the card/.test(f)), `the planted ${PLANTED} fails, naming by its seq the entry that answered the card: ${show(failures, 2000)}`).toBe(true);
  }, TIMEOUT);
});

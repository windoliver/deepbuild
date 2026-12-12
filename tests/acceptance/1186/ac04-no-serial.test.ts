import { describe, expect, it } from 'vitest';
import {
  CLIP, DOC, P1, P2, P3, SESSION, Script, TIMEOUT, arr, atSeconds, clipCamera, criterion, isObject, named, none, obj, on, prebuild, presented, putEvidence, runShow, scenario, show,
  trackOf, useTemp, type JsonObject,
} from './helpers.ts';
import { CONTROL, handsPiece, toneWav } from './fixtures.ts';

const CRITERION = "A pinch on the clip made while an ask's card is up answers nothing, a sound strip waiting on its first gesture stays silent until the press, and no hands@1 entry carries a gesture serial; a planted router that gives camera entries a serial answers the card and fails, naming the entry";
const AC = criterion(4, CRITERION);

prebuild('clip');
const temp = useTemp();

const D = DOC(4);
const PLANTED = 'router_gives_camera_serial';
const ASK_AT = atSeconds(14.5);
const PINCH = [atSeconds(15.2), atSeconds(17)] as const;
const OPEN = [atSeconds(2), atSeconds(4)] as const;

function judge(planted?: string): string[] {
  const evidence = temp();
  const tone = putEvidence(evidence, toneWav(2));
  const s = new Script();
  const shown = s.present(D, handsPiece(evidence));
  const strip = s.call({ call: 'open', panel: 'p2', doc: 'strip', strips: [{ track: 0, src: { asset: tone }, start: 0, in: 0, out: atSeconds(2) }] }, atSeconds(0.1));
  const waiting = s.call({ call: 'gate', panel: 'p2' }, atSeconds(0.5));
  s.press(CONTROL, atSeconds(1));
  s.call({ call: 'aim', panel: 'p1', control: CONTROL, aim: { play: 'p2' } }, OPEN[0]);
  s.call({ call: 'aim', panel: 'p1', control: CONTROL, aim: null }, OPEN[1]);
  const ask = s.call({ call: 'ask', panel: 'p3', session: SESSION, words: 'Which wall should the door go on?', pointer: [240, 120] }, ASK_AT);
  s.call({ call: 'aim', panel: 'p1', control: CONTROL, aim: { ask: 'p3' } }, PINCH[0]);
  s.call({ call: 'aim', panel: 'p1', control: CONTROL, aim: null }, PINCH[1]);
  const gate = s.call({ call: 'gate', panel: 'p2' }, atSeconds(18));
  const aimed = s.call({ call: 'aimed', panel: 'p1', control: CONTROL }, atSeconds(18.1));
  const track = s.track(D, atSeconds(18.2));
  const r = runShow(scenario(evidence, { [D]: 'p1' }, s.calls, { camera: clipCamera(CLIP), panels: { p1: P1, p2: P2, p3: P3 } }), `the fixture with a strip waiting and an ask's card up${planted ? ` on the planted ${planted}` : ''}`, { planted });
  presented(r[shown]!, 'the fixture piece');
  expect(r[strip]!['code'], `the strip opens in p2: ${show(r[strip])}`).toBeUndefined();
  expect(r[ask]!['code'], `the ask's card is up in p3: ${show(r[ask])}`).toBeUndefined();
  const failures: string[] = [];
  const stateOf = (reply: JsonObject): JsonObject => obj(reply['gate'], `the gate of p2 (${show(reply, 300)})`);
  for (const [reply, when] of [[r[waiting]!, 'before the press'], [r[gate]!, 'after the camera\'s entries were aimed at it']] as const) {
    const g = stateOf(reply);
    if (g['state'] !== 'suspended' || g['granted_by'] !== null) failures.push(`the strip in p2, waiting on its first gesture, is ${String(g['state'])} granted by ${show(g['granted_by'])} ${when}, want suspended and granted by nothing`);
  }
  const held = on(trackOf(r[track]!, 'the track'), CONTROL);
  if (held.length === 0) failures.push('the track holds no hands@1 entry');
  for (const e of held.filter((x) => x.serial !== null)) failures.push(`${named(e)} carries the gesture serial ${e.serial}`);
  const list = arr(r[aimed]!['aimed'], `the aimed entries (${show(r[aimed], 400)})`).filter(isObject);
  for (const [target, key, what, [from, to]] of [['ask', 'p3', 'the ask\'s card in p3', PINCH], ['play', 'p2', 'the strip\'s first gesture in p2', OPEN]] as const) {
    const these = list.filter((a) => isObject(a['target'] ?? null) && (a['target'] as JsonObject)[target] === key);
    if (these.length === 0) failures.push(`no hands@1 entry was aimed at ${what} between ${from / atSeconds(1)} s and ${to / atSeconds(1)} s`);
    for (const a of these) {
      const entry = obj(a['entry'], `an aimed entry (${show(a, 300)})`);
      const e = held.find((x) => x.seq === entry['seq']);
      const name = e ? named(e) : `the hands@1 entry seq ${String(entry['seq'])}`;
      if (a['reached'] === true || a['code'] !== 'no_serial') failures.push(`${name}, aimed at ${what}, ${target === 'ask' ? 'answered the card' : 'started the sound'}: ${show(a, 300)}`);
    }
  }
  return failures;
}

describe(`${AC} hand entries carry no gesture serial`, () => {
  it(`${AC} a pinch on the clip made while an ask's card is up answers nothing, a sound strip waiting on its first gesture stays silent until the press, and no hands@1 entry carries a gesture serial`, () => {
    none(judge(), 'the camera\'s entries and the gesture-gated targets');
  }, TIMEOUT);

  it(`${AC} a planted router that gives camera entries a serial answers the card and fails, naming the entry`, () => {
    const failures = judge(PLANTED);
    expect(failures.some((f) => /^the hands@1 entry seq \d+ .*answered the card/.test(f)), `the planted ${PLANTED} answers the card and the failure names the entry by its seq: ${show(failures, 2000)}`).toBe(true);
  }, TIMEOUT);
});

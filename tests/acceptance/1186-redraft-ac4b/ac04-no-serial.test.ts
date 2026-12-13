import { describe, expect, it } from 'vitest';
import {
  CARD_OPTIONS, CLIP, DOC, P1, P2, Script, TIMEOUT, arr, atSeconds, clipCamera, criterion, isObject, named, none, num, obj, on, prebuild, presented, putEvidence, runShow, scenario,
  show, trackOf, useTemp, type JsonObject,
} from '../1186/helpers.ts';
import { CONTROL, handsPiece, toneWav } from '../1186/fixtures.ts';

const CRITERION = "A pinch on the clip made while an ask's card is up answers nothing, a sound strip waiting on its first gesture stays silent until the press, and no hands@1 entry carries a gesture serial; a planted router that gives camera entries a serial answers the card and fails, naming the entry";
const AC = criterion(4, CRITERION);

prebuild('clip');
const temp = useTemp();

const D = DOC(4);
const PLANTED = 'router_gives_camera_serial';
const OPTION = CARD_OPTIONS[0]!.id;
const CARD_AT = atSeconds(0.5);
const PRESS_AT = atSeconds(1);
const OPEN = [atSeconds(2), atSeconds(4)] as const;
const PINCH = [atSeconds(15.2), atSeconds(17)] as const;
const YOUR_CLICK_AT = atSeconds(18.3);
const PLAY: JsonObject = { play: 'p2' };
const ANSWER: JsonObject = { answer: OPTION };
const TARGETS = [
  { aim: ANSWER, what: `the question card's option ${OPTION}`, did: 'answered the card', span: PINCH },
  { aim: PLAY, what: 'the strip\'s first gesture (Play in p2)', did: 'started the sound', span: OPEN },
] as const;

interface Judged { failures: string[]; answered: boolean; yourClick: number }

function judge(planted: string | undefined, yourSerial?: number): Judged {
  const evidence = temp();
  const tone = putEvidence(evidence, toneWav(2));
  const s = new Script();
  const shown = s.present(D, handsPiece(evidence));
  const strip = s.call({ call: 'open', panel: 'p2', doc: 'strip', strips: [{ track: 0, src: { asset: tone }, start: 0, in: 0, out: atSeconds(2) }] }, atSeconds(0.1));
  const beforePress = s.call({ call: 'gate', panel: 'p2' }, atSeconds(0.3));
  s.press(CONTROL, PRESS_AT);
  const aims = [
    s.call({ call: 'aim', panel: 'p1', control: CONTROL, aim: PLAY }, OPEN[0]),
    s.call({ call: 'aim', panel: 'p1', control: CONTROL, aim: null }, OPEN[1]),
  ];
  const afterOpen = s.call({ call: 'gate', panel: 'p2' }, OPEN[1] + atSeconds(0.5));
  const cardUp = s.call({ call: 'card' }, PINCH[0] - atSeconds(0.1));
  aims.push(
    s.call({ call: 'aim', panel: 'p1', control: CONTROL, aim: ANSWER }, PINCH[0]),
    s.call({ call: 'aim', panel: 'p1', control: CONTROL, aim: null }, PINCH[1]),
  );
  const afterPinch = s.call({ call: 'gate', panel: 'p2' }, atSeconds(18));
  const card = s.call({ call: 'card' }, atSeconds(18.05));
  const aimed = s.call({ call: 'aimed', panel: 'p1', control: CONTROL }, atSeconds(18.1));
  const track = s.track(D, atSeconds(18.2));
  const yourClick = s.click([24, 24], YOUR_CLICK_AT, 'p2');
  const play = yourSerial === undefined ? -1 : s.call({ call: 'play', panel: 'p2', serial: yourSerial }, atSeconds(18.4));
  const afterPlay = yourSerial === undefined ? -1 : s.call({ call: 'gate', panel: 'p2' }, atSeconds(18.6));
  const what = `the fixture with a strip waiting in p2 and the question card up from ${CARD_AT / atSeconds(1)} s${planted ? ` on the planted ${planted}` : ''}`;
  const r = runShow(scenario(evidence, { [D]: 'p1' }, s.calls, { camera: clipCamera(CLIP), panels: { p1: P1, p2: P2 }, cardAt: CARD_AT }), what, { planted });
  presented(r[shown]!, 'the fixture piece');
  expect(r[strip]!['code'], `the strip opens in p2: ${show(r[strip])}`).toBeUndefined();
  const failures: string[] = [];
  aims.forEach((i) => { if (r[i]!['code'] !== undefined) failures.push(`the aim call ${show(s.calls[i])} is refused: ${show(r[i])}`); });

  const gateOf = (reply: JsonObject): JsonObject => obj(reply['gate'], `the gate of p2 (${show(reply, 300)})`);
  for (const [i, when] of [[beforePress, 'before the press'], [afterOpen, 'after the open hand\'s entries were aimed at its Play'], [afterPinch, 'after every aimed entry']] as const) {
    const g = gateOf(r[i]!);
    if (g['state'] !== 'suspended' || g['granted_by'] !== null) failures.push(`the strip in p2, waiting on its first gesture, is ${String(g['state'])} granted by ${show(g['granted_by'])} ${when}, want suspended and granted by nothing`);
  }

  const upAtPinch = obj(r[cardUp]!['card'], `the question card at ${(PINCH[0] - atSeconds(0.1)) / atSeconds(1)} s (${show(r[cardUp], 400)})`);
  if (!['presented', 'armed'].includes(String(upAtPinch['state'])) || upAtPinch['answer'] !== null) failures.push(`the question card is not up and unanswered when the pinch is aimed at it: ${show(upAtPinch, 400)}`);
  const cardAfter = obj(r[card]!['card'], `the question card after the pinch (${show(r[card], 400)})`);
  const states = arr(cardAfter['states'], 'card.states').filter(isObject).map((x) => String(x['state']));
  const answered = states.includes('answered') || (cardAfter['answer'] ?? null) !== null;
  if (answered) failures.push(`the question card is answered ${show(cardAfter['answer'])} after the pinch was aimed at it: its states are ${states.join(', ')}`);

  const held = on(trackOf(r[track]!, 'the track'), CONTROL);
  if (held.length === 0) failures.push('the track holds no hands@1 entry');
  for (const e of held.filter((x) => x.serial !== null)) failures.push(`${named(e)} carries the gesture serial ${e.serial}`);
  const list = arr(r[aimed]!['aimed'], `the aimed entries (${show(r[aimed], 400)})`).filter(isObject);
  for (const { aim, what: target, did, span } of TARGETS) {
    const key = Object.keys(aim)[0]!;
    const these = list.filter((a) => isObject(a['target'] ?? null) && (a['target'] as JsonObject)[key] === aim[key]);
    if (these.length === 0) failures.push(`no hands@1 entry was aimed at ${target} between ${span[0] / atSeconds(1)} s and ${span[1] / atSeconds(1)} s`);
    for (const a of these) {
      const entry = obj(a['entry'], `an aimed entry (${show(a, 300)})`);
      const e = held.find((x) => x.seq === entry['seq']);
      const name = e ? named(e) : `the hands@1 entry seq ${String(entry['seq'])}`;
      if (a['reached'] === true || a['code'] !== 'no_serial') failures.push(`${name}, aimed at ${target}, ${did}: ${show(a, 300)}`);
    }
  }

  if (yourSerial !== undefined) {
    if (r[play]!['playing'] !== true) failures.push(`your click in p2 (serial ${yourSerial}) and Play with its serial don't start the strip: ${show(r[play])}`);
    const g = gateOf(r[afterPlay]!);
    if (g['state'] !== 'running' || g['granted_by'] !== yourSerial) failures.push(`the strip in p2 after your press of Play is ${String(g['state'])} granted by ${show(g['granted_by'])}, want running and granted by your click's serial ${yourSerial}`);
  }
  return { failures, answered, yourClick: num(r[yourClick]!['serial'], `your click in p2's serial (${show(r[yourClick])})`) };
}

describe(`${AC} hand entries carry no gesture serial`, () => {
  it(`${AC} a pinch on the clip made while an ask's card is up answers nothing, a sound strip waiting on its first gesture stays silent until the press, and no hands@1 entry carries a gesture serial`, () => {
    const first = judge(undefined);
    none(first.failures, 'the camera\'s entries and the gesture-gated targets');
    const second = judge(undefined, first.yourClick);
    expect(second.yourClick, 'the same scenario played again gives your click in p2 the same serial').toBe(first.yourClick);
    none(second.failures, 'the strip after your press, with the camera\'s entries before it');
  }, TIMEOUT);

  it(`${AC} a planted router that gives camera entries a serial answers the card and fails, naming the entry`, () => {
    const { failures, answered } = judge(PLANTED);
    expect(answered, `the planted ${PLANTED} answers the question card: ${show(failures, 2000)}`).toBe(true);
    expect(failures.some((f) => /^the hands@1 entry seq \d+\b.*answered the card/.test(f)), `the failure names the entry by its seq that answered the card: ${show(failures, 2000)}`).toBe(true);
  }, TIMEOUT);
});

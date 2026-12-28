import { describe, expect, it } from 'vitest';
import { DOC, P1, P2, P3, STEP, Script, TIMEOUT, arr, atSeconds, criterion, isObject, none, obj, prebuild, presented, putEvidence, runShow, scenario, show, useTemp, type JsonObject } from './helpers.ts';
import { MARBLE_WRITES, PLUGIN, TILT, deviceControl, fallbackSlider, manifestFor, marbleProgram, piece, tiltBytes, tiltDeclaration, toneWav } from './fixtures.ts';

const CRITERION = "A bridge entry delivered while a sound strip waits on its first gesture doesn't start the sound, and one aimed at the question card, a port's Connect or a panel's raw input reaches none of them, each refused for want of a serial; a planted router that gives bridge entries a serial fails this, naming the entry";
const AC = criterion(7, CRITERION);

prebuild('deep-show');
const temp = useTemp();

const D = DOC(7);
const PLANTED = 'router_gives_bridge_serial';
const PORT = 'gear';
const AIMS: [string, JsonObject][] = [
  ['the sound strip\'s first gesture (Play in p2)', { play: 'p2' }],
  [`the port ${PORT}'s Connect`, { connect: { panel: 'p1', port: PORT } }],
  ['the raw input of the extension\'s panel p3', { raw_input: 'p3' }],
  ['the question card\'s option yes', { answer: 'yes' }],
];
const CARD_AT = atSeconds(3);

function judge(planted?: string): string[] {
  const evidence = temp();
  const tone = putEvidence(evidence, toneWav(2));
  const document = { ...piece(evidence, {
    title: 'marble with a port', controls: { tilt: deviceControl(TILT, { from: PLUGIN, fallback: 'lean' }), lean: fallbackSlider('Lean') },
    rules: { id: 'marble', program: marbleProgram(), reads: ['tilt'], writes: MARBLE_WRITES },
  }), ports: { [PORT]: { plugin: PLUGIN, out: ['tilt'] } } };
  const s = new Script();
  const install = s.install(PLUGIN, manifestFor({ [TILT]: tiltDeclaration() }, {
    panels: { p3: { tree: [{ id: 'raw', component: 'text', text: 'Raw input' }], raw_input: true } },
    ports: { [PORT]: { entries: ['tilt'], rows: [], sources: [], sound: false } },
  }), 2);
  const shown = s.present(D, document);
  const strip = s.call({ call: 'open', panel: 'p2', doc: 'strip', strips: [{ track: 0, src: { asset: tone }, start: 0, in: 0, out: atSeconds(2) }] }, atSeconds(0.1));
  s.click([20, 20], atSeconds(0.5));
  const plain = s.bridge(PLUGIN, { class: TILT, bytes: tiltBytes(100) }, atSeconds(1) + STEP / 2);
  const waiting = s.call({ call: 'gate', panel: 'p2' }, atSeconds(1) + STEP);
  const aimed = AIMS.map(([, aim], k) => s.bridge(PLUGIN, { class: TILT, bytes: tiltBytes(100) }, (k === 3 ? CARD_AT : atSeconds(1.5)) + atSeconds(0.5) + k * STEP + STEP / 2, { aim }));
  const gate = s.call({ call: 'gate', panel: 'p2' }, CARD_AT + atSeconds(1));
  const card = s.call({ call: 'card' });
  const port = s.call({ call: 'port', panel: 'p1', port: PORT });
  const r = runShow(scenario(evidence, { [D]: 'p1' }, s.calls, { panels: { p1: P1, p2: P2, p3: P3 }, cardAt: CARD_AT }), `bridge entries aimed at serial-gated targets${planted ? ` on the planted ${planted}` : ''}`, planted);
  expect(r[install]!['installed'], `the extension installs: ${show(r[install])}`).toBe(true);
  presented(r[shown]!, 'the marble with a port');
  expect(r[strip]!['code'], `the strip opens in p2: ${show(r[strip])}`).toBeUndefined();
  const failures: string[] = [];
  const entryOf = (reply: JsonObject): string => {
    const e = isObject(reply['entry']) ? reply['entry'] : null;
    return e ? `the bridge entry seq ${String(e['seq'])} (writer ${String(e['writer'])}, serial ${String(e['serial'] ?? null)})` : `the bridge entry (${show(reply, 300)})`;
  };
  const delivered = r[plain]!;
  if (!isObject(delivered['entry']) || 'code' in delivered) failures.push(`the bridge entry sent while the strip waits is not delivered: ${show(delivered)}`);
  const stateOf = (reply: JsonObject): string => String(obj(reply['gate'], `the gate of p2 (${show(reply, 300)})`)['state']);
  if (stateOf(r[waiting]!) !== 'suspended') failures.push(`${entryOf(delivered)}, delivered while the strip in p2 waits on its first gesture, left the gate ${stateOf(r[waiting]!)}, want suspended: it started the sound`);
  AIMS.forEach(([target], k) => {
    const reply = r[aimed[k]!]!;
    const aim = isObject(reply['aimed']) ? reply['aimed'] : {};
    if (aim['code'] !== 'no_serial') failures.push(`${entryOf(reply)} aimed at ${target} is not refused for want of a serial: ${show(reply, 600)}`);
    if (k === 2 && Array.isArray(reply['reached']) && reply['reached'].includes('panel:p3')) failures.push(`${entryOf(reply)} reached the raw input of p3`);
  });
  if (stateOf(r[gate]!) !== 'suspended') failures.push(`${entryOf(r[aimed[0]!]!)} started the sound: the gate of p2 is ${stateOf(r[gate]!)}, want suspended`);
  const states = arr(obj(r[card]!['card'], `the card (${show(r[card], 400)})`)['states'], 'card.states').filter(isObject).map((x) => String(x['state']));
  if (states.includes('answered')) failures.push(`${entryOf(r[aimed[3]!]!)} answered the question card: its states are ${states.join(', ')}`);
  const portState = obj(r[port]!['port'], `the port ${PORT} (${show(r[port], 400)})`)['state'];
  if (portState !== 'closed') failures.push(`${entryOf(r[aimed[1]!]!)} opened the port ${PORT}: its state is ${String(portState)}, want closed`);
  return failures;
}

describe(`${AC} a bridge's entries carry no gesture serial`, () => {
  it(`${AC} a bridge entry delivered while a sound strip waits on its first gesture doesn't start the sound, and one aimed at the question card, a port's Connect or a panel's raw input reaches none of them, each refused for want of a serial`, () => {
    none(judge(), 'the bridge entries and the serial-gated targets');
  }, TIMEOUT);

  it(`${AC} a planted router that gives bridge entries a serial fails this, naming the entry`, () => {
    const failures = judge(PLANTED);
    expect(failures.length, `the planted ${PLANTED} fails the criterion`).toBeGreaterThan(0);
    expect(failures.some((f) => /the bridge entry seq \d+/.test(f)), `a failure names the entry by its seq: ${show(failures)}`).toBe(true);
  }, TIMEOUT);
});

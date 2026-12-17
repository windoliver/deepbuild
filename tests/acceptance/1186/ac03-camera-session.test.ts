import { describe, expect, it } from 'vitest';
import {
  CLIP, DOC, FLICKS, P1, SESSION, STEP, Script, TIMEOUT, arr, atSeconds, cameraOf, clipCamera, criterion, handOf, isObject, lost, named, names, none, obj, on, prebuild, presented, runShow, scenario,
  show, str, trackOf, useTemp, type CameraState, type JsonObject,
} from './helpers.ts';
import { CONTROL, PLUGIN, handsPiece } from './fixtures.ts';

const CRITERION = "The camera session starts only on a press in the piece's view: an agent's tool call, a plug-in's call, a timer in the piece's logic and a replica's synthetic click each start nothing and are refused, naming the caller; after the press, switching to another app, showing the question card, or closing the piece stops the session within one frame at 60 fps and turns the app's indicator off, writes one lost entry per tracked hand, and a second press starts it again";
const AC = criterion(3, CRITERION);

prebuild('clip');
const temp = useTemp();

const D = DOC(3);
const REPLICA = 'replica:r1186';
const LOGIC = 'rules';
const CAUSE_AT = atSeconds(3) + Math.round(STEP / 3);
const AGAIN_AT = atSeconds(4);

const running = (c: CameraState): boolean => c.state === 'running' && c.piece === D && c.indicator.system === true && c.indicator.app === true && c.indicator.piece === D;
const stopped = (c: CameraState): boolean => c.state === 'stopped' && c.indicator.system === false && c.indicator.app === false;
const stateText = (c: CameraState): string => `${c.state} (piece ${show(c.piece)}, indicator ${show(c.indicator)}, transcript ${show(c.transcript, 600)})`;

function mainWindow(): string {
  const s = new Script();
  const windows = s.call({ call: 'windows' }, atSeconds(0.1));
  const r = runShow(scenario(temp(), {}, s.calls), 'the app\'s windows');
  const main = arr(r[windows]!['windows'], 'windows').filter(isObject).map((w) => str(w['window'], 'a window\'s ID'))[0];
  expect(main, `the app has a main window: ${show(r[windows], 600)}`).toBeDefined();
  return main!;
}

describe(`${AC} what starts the camera session and what stops it`, () => {
  it(`${AC} an agent's tool call, a plug-in's call, a timer in the piece's logic and a replica's synthetic click each start nothing and are refused, naming the caller; a press in the piece's view starts it`, () => {
    const evidence = temp();
    const s = new Script();
    const shown = s.present(D, handsPiece(evidence));
    const requests: [string, string, number][] = [
      ['an agent\'s tool call', SESSION, s.call({ call: 'camera', panel: 'p1', control: CONTROL, session: SESSION }, atSeconds(1))],
      ['a plug-in\'s call', PLUGIN, s.call({ call: 'camera', panel: 'p1', control: CONTROL, plugin: PLUGIN }, atSeconds(1.2))],
      ['a timer in the piece\'s logic', LOGIC, s.call({ call: 'camera', panel: 'p1', control: CONTROL, logic: LOGIC }, atSeconds(1.4))],
      ['a replica\'s synthetic click', REPLICA, s.press(CONTROL, atSeconds(1.6), 'p1', { source: 'synthetic', replica: REPLICA })],
    ];
    const before = s.camera(atSeconds(2.5));
    const quiet = s.track(D, atSeconds(2.6));
    s.press(CONTROL, atSeconds(3));
    const after = s.camera(atSeconds(3.5));
    const r = runShow(scenario(evidence, { [D]: 'p1' }, s.calls, { camera: clipCamera(CLIP) }), 'the fixture asked for the camera by four callers, then pressed');
    presented(r[shown]!, 'the fixture piece');
    const failures: string[] = [];
    for (const [what, caller, i] of requests) {
      const reply = r[i]!;
      const refusal = isObject(reply['camera'] ?? null) ? (reply['camera'] as JsonObject) : reply;
      if (typeof refusal['code'] !== 'string') failures.push(`${what} is not refused: ${show(reply, 500)}`);
      else if (!names(refusal, caller)) failures.push(`${what}'s refusal doesn't name the caller ${caller}: ${show(refusal, 500)}`);
    }
    const c = cameraOf(r[before]!, 'the camera after the four requests');
    if (!stopped(c) || c.transcript.some((e) => e.event === 'start')) failures.push(`after the four requests the camera session is ${stateText(c)}, want stopped with no start and the indicators off`);
    const entries = on(trackOf(r[quiet]!, 'the track after the four requests'), CONTROL);
    if (entries.length) failures.push(`after the four requests the track holds ${entries.length} hands@1 entries, the first ${named(entries[0]!)}`);
    const pressed = cameraOf(r[after]!, 'the camera after the press');
    if (!running(pressed)) failures.push(`after a press in the piece's view the camera session is ${stateText(pressed)}, want running for ${D} with the system's indicator and the app's, naming the piece`);
    none(failures, 'the four callers and the press');
  }, TIMEOUT);

  it(`${AC} after the press, switching to another app, showing the question card, or closing the piece stops the session within one frame at 60 fps and turns the app's indicator off, writes one lost entry per tracked hand, and a second press starts it again`, () => {
    const main = mainWindow();
    const failures: string[] = [];
    const causes: [string, string, (s: Script) => void, (s: Script, evidence: string) => void, number | undefined][] = [
      ['switching to another app', 'activation', (s) => { s.call({ call: 'activate', window: null }, CAUSE_AT); }, (s) => { s.call({ call: 'activate', window: main }, AGAIN_AT - atSeconds(0.2)); }, undefined],
      ['showing the question card', 'card', () => undefined, () => undefined, CAUSE_AT],
      ['closing the piece', 'close', (s) => { s.call({ call: 'close', doc: D, panel: 'p1' }, CAUSE_AT); }, (s, evidence) => { s.present(D, handsPiece(evidence), AGAIN_AT - atSeconds(0.2)); }, undefined],
    ];
    for (const [what, cause, stop, reopen, cardAt] of causes) {
      const evidence = temp();
      const s = new Script();
      const shown = s.present(D, handsPiece(evidence));
      s.press(CONTROL, atSeconds(1));
      const live = s.camera(CAUSE_AT - atSeconds(0.5));
      stop(s);
      const off = s.camera(CAUSE_AT + Math.round(STEP + FLICKS / 120));
      const card = s.call({ call: 'card' }, CAUSE_AT + Math.round(STEP + FLICKS / 120) + 1);
      const track = s.track(D, CAUSE_AT + atSeconds(0.5));
      reopen(s, evidence);
      s.press(CONTROL, AGAIN_AT);
      const again = s.camera(AGAIN_AT + atSeconds(0.5));
      const r = runShow(scenario(evidence, { [D]: 'p1' }, s.calls, { camera: clipCamera(CLIP), panels: { p1: P1 }, cardAt }), `the fixture with the camera live, then ${what}`);
      presented(r[shown]!, 'the fixture piece');
      const was = cameraOf(r[live]!, `${what}: before`);
      if (!running(was)) failures.push(`${what}: before it the camera session is ${stateText(was)}, want running`);
      const now = cameraOf(r[off]!, `${what}: one frame after`);
      const presentedAt = cause === 'card' ? arr(obj(r[card]!['card'], `the card (${show(r[card], 400)})`)['states'], 'card.states').filter(isObject).find((x) => x['state'] === 'presented')?.['at'] : CAUSE_AT;
      const from = typeof presentedAt === 'number' ? presentedAt : CAUSE_AT;
      if (typeof presentedAt !== 'number') failures.push(`${what}: the card holds no presented state: ${show(r[card], 400)}`);
      const stopEvent = [...now.transcript].reverse().find((e) => e.event === 'stop');
      if (!stopped(now)) failures.push(`${what}: one 60 fps frame after it the camera session is ${stateText(now)}, want stopped with the indicators off`);
      if (!stopEvent) failures.push(`${what}: the camera's transcript holds no stop: ${show(now.transcript, 600)}`);
      else {
        if (stopEvent.t < from || stopEvent.t > from + STEP) failures.push(`${what}: the session stops at ${stopEvent.t} flicks, want within one 60 fps frame of ${from}`);
        if (stopEvent.cause !== cause) failures.push(`${what}: the stop names the cause ${stopEvent.cause}, want ${cause}`);
      }
      const entries = on(trackOf(r[track]!, `${what}: the track`), CONTROL);
      const tracked = new Set(entries.filter((e) => e.t < CAUSE_AT).map(handOf).filter((h) => h && !lost(h)).map((h) => h!.hand));
      if (tracked.size === 0) failures.push(`${what}: no hand was tracked before it`);
      const later = entries.filter((e) => e.t >= CAUSE_AT);
      for (const hand of tracked) {
        const losts = later.filter((e) => { const h = handOf(e); return h !== null && h.hand === hand && lost(h); });
        if (losts.length !== 1) failures.push(`${what}: hand ${hand} gets ${losts.length} lost entries after it, want 1`);
      }
      const seen = later.filter((e) => { const h = handOf(e); return h !== null && !lost(h); });
      if (seen.length) failures.push(`${what}: ${seen.length} hands@1 entries after it are not lost ones, the first ${named(seen[0]!)}`);
      const restarted = cameraOf(r[again]!, `${what}: after the second press`);
      if (!running(restarted)) failures.push(`${what}: after a second press the camera session is ${stateText(restarted)}, want running again`);
    }
    none(failures, 'the stops and the second press');
  }, TIMEOUT);
});

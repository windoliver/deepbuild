import { describe, expect, it } from 'vitest';
import { DOC, STEP, Script, TIMEOUT, arr, atSeconds, criterion, isObject, logicOf, names, none, num, obj, on, prebuild, presented, runShow, scenario, show, trackOf, useTemp, type JsonObject } from './helpers.ts';
import { CENTRE, SPREAD_SAMPLES, TOUCHES_WRITES, deviceControl, fallbackSlider, piece, spread, touchValue, touchesProgram } from './fixtures.ts';

const CRITERION = "Two recorded contacts spreading from 100 px to 300 px apart over 0.5 s drive a touches@1 fixture whose logic computes a scale of 3.0 at its last step from the recorded positions; seeking back to 0.25 s and playing on reaches the same step hashes as playing straight through; and an eleventh contact is refused, naming the class";
const AC = criterion(3, CRITERION);

prebuild('deep-show');
const temp = useTemp();

const D = DOC(3);
const CLASS = 'touches@1';
const STEPS = 150;
const frames = spread();
const SEEK_TO = Math.round(atSeconds(1.25) / STEP);
const touchDoc = (evidence: string): JsonObject => piece(evidence, {
  title: 'two fingers', controls: { fingers: deviceControl(CLASS, { fallback: 'zoom' }), zoom: fallbackSlider('Zoom') },
  rules: { id: 'pinch', program: touchesProgram(), reads: ['fingers'], writes: TOUCHES_WRITES },
});

describe(`${AC} two contacts spreading, a seek back, and an eleventh contact`, () => {
  it(`${AC} two recorded contacts spreading from 100 px to 300 px apart over 0.5 s drive a touches@1 fixture whose logic computes a scale of 3.0 at its last step from the recorded positions; seeking back to 0.25 s and playing on reaches the same step hashes as playing straight through`, () => {
    const gap = (k: number): number => (frames[k]!.contacts[1]!.x - frames[k]!.contacts[0]!.x) / 64;
    expect([gap(0), gap(SPREAD_SAMPLES - 1), (frames[SPREAD_SAMPLES - 1]!.t - frames[0]!.t) / atSeconds(1)], 'the recording spreads from 100 px to 300 px apart over 0.5 s').toEqual([100, 300, 0.5]);
    const evidence = temp();
    const s = new Script();
    const shown = s.present(D, touchDoc(evidence));
    for (const f of frames) s.device(CLASS, touchValue(f), f.t);
    const track = s.track(D);
    const logic = s.logic(D, STEPS, { seeks: [{ to: SEEK_TO }] });
    const r = runShow(scenario(evidence, { [D]: 'p1' }, s.calls), 'the two contacts spreading');
    presented(r[shown]!, 'the touches fixture');
    const held = on(trackOf(r[track]!, 'the touches fixture\'s track'), 'fingers');
    const failures: string[] = [];
    if (held.length !== SPREAD_SAMPLES) failures.push(`the fingers control holds ${held.length} entries, want one per recorded frame, ${SPREAD_SAMPLES}`);
    held.forEach((e, k) => {
      const contacts = isObject(e.value) && Array.isArray(e.value['contacts']) ? e.value['contacts'] : [];
      const xs = contacts.filter(isObject).map((c) => c['x']);
      const want = frames[k]?.contacts.map((c) => c.x);
      if (JSON.stringify(xs) !== JSON.stringify(want)) failures.push(`entry ${k} holds the positions x ${show(xs)} (1/64 px), want the recorded ${show(want)}`);
    });
    const steps = logicOf(r[logic]!, 'the pinch logic');
    const last = steps[steps.length - 1];
    const scale = last?.arrays['pinch.scale']?.[0];
    if (last?.step !== STEPS - 1 || typeof scale !== 'number' || Math.abs(scale - 3) > 1e-12) failures.push(`at its last step (${String(last?.step)}) the logic computes a scale of ${show(scale)}, want 3.0`);
    none(failures.slice(0, 12), 'the spread and its scale');
    const seek = obj(arr(r[logic]!['seeks'], 'the logic call\'s seeks')[0], 'the seek back to 0.25 s');
    const replayed = arr(seek['steps'], 'the steps played on from the seek').filter(isObject);
    const straight = new Map(steps.map((st) => [st.step, JSON.stringify(st.hash)]));
    const compared = replayed.map((st) => ({ k: num(st['step'], 'a replayed step'), hash: JSON.stringify(st['hash']) }));
    expect(compared.length, `playing on from step ${SEEK_TO} (0.25 s into the spread) runs steps: ${show(seek, 400)}`).toBeGreaterThanOrEqual(5);
    expect(compared[0]!.k, `playing on starts at step ${SEEK_TO}`).toBe(SEEK_TO);
    none(compared.filter((c) => straight.get(c.k) !== c.hash).map((c) => `step ${c.k}: ${c.hash} after the seek, ${String(straight.get(c.k))} straight through`), 'the step hashes after the seek back');
  }, TIMEOUT);

  it(`${AC} an eleventh contact is refused, naming the class`, () => {
    const evidence = temp();
    const s = new Script();
    const shown = s.present(D, touchDoc(evidence));
    const contacts = (n: number): JsonObject => touchValue({ t: 0, contacts: Array.from({ length: n }, (_, i) => ({ id: i + 1, phase: 0, x: (40 + 40 * i) * 64, y: CENTRE[1] * 64, pressure: 20_000 })) });
    const ten = s.device(CLASS, contacts(10), atSeconds(1));
    const eleven = s.device(CLASS, contacts(11), atSeconds(2));
    const track = s.track(D);
    const r = runShow(scenario(evidence, { [D]: 'p1' }, s.calls), 'ten contacts, then eleven');
    presented(r[shown]!, 'the touches fixture');
    expect(r[ten]!['code'], `ten contacts are taken: ${show(r[ten])}`).toBeUndefined();
    const refused = r[eleven]!;
    expect(typeof refused['code'], `the input of eleven contacts is refused: ${show(refused)}`).toBe('string');
    expect(names(refused, CLASS), `the refusal names the class ${CLASS}: ${show(refused)}`).toBe(true);
    const held = on(trackOf(r[track]!, 'the track'), 'fingers');
    const counts = held.map((e) => (isObject(e.value) ? e.value['count'] : null));
    expect(counts, 'the track holds the ten contacts\' entry and nothing of the eleven').toEqual([10]);
  }, TIMEOUT);
});

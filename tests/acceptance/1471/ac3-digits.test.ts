import { describe, it } from 'vitest';
import {
  CHOICE, DOC, POINT, Script, TIMEOUT, installed, none, packOnDisk, panelOf, playedOf, prebuild, presented, runShow, scenario, seconds, show,
  showBin, useTemp, wheelDoc,
} from './helpers.ts';

prebuild();
const temp = useTemp();
const STEPS = 180;

const PROBES = [
  ...[1, 2, 3, 4].map((digit) => ({ count: 4 as const, digit })),
  ...[1, 2, 3, 4, 5, 6, 7, 8].map((digit) => ({ count: 8 as const, digit })),
];

describe('#1471.f27e94f3 the keyboard path', () => {
  it('#1471.f27e94f3 on a 4-option and an 8-option wheel, each digit key from 1 to the count, pressed with no pointer, picks the option of that place in the options', () => {
    packOnDisk();
    const docs = PROBES.map((_, k) => DOC(30 + k));
    const s = new Script();
    const packs = s.packs();
    const shown = PROBES.map((p, k) => s.present(docs[k]!, wheelDoc(30 + k, p.count)));
    PROBES.forEach((p, k) => s.digit(panelOf(k), p.digit, seconds(0.5 + 0.1 * k)));
    const runs = docs.map((d) => s.logic(d, STEPS));
    const r = runShow(showBin(), scenario(temp(), docs, s.calls), 'one digit key on each wheel');
    installed(r[packs]!, 'the scenario');
    shown.forEach((i, k) => presented(r[i]!, `wheel ${k + 1}`));
    const failures: string[] = [];
    PROBES.forEach((p, k) => {
      const what = `the ${p.count}-option wheel given the key ${p.digit}`;
      const played = playedOf(r[runs[k]!]!, what);
      const keyed = played.track.filter((e) => e['control'] === CHOICE);
      const pointed = played.track.filter((e) => e['control'] === POINT);
      if (keyed.length !== 1) failures.push(`${what}: the track holds ${keyed.length} entries of ${CHOICE}, not the key's one: ${show(played.track, 600)}`);
      if (pointed.length !== 0) failures.push(`${what}: the track holds entries of ${POINT} though no pointer moved: ${show(pointed, 400)}`);
      if (played.picked !== p.digit - 1) failures.push(`${what}: wheel.brain.picked reads ${show(played.picked)}, not ${p.digit - 1}`);
    });
    none(failures, 'each option picks by its digit key');
  }, TIMEOUT);
});

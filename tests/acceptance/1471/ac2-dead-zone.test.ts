import { describe, it } from 'vitest';
import {
  DOC, POINT, Script, TIMEOUT, bearingAt, indexOf, installed, none, packOnDisk, panelOf, phasesOf, playedOf, prebuild, presented, runShow,
  scenario, seconds, show, showBin, useTemp, wheelDoc,
} from './helpers.ts';

prebuild();
const temp = useTemp();
const STEPS = 150;

const PROBES = [
  { bearing: 0, distance: 10, want: -1 },
  { bearing: 40, distance: 10, want: -1 },
  { bearing: 135, distance: 10, want: -1 },
  { bearing: 270, distance: 6, want: -1 },
  { bearing: 0, distance: 24, want: indexOf('N') },
] as const;

describe('#1471.71d16221 the dead zone', () => {
  it('#1471.71d16221 a click 6 or 10 px from the centre picks nothing, whichever way it lies, while one 24 px out picks', () => {
    packOnDisk();
    const docs = PROBES.map((_, k) => DOC(20 + k));
    const s = new Script();
    const packs = s.packs();
    const shown = PROBES.map((_, k) => s.present(docs[k]!, wheelDoc(20 + k, 8)));
    PROBES.forEach((p, k) => s.click(panelOf(k), bearingAt(p.bearing, p.distance), seconds(0.5 + 0.2 * k)));
    const runs = docs.map((d) => s.logic(d, STEPS));
    const r = runShow(showBin(), scenario(temp(), docs, s.calls), 'clicks inside and outside the dead zone');
    installed(r[packs]!, 'the scenario');
    shown.forEach((i, k) => presented(r[i]!, `wheel ${k + 1}`));
    const failures: string[] = [];
    PROBES.forEach((p, k) => {
      const what = `the 8-option wheel clicked ${p.distance} px from its centre, ${p.bearing}° clockwise from N`;
      const played = playedOf(r[runs[k]!]!, what);
      const phases = phasesOf(played.track, POINT);
      if (!phases.includes('press') || !phases.includes('release')) failures.push(`${what}: the track holds ${show(phases)} of ${POINT}, not its press and release`);
      if (played.picked !== p.want) failures.push(`${what}: wheel.brain.picked reads ${show(played.picked)}, not ${p.want}${p.want === -1 ? ' (nothing picked)' : ' (N)'}`);
    });
    none(failures, 'a pointer within 12 px picks nothing');
  }, TIMEOUT);
});

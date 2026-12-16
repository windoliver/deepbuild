import { describe, it } from 'vitest';
import {
  DOC, POINT, Script, TIMEOUT, bearingAt, indexOf, installed, none, packOnDisk, panelOf, phasesOf, playedOf, prebuild, presented, runShow,
  scenario, seconds, show, showBin, useTemp, wheelDoc,
} from './helpers.ts';

prebuild();
const temp = useTemp();
const STEPS = 150;
const RADIUS = 80;

const PROBES = [
  { count: 4, bearing: 40, want: 'N' },
  { count: 4, bearing: 50, want: 'E' },
  { count: 8, bearing: 40, want: 'NE' },
] as const;

describe('#1471.a4436e0c a pointer picks the option within 45° of it, and an adjacent eighth option takes the band past 22.5°', () => {
  it('#1471.a4436e0c with 4 options a click 40° from N picks N and one at 50° picks E; with 8 options a click 40° from N picks NE', () => {
    packOnDisk();
    const docs = PROBES.map((_, k) => DOC(10 + k));
    const s = new Script();
    const packs = s.packs();
    const shown = PROBES.map((p, k) => s.present(docs[k]!, wheelDoc(10 + k, p.count)));
    PROBES.forEach((p, k) => s.click(panelOf(k), bearingAt(p.bearing, RADIUS), seconds(0.5 + 0.25 * k)));
    const runs = docs.map((d) => s.logic(d, STEPS));
    const r = runShow(showBin(), scenario(temp(), docs, s.calls), 'three clicks on three wheels');
    installed(r[packs]!, 'the scenario');
    shown.forEach((i, k) => presented(r[i]!, `the ${PROBES[k]!.count}-option wheel`));
    const failures: string[] = [];
    PROBES.forEach((p, k) => {
      const what = `the ${p.count}-option wheel clicked ${p.bearing}° clockwise from N, ${RADIUS} px out`;
      const played = playedOf(r[runs[k]!]!, what);
      const phases = phasesOf(played.track, POINT);
      if (!phases.includes('press') || !phases.includes('release')) failures.push(`${what}: the track holds ${show(phases)} of ${POINT}, not its press and release`);
      if (played.picked !== indexOf(p.want)) failures.push(`${what}: wheel.brain.picked reads ${show(played.picked)}, not ${indexOf(p.want)} (${p.want})`);
    });
    none(failures, 'each click picks the option the issue names');
  }, TIMEOUT);
});

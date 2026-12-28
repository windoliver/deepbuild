import { describe, expect, it } from 'vitest';
import {
  AC, DOC, FILMS, LABEL, TIMEOUT, agentScenario, compared, cueEdges, eitherSide, evenTimes, film, hashFailures, inSpan, inconclusive, none,
  occurrenceFlicks, offGridTimes, presentedClean, putEvidence, referenceMacProblem, runShow, showFilm, stock, useBuilds, useTemp, worldsOf,
  type Film,
} from './helpers.ts';

const { bin } = useBuilds();
const temp = useTemp();

function seekAgainstPlay(f: Film, times: number[], what: string): void {
  const evidence = temp();
  stock(evidence, f, putEvidence);
  const [shown, det] = runShow(bin('deep-show full'), agentScenario(evidence, [
    showFilm(f.document),
    { call: 'determinism', doc: DOC, display_hz: 144, at_times: times, compare: 'same_machine' },
  ]), `${f.label}: ${what}`);
  presentedClean(shown!, `${f.label}: deep_show`);
  const frames = compared(det!, times, `${f.label}: ${what}`);
  none(hashFailures(frames), `${f.label}: seek against play by the GPU pixel hash, ${what}`);
  expect(new Set(frames.map((x) => x.play)).size, `${f.label}: the play hashes aren't all one, so the film moves and the hash sees it`).toBeGreaterThan(1);
}

function occurrenceTimes(f: Film): number[] {
  const worlds = worldsOf(f);
  if (worlds.length === 0) return [];
  const evidence = temp();
  stock(evidence, f, putEvidence);
  const replies = runShow(bin('deep-show full'), agentScenario(evidence, [showFilm(f.document), ...worlds.map(([w]) => ({ call: 'world', doc: DOC, world: w }))]), `${f.label}: its worlds`);
  return worlds.flatMap(([w, rate], i) => occurrenceFlicks(replies[i + 1]!, rate, `${f.label}: world ${w}`));
}

describe(`${AC[2]} each film seeks equal to play by pixel hash at 20 evenly spaced times on the reference Mac`, () => {
  for (const name of FILMS) {
    it(`${AC[2]} ${LABEL[name]}: at 20 evenly spaced times, each reached from a later one, the seek's GPU pixel hash equals the play's, on the reference Mac`, async () => {
      const f = film(name);
      seekAgainstPlay(f, evenTimes(f), 'at 20 evenly spaced times');
      const off = await referenceMacProblem(false);
      if (off) inconclusive(`${f.label}: seek equals play at 20 evenly spaced times here, but the criterion asks it on the reference Mac, and this is ${off}`);
    }, TIMEOUT);
  }
});

describe(`${AC[4]} seeking equals playing at every cue edge, one flick either side, each occurrence's flick and 20 seeded off-grid times`, () => {
  for (const name of FILMS) {
    it(`${AC[4]} ${LABEL[name]}: at every cue and shot start and end and one flick either side, and at each occurrence's flick, the seek's pixel hash equals the play's`, () => {
      const f = film(name);
      const edges = cueEdges(f);
      const occurrences = occurrenceTimes(f);
      if (name === 'physics-with-sound') expect(occurrences.length, `${f.label}: its world raises one occurrence or more`).toBeGreaterThan(0);
      else expect(edges.length, `${f.label}: it has one cue or shot or more to scrub at`).toBeGreaterThan(0);
      seekAgainstPlay(f, inSpan(f, [...eitherSide(edges), ...occurrences]), 'at every cue edge, one flick either side, and each occurrence');
    }, TIMEOUT);

    it(`${AC[4]} ${LABEL[name]}: at 20 off-grid times seeded 77, each reached from a later one, the seek's pixel hash equals the play's`, () => {
      const f = film(name);
      seekAgainstPlay(f, offGridTimes(f), 'at 20 seeded off-grid times');
    }, TIMEOUT);
  }
});

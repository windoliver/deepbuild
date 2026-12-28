import { describe, expect, it } from 'vitest';
import {
  AC, FILMS, LABEL, TIMEOUT, UNREACHED, checkRun, film, manifestFailures, none, reachTwin, useTemp,
} from './helpers.ts';

const temp = useTemp();

describe(`${AC[4]} each film's manifest names its group's kinds and fields, and a film that never reaches one reads INVALID naming it`, () => {
  for (const name of FILMS) {
    it(`${AC[4]} ${LABEL[name]}'s manifest names its group's design sections, kinds, fields and modules, each in the document`, () => {
      none(manifestFailures(film(name)), `${LABEL[name]}'s manifest`);
    }, 60_000);
  }

  it(`${AC[4]} the check run reads each of the six films as reaching every kind and field its manifest names`, () => {
    for (const name of FILMS) film(name);
    const reach = checkRun('tests/fixtures/films', temp(), 'the six films');
    expect(reach.map((r) => r.film).sort(), 'the check run reads the six films').toEqual([...FILMS].sort());
    none(reach.filter((r) => r.result !== 'PASS' || r.unreached.length).map((r) => `${r.film}: ${r.result}, unreached ${r.unreached.join(', ')}`), 'what the films never reach');
  }, TIMEOUT);

  it(`${AC[4]} the strokes film with ${UNREACHED} added to its manifest's kinds reads INVALID, naming ${UNREACHED}`, () => {
    const f = film('strokes-and-paper');
    const reach = checkRun(reachTwin(f, temp()), temp(), 'the manifest twin');
    expect(reach.map((r) => [r.film, r.result]), `the twin reads INVALID`).toEqual([['strokes-and-paper', 'INVALID']]);
    expect(reach[0]!.unreached, `the twin's INVALID names ${UNREACHED} alone`).toEqual([UNREACHED]);
  }, TIMEOUT);
});

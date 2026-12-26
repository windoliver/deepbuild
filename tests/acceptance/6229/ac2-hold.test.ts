import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, FIXTURE_LOOK, FPS, FRAME, HERO, SHARE, SPARKS, TIMEOUT, apart, exportPage, exportedPage, failsNaming, filmFrames, holdDocs, minus, none, onGrid,
  placeFailures, putEvidence, secs, shows, union, useBin, useFolders, type HoldDoc, type Image, type Planted,
} from './helpers.ts';
import { fixtureProgram } from '../5984/helpers.ts';
import { type Read, readPage } from './web.ts';

const SEEKS = [2, 4, 9, 11.2, 11.8];
const PLAY = { from: 10.8, frames: 60, capture: [24, 60] };
const HOLD = [11.2, 11.8] as const;
const MOVED = 0.5;
const grid = (s: number): number => Math.round(s * FPS) * FRAME;

const show = useBin('deep-show');
const folders = useFolders();

type Placed = Read & { at: number };
type Films = Record<HoldDoc, Map<number, Image>>;

function holdPairFailures(a: Placed, b: Placed, films: Films, kind: string): string[] {
  const [fa, fb] = [films.full.get(a.at)!, films.full.get(b.at)!];
  const heroA = shows(fa, films.no_hero.get(a.at)!, HERO, a.how);
  const heroB = shows(fb, films.no_hero.get(b.at)!, HERO, b.how);
  const hero = union(heroA, heroB);
  const sparks = minus(union(shows(fa, films.no_sparks.get(a.at)!, SPARKS, a.how), shows(fb, films.no_sparks.get(b.at)!, SPARKS, b.how)), hero);
  const when = `during the hold at rate 0, ${kind}, at ${secs(HOLD[0])} and ${secs(HOLD[1])}`;
  const filmHeld = apart(fa, fb, sparks, `the film's sparks ${when}`);
  expect(filmHeld.of, `the film shows ${SPARKS} away from ${HERO} ${when}`).toBeGreaterThan(0);
  expect(filmHeld.far / filmHeld.of, `the film's two frames show the same ${SPARKS} ${when}, so the fixture holds them`).toBeLessThanOrEqual(1 - SHARE);
  const filmMoved = apart(fa, fb, hero, `the film's ${HERO} ${when}`);
  expect(filmMoved.far / filmMoved.of, `the film's ${HERO} moves ${when}, so the fixture can show it moving`).toBeGreaterThanOrEqual(MOVED);
  const failures: string[] = [];
  const held = apart(a.image, b.image, sparks, `the page's sparks ${when}`);
  if (held.far / held.of > 1 - SHARE) failures.push(`${SPARKS} ${when}: the page's two frames show different particles: ${held.far} of the ${held.of} pixels where the film shows them differ by more than 2 code values`);
  const moved = apart(a.image, b.image, hero, `the page's ${HERO} ${when}`);
  if (moved.far / moved.of < MOVED) failures.push(`${HERO} ${when}: the character beside the sparks hasn't moved on the page: only ${moved.far} of the ${moved.of} pixels it covers in either frame changed`);
  return [...failures, ...placeFailures(HERO, a.how, a.image, fa, heroA), ...placeFailures(HERO, b.how, b.image, fb, heroB)];
}

async function holdFailures(planted?: Planted): Promise<string[]> {
  const p = fixtureProgram();
  const ev = folders();
  putEvidence(ev, [p, FIXTURE_LOOK]);
  const bundle = join(folders(), 'bundle');
  const docs = holdDocs(p);
  const what = planted ? `the arena exported under ${planted}` : 'the arena exported';
  exportedPage(exportPage(show(), ev, docs.full, bundle, what, planted), bundle, what);
  const page = await readPage(bundle, SEEKS, PLAY);
  const failures = [...page.failures];
  const place = (rs: Read[]): Placed[] => rs.map((r) => ({ ...r, at: onGrid(r.t, r.how, failures) }));
  const [seeks, plays] = [place(page.seeks), place(page.plays)];
  const films = filmFrames(show(), ev, docs, [...seeks, ...plays].map((r) => r.at), page.size, folders(), "the arena's film");
  for (const r of [...seeks, ...plays]) {
    const film = films.full.get(r.at)!;
    failures.push(...placeFailures(SPARKS, r.how, r.image, film, shows(film, films.no_sparks.get(r.at)!, SPARKS, r.how)));
  }
  for (const [kind, rs] of [['after seeks', seeks], ['while playing', plays]] as const) {
    const [a, b] = HOLD.map((s) => rs.find((r) => r.at === grid(s)));
    expect(a && b, `the page was read ${kind} at ${secs(HOLD[0])} and ${secs(HOLD[1])}`).toBeTruthy();
    failures.push(...holdPairFailures(a!, b!, films, kind));
  }
  return failures;
}

describe(`${AC[2]} a particles@1 item under a logic time remap slows and stops in the page as it does in the film`, () => {
  it(`${AC[2]} in #5984's arena, the sparks on the page are the film's at 2.0 s, in the slow spans at 4.0 s and 9.0 s and in the hold at 11.2 s and 11.8 s, after a seek and while playing; the two frames read in the hold show the same sparks, and the hero beside them has moved`, async () => {
    none(await holdFailures(), 'the arena on the page against the film');
  }, TIMEOUT);

  it(`${AC[2]} a planted player that draws particles at the document's time, not their remap's (web_particles_ignore_remap), fails, naming the sparks`, async () => {
    failsNaming(await holdFailures('web_particles_ignore_remap'), [SPARKS], 'the page whose particles ignore their remap');
  }, TIMEOUT);
});

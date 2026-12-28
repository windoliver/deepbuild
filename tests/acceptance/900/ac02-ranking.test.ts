import { describe, expect, it } from 'vitest';
import { CHANG, CONTAINS_CHANG, PREFIX_CHANG, PREFIX_CHANG_BY_NAME, TOP3_PREFIX_CHANG, findDoc, keysNamed, type MatchSpec } from './fixtures.ts';
import {
  AC, DOC, MS, TIMEOUT, Script, appendedOf, binOf, failsNaming, focusOf, intsOf, none, prebuild, presented, rankFailures, rankedOf, runShow, scenario, seenOf, show,
  useTemp, type Planted, type Ranked, type Seen,
} from './helpers.ts';

prebuild();
const temp = useTemp();
const QUIET_MS = 2000;

interface Typed { ranked: Ranked; seen: Seen }
function typeChang(match: MatchSpec, what: string, planted?: Planted): Typed {
  const s = new Script();
  const shown = s.present(DOC(2), findDoc('ranking', { match }));
  const tab = s.key('Tab');
  s.text(CHANG);
  const enter = s.key('Enter');
  const at = s.eval(DOC(2), s.now + 100 * MS, { rows: { places: ['rank'] } });
  s.wait(QUIET_MS);
  const see = s.see();
  const r = runShow(binOf(), scenario(temp(), [DOC(2)], s.calls, planted ? { planted } : {}), what);
  presented(r[shown]!, what);
  expect(focusOf(r[tab]!, `${what}: after Tab`), `${what}: Tab focuses the query's text control`).toBe('q');
  const entry = appendedOf(r[enter]!, `${what}: Enter`);
  expect(entry.map((e) => [e['control'], e['value']]), `${what}: Enter commits "chang" as one entry of q`).toEqual([['q', CHANG]]);
  return { ranked: rankedOf(r[at]!, CHANG, what), seen: seenOf(r[see]!, `${what}: see after a quiet ${QUIET_MS} ms`) };
}

describe(`${AC[2]} "chang" by prefix, then contains, then cut at top`, () => {
  it(`${AC[2]} "chang" with prefix returns exactly the rows whose folded names or aliases start with it, in the fixture's order`, () => {
    none(rankFailures(typeChang({ mode: 'prefix' }, 'AC2 prefix').ranked, PREFIX_CHANG, 'AC2 prefix'), 'AC2 "chang" with prefix');
  }, TIMEOUT);

  it(`${AC[2]} "chang" with contains adds the rows that contain it after the rows that start with it`, () => {
    none(rankFailures(typeChang({ mode: 'contains' }, 'AC2 contains').ranked, CONTAINS_CHANG, 'AC2 contains'), 'AC2 "chang" with contains');
  }, TIMEOUT);

  it(`${AC[2]} top 3 draws three rows and the result list announces three through a polite live region, naming no row past top`, () => {
    const { ranked, seen } = typeChang({ mode: 'prefix', top: 3 }, 'AC2 prefix, top 3');
    const failures = rankFailures(ranked, TOP3_PREFIX_CHANG, 'AC2 prefix, top 3');
    const counts = seen.announcements.filter((a) => a.id === 'places');
    if (counts.length !== 1) failures.push(`the result list made ${counts.length} announcements after one commit, not one: ${show(seen.announcements)}`);
    for (const a of counts) {
      if (intsOf(a.text)[0] !== 3) failures.push(`the result list announces ${JSON.stringify(a.text)}, not a count of 3`);
      if (a.live !== 'polite') failures.push(`the result list's announcement is live ${show(a.live)}, not polite`);
    }
    const cut = keysNamed(PREFIX_CHANG.slice(3)).map((k) => `places#${k}`);
    const named = [...seen.tree.map((n) => String(n['id'] ?? '')), ...seen.announcements.map((a) => a.id)].filter((id) => cut.includes(id));
    if (named.length) failures.push(`the screen reader names rows past top: ${named.join(', ')}`);
    none(failures, 'AC2 top 3');
  }, TIMEOUT);

  it(`${AC[2]} a planted ranking that sorts by name alone fails, naming the query and its order`, () => {
    expect(PREFIX_CHANG_BY_NAME, 'the fixture\'s name order differs from its ranking').not.toEqual(PREFIX_CHANG);
    failsNaming(rankFailures(typeChang({ mode: 'prefix' }, 'AC2 prefix', 'rank_by_name').ranked, PREFIX_CHANG, 'AC2 prefix'), [/the query "chang"/, /Changzhou/], 'AC2 planted rank_by_name');
  }, TIMEOUT);
});

import { describe, expect, it } from 'vitest';
import { AC, SLOW, checkRefusal, docId, failsNaming, geometryCall, namesField, namesPoint, none, runShow, scenario, sceneDoc, show, useDir, useShow, type Issue, type ShowPlanted } from './helpers.ts';
import { BAD_PROFILES, TEN } from './fixtures.ts';

const bin = useShow();
const dir = useDir();

function refusalProblems(planted?: ShowPlanted): string[] {
  const docs = BAD_PROFILES.map((_, k) => docId(10 + k));
  const calls = BAD_PROFILES.flatMap((b, k) => [show(docs[k]!, sceneDoc(b.what, { [b.id]: b.item })), geometryCall(docs[k]!, [b.id])]);
  const replies = runShow(bin(), scenario(dir(), docs, calls, planted));
  return BAD_PROFILES.flatMap((b, k) => {
    const label = [...b.names.points.map((p) => `point ${p}`), ...b.names.fields.map((f) => `field ${f}`)].join(' or ');
    const names = (i: Issue): boolean => b.names.points.some((p) => namesPoint(i, p)) || b.names.fields.some((f) => namesField(i, f));
    return checkRefusal(dir(), replies[2 * k]!, replies[2 * k + 1]!, b.id, b.what, 'bevel.profile', names, label);
  });
}

describe(`${AC[2]} a profile is checked before it builds`, () => {
  it(`${AC[2]} a lopsided profile, one outside the square, one with a wrong first point, one of 10 points and one beside segments are each refused with bevel.profile naming the item and the first bad point or field, with 0 builds`, () => {
    expect(TEN.length, 'the long profile has 10 points').toBe(10);
    expect(TEN.every(([u, v], k) => Math.abs(u - TEN[9 - k]![1]) <= 1e-12 && Math.abs(v - TEN[9 - k]![0]) <= 1e-12 && u >= 0 && u <= 1 && v >= 0 && v <= 1), 'the long profile is otherwise valid: in the square and the same from both ends').toBe(true);
    none(refusalProblems(), 'the refused profiles');
  }, SLOW);

  it(`${AC[2]} the planted bevel_profile_unchecked (a check that accepts them) builds the first one and fails`, () => {
    failsNaming(refusalProblems('bevel_profile_unchecked'), ['profile_lopsided: the profile [[1, 0], [0.5, 0.2], [0, 1]], not the same from both ends is presented, not refused at check', 'profile_lopsided: the geometry call after it'], 'the planted bevel_profile_unchecked');
  }, SLOW);
});

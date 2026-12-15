import { describe, expect, it } from 'vitest';
import {
  CRITERIA, ISSUE_FIELDS, SLIDE_STEPS, TIMEOUT, activeEdgesCall, ask, bakeCall, edgeFailures, expectedEdges, flatFloor, linuxReply,
  meshShape, none, onWasm32, prebuild, shapesOf, shuffledAndRotated, slideWorld, stepHashesOf, writeLinuxJob, type JsonObject, type ShapeEdges,
} from './helpers.ts';

prebuild();

const SEED = 4037;
const worlds = (): { name: string; world: JsonObject }[] => [
  { name: 'floor', world: slideWorld(meshShape(flatFloor(), ISSUE_FIELDS), 'cube', false) },
  { name: 'floor-shuffled', world: slideWorld(meshShape(shuffledAndRotated(flatFloor(), SEED), ISSUE_FIELDS), 'cube', false) },
];

interface Answer { hash: string; edges: unknown; flags: ShapeEdges; stepHashes: string[] }
function answersOf(replies: JsonObject[], where: string): Answer[] {
  return worlds().map((w, i) => {
    const flags = shapesOf(replies[2 * i], `active_edges on ${w.name} (${where})`)['floor'];
    expect(flags, `active_edges on ${w.name} (${where}) answers the floor shape`).toBeDefined();
    return { hash: flags!.hash, edges: flags!.raw, flags: flags!, stepHashes: stepHashesOf(replies[2 * i + 1], SLIDE_STEPS, `the cube's slide on ${w.name} (${where})`) };
  });
}
const callsOf = (): JsonObject[] => worlds().flatMap((w) => [activeEdgesCall(w.world), bakeCall(w.world)]);

let arm64: Answer[] | undefined;
function here(): Answer[] {
  if (!arm64) arm64 = answersOf(ask(callsOf()), 'this Mac');
  return arm64;
}

describe(`${CRITERIA[3]} shuffled triangle order and rotated indices give the same flags, hashes and behavior on arm64, x86_64 and wasm32`, () => {
  it(`${CRITERIA[3]} on arm64 the shuffled, rotated 20-triangle floor gives the original's edges, flag hash and every step hash of a sliding cube`, () => {
    const [original, shuffled] = here();
    none(edgeFailures(shuffled!.flags, expectedEdges(flatFloor()), 'the shuffled floor'), 'the shuffled floor\'s edges');
    expect(shuffled!.edges, 'the shuffled, rotated floor lists the original\'s edges').toEqual(original!.edges);
    expect(shuffled!.hash, 'the shuffled, rotated floor hashes as the original').toBe(original!.hash);
    const k = original!.stepHashes.findIndex((h, i) => shuffled!.stepHashes[i] !== h);
    expect(k, `the cube's slide on the shuffled floor first differs after ${k} steps`).toBe(-1);
  }, TIMEOUT);

  it(`${CRITERIA[3]} on wasm32 both floors give arm64's flag hash and every step hash`, () => {
    const mine = here();
    const web = answersOf(onWasm32(callsOf()), 'wasm32');
    expect(web.map((a) => a.hash), 'wasm32 hashes the flags as arm64 does').toEqual(mine.map((a) => a.hash));
    web.forEach((a, i) => {
      const k = mine[i]!.stepHashes.findIndex((h, j) => a.stepHashes[j] !== h);
      expect(k, `${worlds()[i]!.name} on wasm32 first differs from arm64 after ${k} steps`).toBe(-1);
    });
  }, TIMEOUT);

  it(`${CRITERIA[3]} on Linux x86_64 both floors give arm64's flag hash and every step hash; BLOCKED without an x86_64 run`, () => {
    const mine = here();
    worlds().forEach((w) => { writeLinuxJob(`${w.name}.active_edges`, activeEdgesCall(w.world)); writeLinuxJob(`${w.name}.bake`, bakeCall(w.world)); });
    const theirs = answersOf(worlds().flatMap((w) => [linuxReply(`${w.name}.active_edges`), linuxReply(`${w.name}.bake`)]), 'Linux x86_64');
    expect(theirs.map((a) => a.hash), 'Linux x86_64 hashes the flags as arm64 does').toEqual(mine.map((a) => a.hash));
    theirs.forEach((a, i) => {
      const k = mine[i]!.stepHashes.findIndex((h, j) => a.stepHashes[j] !== h);
      expect(k, `${worlds()[i]!.name} on Linux x86_64 first differs from arm64 after ${k} steps`).toBe(-1);
    });
  }, TIMEOUT);
});

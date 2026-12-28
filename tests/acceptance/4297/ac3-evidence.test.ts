import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { WAY_OUT } from './maze.ts';
import { AC, TIMEOUT, frameBot, isKept, macOnly, openHub, pictureIn, playtest, sha256, textsNamed, told, type Hub, type Obj, type Result } from './helpers.ts';
import { parsed } from './stand-in.ts';

const HASH = /\b[0-9a-f]{64}\b/g;
const ONE_HASH = /^[0-9a-f]{64}$/;
const MACHINE_KEY = /fingerprint|machine/i;
const read = (command: string, ...args: string[]): string => spawnSync(command, args, { encoding: 'utf8' }).stdout.trim();
const thisMac = (): string[] => [read('/usr/bin/sw_vers', '-buildVersion'), read('/usr/sbin/sysctl', '-n', 'machdep.cpu.brand_string')];

interface Held { place: string; hash: string; beside: unknown[] }
function heldIn(tree: unknown, place: string, beside: unknown[] = []): Held[] {
  if (typeof tree === 'string') return [...tree.matchAll(HASH)].map(([hash]) => ({ place, hash, beside: [...beside, tree] }));
  if (tree === null || typeof tree !== 'object') return [];
  return Object.entries(tree).flatMap(([key, value]) => {
    const keyed = ONE_HASH.test(key);
    const under = [...beside, tree];
    return [...(keyed ? [{ place: `${place}{}`, hash: key, beside: [...under, value] }] : []), ...heldIn(value, /^\d+$/.test(key) ? `${place}[]` : `${place}.${keyed ? '{}' : key}`, under)];
  });
}
const isObject = (v: unknown): v is Obj => v !== null && typeof v === 'object' && !Array.isArray(v);
const namesMac = (v: unknown): boolean => thisMac().some((name) => name && JSON.stringify(v).includes(name));
const isFingerprint = (beside: unknown): boolean => (isObject(beside)
  ? Object.entries(beside).some(([key, v]) => (MACHINE_KEY.test(key) && Boolean(v)) || ((isObject(v) || typeof v === 'string') && namesMac(v)))
  : typeof beside === 'string' && namesMac(beside));

function problemsOf(trees: Obj, shown: string[]): string[] {
  const places = new Map<string, Held[]>();
  for (const h of Object.entries(trees).flatMap(([place, tree]) => heldIn(tree, place.split(' ')[0]!))) places.set(h.place, [...(places.get(h.place) ?? []), h]);
  const all = [...places.values()].flat().map((h) => h.hash);
  const missing = shown.filter((hash) => !all.includes(hash));
  if (missing.length) return missing.map((hash) => `the frame ${hash} is nowhere in the evidence`);
  const lists = [...places.values()].filter((list) => String(list.map((h) => h.hash).sort()) === String([...shown].sort()));
  if (!lists.length) return [`no list holds the ${shown.length} frames shown and no other: ${[...places].map(([place, list]) => `${place} ${list.length}`).join(', ')}`];
  const unmarked = lists.map((list) => list.filter((h) => !h.beside.some(isFingerprint)).map((h) => `the frame ${h.hash} stands beside no fingerprint`));
  return unmarked.find((list) => !list.length) ?? unmarked[0]!;
}

const treesOf = (hub: Hub, result: Result): Obj => ({ result, ...Object.fromEntries(textsNamed(hub, result).map(({ sha, text }) => [`file ${sha}`, parsed(text) ?? text])) });
const withoutFingerprint = (tree: unknown): unknown => {
  if (Array.isArray(tree)) return tree.map(withoutFingerprint);
  if (isObject(tree)) return Object.fromEntries(Object.entries(tree).filter(([key]) => !MACHINE_KEY.test(key)).map(([key, v]) => [key, withoutFingerprint(v)]));
  return typeof tree === 'string' && namesMac(tree) ? (tree.match(HASH) ?? []).join(' ') : tree;
};

let played: Promise<{ hub: Hub; trees: Obj; shown: string[]; words: string }> | undefined;
const playedOnce = () => (played ??= (async () => {
  const hub = await openHub();
  const { result, requests } = await hub.check(playtest([frameBot()]));
  return { hub, trees: treesOf(hub, result), shown: requests.map((request, i) => sha256(pictureIn(request, `request ${i}`))), words: told(result) };
})());

describe(`${AC[3]} the frames a bot was shown`, () => {
  it(`${AC[3]} each is kept by hash beside its machine's fingerprint, one for each ask`, async () => {
    macOnly();
    const { hub, trees, shown, words } = await playedOnce();
    expect(new Set(shown).size, `the walker moves between asks, so each ask shows another frame: ${words}`).toBe(WAY_OUT.length);
    expect(shown.length, 'one ask for each move').toBe(WAY_OUT.length);
    expect(problemsOf(trees, shown), 'the evidence').toEqual([]);
    expect(shown.filter((hash) => !isKept(hub, hash)), 'frames whose bytes are not kept').toEqual([]);
    expect(hub.refused, 'no other call').toEqual([]);
  }, TIMEOUT);

  it(`${AC[3]} twin: evidence that lacks a frame, holds one more than the asks or lacks the fingerprint fails, naming the frame`, async () => {
    macOnly();
    const { trees, shown } = await playedOnce();
    const last = shown.at(-1)!;
    const lacking = JSON.parse(JSON.stringify(trees).replaceAll(last, '0'.repeat(64))) as Obj;
    expect(problemsOf(lacking, shown), 'a frame shown and not kept').toEqual([`the frame ${last} is nowhere in the evidence`]);
    expect(problemsOf(trees, shown.slice(0, -1)).join(), 'a frame kept and never shown').toMatch(/^no list holds the 4 frames shown and no other/);
    expect(problemsOf(withoutFingerprint(trees) as Obj, shown).map((problem) => problem.match(HASH)?.[0]).sort(), 'no fingerprint').toEqual([...shown].sort());
  }, TIMEOUT);
});

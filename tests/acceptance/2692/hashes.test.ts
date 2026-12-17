import { describe, expect, it } from 'vitest';
import { HISTORY_OFF, HISTORY_ON, STILL_SIZE, look, orbitDoc, stillDoc, view3dCall, writeJson } from '../173/helpers.ts';
import { SCENES, framesCall } from '../377/helpers.ts';
import { SKIPS_CASCADES, arr, notOnMetal, obj, onMac, runCalls, useOut, useSides, type JsonObject } from './helpers.ts';

const bin = useSides({ release: false }, ['head', 'base'], onMac);
const out = useOut();
const ORBIT_SIZE: [number, number] = [320, 180];
const FRAMES = 12;

function suiteCalls(dir: string): { name: string; call: JsonObject }[] {
  const still = writeJson(dir, 'still', stillDoc());
  const orbit = writeJson(dir, 'orbit', orbitDoc(ORBIT_SIZE));
  const view = (doc: string, size: [number, number], history: JsonObject): JsonObject =>
    view3dCall({ doc, look: look({ history }), size, fps: 30, frames: FRAMES, capture: 'every', targets: ['final'] });
  return [
    { name: '173 still, history on', call: view(still, STILL_SIZE, HISTORY_ON) },
    { name: '173 orbit, history on', call: view(orbit, ORBIT_SIZE, HISTORY_ON) },
    { name: '173 orbit, history off', call: view(orbit, ORBIT_SIZE, HISTORY_OFF) },
    { name: '377 surface handoff', call: framesCall({ scene: SCENES.handoff, count: FRAMES }) },
    { name: '377 encode layers', call: framesCall({ scene: SCENES.encode, count: FRAMES }) },
  ];
}

function frameHashes(replies: JsonObject[], names: string[]): Map<string, string | null> {
  const hashes = new Map<string, string | null>();
  replies.forEach((reply, i) => {
    expect(reply['code'], `${names[i]} is answered: ${JSON.stringify(reply).slice(0, 1500)}`).toBeUndefined();
    const frames = arr(reply['frames'], `${names[i]}: frames`).map((f, k) => obj(f, `${names[i]}: frames[${k}]`));
    expect(frames.length, `${names[i]} draws frames`).toBeGreaterThan(0);
    for (const f of frames) {
      const hash = f['final'] ?? f['pixel_hash'] ?? null;
      hashes.set(`${names[i]}, frame ${JSON.stringify(f['frame'])}`, typeof hash === 'string' ? hash : null);
    }
  });
  return hashes;
}

function differences(base: Map<string, string | null>, other: Map<string, string | null>): string[] {
  const keys = [...new Set([...base.keys(), ...other.keys()])];
  return keys.filter((k) => base.get(k) === undefined || base.get(k) === null || base.get(k) !== other.get(k))
    .map((k) => `${k}: merge base ${JSON.stringify(base.get(k) ?? 'missing')}, this build ${JSON.stringify(other.get(k) ?? 'missing')}`);
}

function hashesOn(side: 'head' | 'base', planted?: string): Map<string, string | null> | string {
  const dir = out();
  const calls = suiteCalls(dir);
  const r = runCalls(bin(side), dir, calls.map((c) => c.call), planted ? { planted } : {});
  if ('skip' in r) return r.skip;
  return frameHashes(r.replies, calls.map((c) => c.name));
}

describe('#2692 the live view draws every pixel it drew on the merge base', () => {
  it('every frame of the live view suites under tests/acceptance/377 and tests/acceptance/173 hashes the same as on the merge base', (ctx) => {
    if (!onMac()) return ctx.skip(notOnMetal());
    const base = hashesOn('base');
    if (typeof base === 'string') return ctx.skip(base);
    const head = hashesOn('head');
    if (typeof head === 'string') return ctx.skip(head);
    expect(differences(base, head), 'every frame hashes as on the merge base').toEqual([]);
  }, 3_600_000);

  it('a planted view that also skips the cascades prepare it records fails, naming the frame', (ctx) => {
    if (!onMac()) return ctx.skip(notOnMetal());
    const base = hashesOn('base');
    if (typeof base === 'string') return ctx.skip(base);
    const planted = hashesOn('head', SKIPS_CASCADES);
    if (typeof planted === 'string') return ctx.skip(planted);
    const found = differences(base, planted);
    expect(found.length, `--planted ${SKIPS_CASCADES} draws a frame the merge base does not`).toBeGreaterThan(0);
    expect(found[0], 'the difference names the frame').toMatch(/173 (still|orbit).*, frame \d+:/);
  }, 3_600_000);
});

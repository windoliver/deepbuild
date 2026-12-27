import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { docId, frameOf, framesOf, plainLook, putEvidence, runGpu, runShow } from '../526-redraft-b/helpers.ts';
import { isObject, sha256, shown, str, tilde, type JsonObject, type JsonValue } from '../526/gpu/helpers.ts';
import { BENT_FRAME, FPS, PROXY_BAND, SIZE, STRAIGHT_FRAME, agentDocument, documentWithout, sessionDocument, type Bending } from './fixtures.ts';

export { failsNaming, none, requireMetal, useBin, useDir } from '../526/gpu/helpers.ts';

export const AC4 = 'AC4 #289.a74354c1';
export const TIMEOUT = 7_200_000;
export const PLANT = 'admits_posed_proxy';

const pathOfBand = (item: string): string => `items/${item}/lod`;
const startsAtBand = (path: JsonValue | undefined, item: string): boolean => typeof path === 'string' && (path === pathOfBand(item) || path.startsWith(`${pathOfBand(item)}/`));
const told = (reply: JsonObject): string => tilde(shown(reply)).slice(0, 600);

const FRAMES = [STRAIGHT_FRAME, BENT_FRAME];
type View = (name: string, document: JsonObject) => JsonObject[];
function viewer(bin: string, out: string, assets: Record<string, string>, planted?: string): View {
  return (name, document) => {
    const doc = join(out, `${name}.json`);
    writeFileSync(doc, JSON.stringify(document));
    return runGpu(bin, out, FRAMES.map((from) => ({ call: 'view3d', doc, look: plainLook(), size: SIZE, fps: FPS, from, frames: 1, lod: true, assets })), planted);
  };
}
const hashesOf = (replies: JsonObject[], what: string): string[] =>
  replies.map((r, i) => str(frameOf(framesOf(r, what), FRAMES[i]!, what)['pixel_hash'], `${what}: frame ${FRAMES[i]}'s pixel_hash`));

export function drawnBandProblems(bin: string, out: string, b: Bending, planted?: string): string[] {
  const sha = sha256(b.glb); const path = join(out, `${b.item}.glb`);
  writeFileSync(path, b.glb);
  const view = viewer(bin, out, { [sha]: path }, planted);
  const [nothing] = hashesOf(view(`${b.item}-absent`, documentWithout(b.item)), 'the scene without the item');
  const [straight, bent] = hashesOf(view(`${b.item}-plain`, sessionDocument(b.item, sha, null)), `${b.what} without the band`);
  expect(straight, `${b.what} without the band is drawn`).not.toBe(nothing);
  expect(bent, `${b.what} without the band draws another frame bent than straight`).not.toBe(straight);

  const banded = view(`${b.item}-banded`, sessionDocument(b.item, sha, PROXY_BAND));
  if (banded.every((r) => startsAtBand(r['reason'], b.item))) return [];
  const refused = banded.find((r) => r['code'] !== undefined);
  if (refused) return [`${b.item}: view3d refuses the proxy band without a reason that starts ${pathOfBand(b.item)}: ${told(refused)}`];
  const [proxyStraight, proxyBent] = hashesOf(banded, `${b.what} with the band`);
  expect(proxyStraight, `${b.what} with the band is drawn`).not.toBe(nothing);
  return [`${b.item}: view3d admits the proxy band and ${proxyStraight === proxyBent ? "draws a posed proxy that doesn't bend: one frame straight and bent" : 'draws the item bending'}`];
}

const SESSION = 'sess-alpha';
export function shownBandProblems(bin: string, out: string, b: Bending): string[] {
  const evidence = join(out, `${b.item}-evidence`);
  const sha = putEvidence(evidence, b.glb);
  const [without, banded] = [null, PROXY_BAND].map((lod, i) => {
    const doc = docId(i + 1);
    const [reply] = runShow(bin, {
      evidence, sessions: { [SESSION]: { thread: 'thread-alpha', name: 'Claude Code: the loop', process: { pid: 4100, start: 1_000 } } },
      processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 4100, ppid: 1, start: 1_000 }], panels: { main: { rect: [0, 0, 1280, 720] } }, docs: { [doc]: { panel: 'main' } },
      calls: [{ call: 'deep_show', session: SESSION, doc, document: agentDocument(b.item, sha, lod), include: ['issues'] }],
    });
    return reply!;
  });
  expect(without!['outcome'], `${b.what} without the band is presented: ${told(without!)}`).toBe('presented');
  if (banded!['outcome'] === 'presented') return [`${b.item}: deep_show presents the item with the proxy band`];
  const issues = Array.isArray(banded!['issues']) ? banded!['issues'].filter(isObject) : [];
  return issues.some((i) => startsAtBand(i['path'], b.item)) ? [] : [`${b.item}: deep_show refuses the proxy band without an issue whose path starts ${pathOfBand(b.item)}: ${told(banded!)}`];
}

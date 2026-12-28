import { expect } from 'vitest';
import { DOC, arr, handleOf, logicCall, obj, presented, putEvidence, runShow, scenario, sceneDoc, show, showCall, showSteps, type JsonObject, type JsonValue, type LogicItem } from '../213/helpers.ts';
import { probeHandles } from '../213/fixtures.ts';
import { box, world } from '../2009/helpers.ts';
import type { Program } from '../190/helpers.ts';
import { FUEL, behave, type Link } from './helpers.ts';
import { MEMORY_MIB, type Writes } from './programs.ts';
import type { Box } from './sight.ts';

export const WORLD = 'level';
export const CAST = 'physics.cast@1';
const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #1805 acceptance tests.' };

export function boxWorld(boxes: Box[]): JsonObject {
  const shapes: JsonObject = {};
  const bodies: JsonObject = {};
  for (const b of boxes) {
    shapes[b.id] = box(b.half);
    bodies[b.id] = { kind: 'static', shapes: [{ shape: b.id }], pose: { pos: [...b.pos], rot: [...b.rot] } };
  }
  return world({ capacity: { bodies: 64, shapes: 64, joints: 0, contacts: 256, particles: 0 }, shapes, bodies });
}
export const FAR_POST: Box = { id: 'post', half: [0.5, 0.5, 0.5], pos: [0, -50, 0], rot: [0, 0, 0, 1] };

export interface ShowItem { program: Program; writes: Writes; links: Link[]; cap: number; assets?: Buffer[] }
const SPAN = '40s';

function sceneOf(evidence: string, title: string, w: JsonObject, logic: Record<string, LogicItem>, extraAssets: Record<string, string>): JsonObject {
  const doc = sceneDoc(evidence, { title, span: SPAN, worlds: { [WORLD]: w }, logic });
  const assets = obj(doc['assets'], 'the scene\'s assets');
  for (const [key, sha] of Object.entries(extraAssets)) assets[key] = { sha256: sha, license: LICENSE };
  return doc;
}

export function worldHandle(bin: string, evidence: string, w: JsonObject): number {
  const h = probeHandles(bin, evidence, (logic) => sceneOf(evidence, 'Handle probe', w, logic, {}), 'the behaviour scene');
  return handleOf(h, WORLD, null, 'the behaviour scene');
}

export function showDoc(evidence: string, title: string, w: JsonObject, items: Record<string, ShowItem>): JsonObject {
  const b = behave();
  const logic: Record<string, LogicItem> = {};
  const extra: Record<string, string> = {};
  for (const [id, it] of Object.entries(items)) {
    for (const l of it.links) putEvidence(evidence, Buffer.from(b.assets[l.asset]!, 'base64'));
    const shas = (it.assets ?? []).map((bytes, i) => { const sha = putEvidence(evidence, bytes); extra[`${id}_asset_${i}`] = sha; return sha; });
    logic[id] = {
      program: it.program,
      params: {
        writes: it.writes as unknown as JsonObject, links: it.links as unknown as JsonValue, budget: { fuel: FUEL, memory: MEMORY_MIB },
        services: { [CAST]: { max_per_step: it.cap } }, ...(shas.length ? { assets: shas } : {}),
      },
    };
  }
  return sceneOf(evidence, title, w, logic, extra);
}

export interface Ran { steps: JsonObject[]; traps: JsonObject[] }
export function runLogic(bin: string, evidence: string, doc: JsonObject, steps: number, what: string, allowTraps = false): Ran {
  const d = DOC(1805);
  const [shown, ran] = runShow(bin, scenario(evidence, [d], [showCall(d, doc), logicCall(d, steps)]), what);
  presented(shown, what);
  const traps = arr(ran!['traps'] ?? [], `${what}: traps`).map((t, i) => obj(t, `${what}: traps[${i}]`));
  if (!allowTraps) expect(traps, `${what}: no trap: ${show(traps as never)}`).toEqual([]);
  return { steps: showSteps(ran, steps, what), traps };
}
export function column(r: Ran, path: string): number[][] {
  return r.steps.map((s) => {
    const v = obj(s['arrays'], `step ${String(s['step'])}'s arrays`)[path];
    expect(Array.isArray(v), `step ${String(s['step'])} holds ${path}`).toBe(true);
    return (v as JsonValue[]).flat(3).map(Number);
  });
}

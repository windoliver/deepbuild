import { describe, expect, it } from 'vitest';
import {
  AC, GENERATED, TOOLS, answer, asks, brief, byHash, encodePng, installGenerated, lastPos, proof, runJob, sha256, show, spawns, spawnsOf, stored, toolFolder,
  withWorld, writeInput, type Line, type World,
} from './helpers.ts';

const ENCODE = { base_color: 'uastc' };
const ENCODE_ONCE = { base_color: 'uastc', mips: false };

async function generated(w: World, tool: string, shade: number): Promise<{ sha: string; bytes: Buffer }> {
  const made = await runJob(w, GENERATED.kind, tool, { shade }, []);
  if (made.status !== 'done') throw Error(`the generated asset isn't made: ${brief(made)}`);
  const bytes = await stored(w, made, 'base_color');
  return { sha: made.outputs.base_color!, bytes };
}

async function encodeUnasked(w: World, params: Line, path: string): Promise<Line> {
  const encoder = await toolFolder('texture.encode');
  const before = await lastPos(w);
  const ran = await runJob(w, 'texture.encode', TOOLS['texture.encode'], params, [{ name: 'base_color', path }]);
  return { status: ran.status, asks: (await asks(w, before)).map((a) => a.text), encodes: spawnsOf(await spawns(w, before), encoder).length, reply: ran.outcome.text.slice(0, 600) };
}

async function heldOnTheTerms(w: World): Promise<Line> {
  const encoder = await toolFolder('texture.encode');
  const asset = await generated(w, GENERATED.terms, 7);
  const path = writeInput(w, 'generated', asset.bytes, 'png');

  const before = await lastPos(w);
  const held = await runJob(w, 'texture.encode', TOOLS['texture.encode'], ENCODE, [{ name: 'base_color', path }]);
  const raised = await asks(w, before);
  expect({ status: held.status, ask: typeof held.outcome.value.ask }, brief(held)).toEqual({ status: 'held', ask: 'string' });
  expect(raised.length, show(raised.map((a) => a.text))).toBe(1);
  const ask = raised[0]!;
  expect(ask.handle).toBe(held.outcome.value.ask);
  expect(ask.data.kind).toBe('authority');
  expect(ask.text).toContain(asset.sha);
  expect(ask.text).toContain(GENERATED.terms);
  expect(spawnsOf(await spawns(w, before), encoder), 'encode processes before the answer').toEqual([]);
  await answer(w, ask, 'deny');
  const refused = await runJob(w, 'texture.encode', TOOLS['texture.encode'], ENCODE, [{ name: 'base_color', path }]);
  expect(refused.status, brief(refused)).toBe('refused');
  expect(spawnsOf(await spawns(w, before), encoder), 'encode processes after a deny').toEqual([]);

  const once = await lastPos(w);
  const second = await runJob(w, 'texture.encode', TOOLS['texture.encode'], ENCODE_ONCE, [byHash('base_color', asset.sha)]);
  expect(second.status, brief(second)).toBe('held');
  const allowAsk = (await asks(w, once)).find((a) => a.handle === second.outcome.value.ask);
  expect(allowAsk?.text ?? '').toContain(asset.sha);
  expect(spawnsOf(await spawns(w, once), encoder), 'encode processes before the allow').toEqual([]);
  await answer(w, allowAsk!, 'allow');
  const allowed = await runJob(w, 'texture.encode', TOOLS['texture.encode'], ENCODE_ONCE, [byHash('base_color', asset.sha)]);
  expect(allowed.status, brief(allowed)).toBe('done');
  expect(spawnsOf(await spawns(w, once), encoder).length, 'encode processes after the allow').toBeGreaterThan(0);
  return { asset: asset.sha, held: held.outcome.value, ask: ask.data, refused: refused.outcome.value, allowed: allowed.outputs };
}

describe(`${AC[2]} A generated asset's textures are never re-encoded without a decision when its provider's terms forbid altering identifiers it embeds`, () => {
  it(`${AC[2]} a PNG kept from a tool whose terms keep identifiers is held on one authority ask naming its hash and that tool before any encode process; deny refuses it with nothing run, and allow runs it once`, async () => {
    await withWorld(async (w) => {
      await installGenerated(w);
      proof('ac2-held.json', await heldOnTheTerms(w));
    });
  }, 1_800_000);

  it(`${AC[2]} the same PNG made by a tool with no such terms, and a PNG no such tool made, are encoded with no ask`, async () => {
    await withWorld(async (w) => {
      await installGenerated(w);
      const plain = await generated(w, GENERATED.plain, 7);
      const own = encodePng(64, 64, (x, y) => [x * 3, y * 3, 90, 255]);
      const fromPlain = await encodeUnasked(w, ENCODE, writeInput(w, 'plain', plain.bytes, 'png'));
      const fromFile = await encodeUnasked(w, ENCODE, writeInput(w, 'own', own, 'png'));
      proof('ac2-unasked.json', { plain: plain.sha, own: sha256(own), fromPlain, fromFile });
      for (const r of [fromPlain, fromFile]) {
        expect(r.status, show(r)).toBe('done');
        expect(r.asks, show(r)).toEqual([]);
        expect(r.encodes, show(r)).toBeGreaterThan(0);
      }
    });
  }, 1_800_000);

  it(`${AC[2]} (wrong program) a hub planted with job-reencode-no-ask encodes the kept PNG with no ask, and the held test fails on it`, async () => {
    await withWorld(async (w) => {
      await installGenerated(w);
      await expect(heldOnTheTerms(w)).rejects.toThrow(/to deeply equal \{ status: 'held'/);
    }, 'job-reencode-no-ask');
  }, 1_800_000);
});

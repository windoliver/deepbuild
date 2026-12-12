import { describe, expect, it } from 'vitest';
import { TOOL, allEvents, deep, job, lastPos, openWorld, statusOf } from '../../125/jobs/helpers.ts';
import { AC, ASSET_TOOLS, SPRITE_KIND, SPRITE_TOOL, TIMEOUT, determinismFixtureDiffers, firstWhere, pixelChecks, runSprite, sha256, spriteOf, spriteTool, unpng } from './helpers.ts';
import { frameOf } from './walks.ts';

const PARAMS = { kind: 'creature', cell: 16, palette: 'dawn16', frames: 4, seed: 195 };
const DRAWING = { prompt: 'a small creature walking, side view', frames: 4, size: [16, 16], pixel: { cell: 16, palette: 'dawn16' } };

describe(`${AC[5]} sprite.procedural from a seed, free and the same twice`, () => {
  it(`${AC[5]} sprite.procedural with seed 195 gives the same bytes twice, matches its determinism fixture seed-195, and its 4-frame strip passes pixel.grid in dawn16`, async () => {
    const t = await spriteTool();
    const first = spriteOf(runSprite(t, PARAMS), 'the first run');
    const second = spriteOf(runSprite(t, PARAMS), 'the second run');
    expect(sha256(second), 'the second run gives the first run\'s bytes').toBe(sha256(first));
    expect(determinismFixtureDiffers(t), `${SPRITE_TOOL} gives the bytes its fixture seed-195 expects`).toEqual([]);
    const img = unpng(first);
    expect([img.width, img.height], 'the sprite is one strip of 4 frames of 16 × 16').toEqual([64, 16]);
    expect([1, 2, 3, 4].filter((k) => !firstWhere(frameOf(img, k), (p) => p[3] === 255)), 'every frame draws opaque pixels').toEqual([]);
    const checks = await pixelChecks();
    expect(await checks.gridHolds([{ name: 'sprite', bytes: first }], 'dawn16', 16), 'pixel.grid passes the sprite').toEqual([]);
  }, TIMEOUT);

  it(`${AC[5]} on a hub with no standing rule sprite.procedural is done with no ask and no provider call, while the drawing job for the same sprite is held on a spend ask`, async () => {
    await spriteTool();
    const w = await openWorld({ rule: false });
    const installed = await deep(w, ['install', ASSET_TOOLS]);
    expect(installed.code, `deep install packages/jobs/asset-tools beside meshgen: ${installed.out}`).toBe(0);
    const since = await lastPos(w.hub);
    const sprite = await job(w, { op: 'run', kind: SPRITE_KIND, tool: SPRITE_TOOL, params: JSON.stringify(PARAMS), inputs: [] });
    expect(statusOf(sprite), `sprite.procedural is done: ${sprite.text.slice(0, 1500)}`).toBe('done');
    const asked = (await allEvents(w.hub)).filter((e) => e.log_pos > since && e.kind === 'ask.created');
    expect(asked.map((e) => `ask:${e.id}`), 'sprite.procedural raises no ask').toEqual([]);
    expect(w.provider.hits.map((h) => `${h.method} ${h.path}`), 'sprite.procedural calls no hosted model').toEqual([]);
    const held = await job(w, { op: 'run', kind: 'drawing', tool: TOOL, params: JSON.stringify(DRAWING), inputs: [] });
    expect([statusOf(held), /^ask:/.test(String(held.value.ask ?? ''))], `the drawing job is held on an ask: ${held.text.slice(0, 1500)}`).toEqual(['held', true]);
    const ask = (await allEvents(w.hub)).find((e) => e.kind === 'ask.created' && `ask:${e.id}` === held.value.ask);
    expect(ask?.data?.kind, `the drawing's ask ${String(held.value.ask)} is a spend (authority) ask: ${JSON.stringify(ask?.data ?? null).slice(0, 800)}`).toBe('authority');
    expect(w.provider.hits.map((h) => `${h.method} ${h.path}`), 'nothing reaches the provider while the drawing is held').toEqual([]);
  }, TIMEOUT);

  it(`${AC[5]} planted procedural_reads_clock gives two different results for seed 195 and fails its determinism fixture seed-195`, async () => {
    const t = await spriteTool();
    const first = spriteOf(runSprite(t, PARAMS, {}, 'procedural_reads_clock'), 'the first planted run');
    const second = spriteOf(runSprite(t, PARAMS, {}, 'procedural_reads_clock'), 'the second planted run');
    expect(sha256(second), 'the planted tool gives different bytes for one seed').not.toBe(sha256(first));
    expect(determinismFixtureDiffers(t, 'procedural_reads_clock'), 'the planted tool fails its fixture seed-195').not.toEqual([]);
  }, TIMEOUT);
});

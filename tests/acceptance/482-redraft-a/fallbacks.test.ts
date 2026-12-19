import { describe, expect, it } from 'vitest';
import {
  AC3, CARD_ITEM, EFFECTS_OFF, type Frame, type GpuPlanted, SKIN_ITEMS, cardDoc, failsNaming, framesOf, none, requireMetal, runGpu, shown, skinDoc,
  useDir, useGpu, view3dCall, writeJson,
} from './helpers.ts';

const bin = useGpu();
const dir = useDir();
const FRAMES = 3;
const SUBSURFACE_CODE = 'subsurface.fallback';
const HAIR_CODE = 'hair.fallback';

const lastHash = (frames: Frame[]): string => frames[frames.length - 1]!.pixelHash;

function reportsOf(frames: Frame[], code: string): { item: string; frame: number }[] {
  return frames.flatMap((f) => f.notices.filter((n) => n['code'] === code).map((n) => ({ item: typeof n['item'] === 'string' ? n['item'] : shown(n['item']), frame: f.frame })));
}

function reportedOnceEach(frames: Frame[], code: string, items: readonly string[], what: string): string[] {
  const rows = reportsOf(frames, code);
  const failures: string[] = [];
  for (const item of items) {
    const at = rows.filter((r) => r.item === item).map((r) => r.frame);
    if (at.length === 0) failures.push(`${what}: ${item}'s fallback is never reported as ${code} over ${frames.length} frames at the ${EFFECTS_OFF} rung; the frames' notices: ${shown(frames.map((f) => f.notices))}`);
    else if (at.length > 1) failures.push(`${what}: ${item}'s fallback is reported as ${code} ${at.length} times, in frames ${at.join(', ')}, not once`);
  }
  const strays = [...new Set(rows.filter((r) => !items.includes(r.item)).map((r) => r.item))];
  if (strays.length > 0) failures.push(`${what}: ${code} names ${strays.join(', ')}, not an item drawn with the lobe (${items.join(', ')})`);
  return failures;
}

function unreported(frames: Frame[], code: string, what: string): string[] {
  const rows = reportsOf(frames, code);
  return rows.length === 0 ? [] : [`${what}: with the ladder's effects on, where nothing falls back, ${code} is reported for ${rows.map((r) => `${r.item} in frame ${r.frame}`).join(', ')}`];
}

function fallbackFailures(planted?: GpuPlanted): string[] {
  const out = dir();
  const docs = {
    skin: writeJson(out, 'skin', skinDoc('skin', 'subsurface')),
    wrap: writeJson(out, 'wrap', skinDoc('wrap', 'wrap')),
    bareSkin: writeJson(out, 'bare-skin', skinDoc('bare-skin', 'none')),
    card: writeJson(out, 'card', cardDoc('card', 'hair')),
    anisotropic: writeJson(out, 'anisotropic', cardDoc('anisotropic', 'anisotropy')),
    bareCard: writeJson(out, 'bare-card', cardDoc('bare-card', 'none')),
  };
  const replies = runGpu(bin(), out, [
    view3dCall(docs.skin, FRAMES, EFFECTS_OFF),
    view3dCall(docs.wrap, FRAMES, EFFECTS_OFF),
    view3dCall(docs.bareSkin, FRAMES, EFFECTS_OFF),
    view3dCall(docs.skin, 1, null),
    view3dCall(docs.card, FRAMES, EFFECTS_OFF),
    view3dCall(docs.anisotropic, FRAMES, EFFECTS_OFF),
    view3dCall(docs.bareCard, FRAMES, EFFECTS_OFF),
    view3dCall(docs.card, 1, null),
  ], planted);
  const [skinOff, wrapOff, bareSkinOff, skinOn, cardOff, anisotropicOff, bareCardOff, cardOn] = [
    'the subsurface balls at effects_off', 'the wrap balls at effects_off', 'the balls with no lobe at effects_off', 'the subsurface balls at the base rung',
    'the hair card at effects_off', 'the anisotropic card at effects_off', 'the card with no lobe at effects_off', 'the hair card at the base rung',
  ].map((what, i) => framesOf(replies[i]!, what));
  expect(lastHash(wrapOff!), 'the fixture\'s wrap stand-in changes the balls in view').not.toBe(lastHash(bareSkinOff!));
  expect(lastHash(anisotropicOff!), 'the fixture\'s anisotropic highlight changes the card in view').not.toBe(lastHash(bareCardOff!));
  const failures: string[] = [];
  if (lastHash(skinOff!) !== lastHash(wrapOff!)) failures.push(`subsurface at the ${EFFECTS_OFF} rung: the balls draw ${lastHash(skinOff!)}, not as the same balls with wrap translucency of the lobe's color in its place (${lastHash(wrapOff!)})`);
  if (lastHash(cardOff!) !== lastHash(anisotropicOff!)) failures.push(`hair at the ${EFFECTS_OFF} rung: the card draws ${lastHash(cardOff!)}, not as the same card with its material's anisotropic highlight alone (${lastHash(anisotropicOff!)})`);
  failures.push(
    ...reportedOnceEach(skinOff!, SUBSURFACE_CODE, SKIN_ITEMS, 'subsurface'),
    ...reportedOnceEach(cardOff!, HAIR_CODE, [CARD_ITEM], 'hair'),
    ...unreported(skinOn!, SUBSURFACE_CODE, 'subsurface'),
    ...unreported(cardOn!, HAIR_CODE, 'hair'),
  );
  return failures;
}

describe(`${AC3} with the ladder's effects off, subsurface falls back to wrap and hair to the anisotropic highlight`, () => {
  it(`${AC3} at the effects_off rung two balls sharing a subsurface material draw as wrap translucency of the lobe's color and a hair card as its material's anisotropic highlight, each fallback reported once per item over three frames and never with effects on`, () => {
    requireMetal();
    none(fallbackFailures(), 'the subsurface and hair fallbacks at the effects_off rung');
  }, 1_800_000);

  it(`${AC3} a planted program that reports each fallback on every frame fails, naming each item reported more than once`, () => {
    requireMetal();
    failsNaming(fallbackFailures('lobe_fallback_reported_every_frame'), [...SKIN_ITEMS, CARD_ITEM, 'not once'], '--planted lobe_fallback_reported_every_frame');
  }, 1_800_000);
});

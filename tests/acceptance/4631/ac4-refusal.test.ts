import { describe, it } from 'vitest';
import { FLOOR, SCENE_PASSES, brief, coefficientsWith, costOfScene, failsNaming, isObject, none, sceneDoc, useDeepShow, useScratch } from './helpers.ts';

const deepShow = useDeepShow();
const scratch = useScratch();

function coreViewRefusalFailures(planted?: string): string[] {
  const costs = coefficientsWith(scratch(), 'heavy-fixed.json', Object.fromEntries(SCENE_PASSES.map((p) => [p, { ns_per_px: FLOOR, ns_per_pass: 400_000, bytes_per_px: 8 }])));
  const { shown } = costOfScene(deepShow(), costs, scratch(), sceneDoc([320, 240], { class: 'core_view' }), planted);
  const issues = Array.isArray(shown['issues']) ? shown['issues'] : [];
  const over = issues.find((i) => isObject(i) && i['code'] === 'over_budget');
  console.log(`AC4 outcome ${String(shown['outcome'])}; over_budget ${brief(over, 1500)}`);
  const out: string[] = [];
  if (shown['outcome'] !== 'refused') out.push(`the core view document whose four fixed parts come to 1.6 ms is ${String(shown['outcome'])}, not refused`);
  if (!isObject(over)) return [...out, `no over_budget issue: ${brief(issues, 1500)}`];
  const top = Array.isArray(over['ids']) ? over['ids'] : [];
  if (top.length > 3) out.push(`the refusal's top three lists ${top.length}`);
  if (!top.some((id) => typeof id === 'string' && (SCENE_PASSES as readonly string[]).includes(id))) out.push(`the refusal's top three ${brief(top)} names no pass of ${SCENE_PASSES.join(', ')}`);
  return out;
}

describe('AC4 a core view document whose fixed parts alone pass its GPU time is refused, naming a pass', () => {
  it('AC4 the core view scene whose four passes cost 0.4 ms each before their first pixel is refused, and its top three names a pass', () => {
    none(coreViewRefusalFailures(), 'the refusal of the core view scene');
  });

  it('AC4 a planted estimate that prices pixels alone presents the scene and fails', () => {
    failsNaming(coreViewRefusalFailures('prices_pixels_alone'), ['not refused'], 'the planted estimate that prices pixels alone');
  });
});

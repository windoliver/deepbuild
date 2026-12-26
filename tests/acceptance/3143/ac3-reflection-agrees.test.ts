import { describe, it } from 'vitest';
import { TIMEOUT, failsNaming, none, useDir, useGpu } from '../2773/helpers.ts';
import { paneAndGlowingDisk, type Disk, type Pane } from './fixtures.ts';
import { AC, agree, glowsOf, px, stretchOfTheRefraction, type Glow, type Planted } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const DISKS: Disk[] = ['behind_the_pane', 'mirrored_in_the_pane'];
const BRUSH = { strength: 0.5, rotation: 45 };

const degreesApart = (a: number, b: number): number => Math.abs(((a - b + 270) % 180) - 90);
const roundness = (pane: Pane, light: string, glow: Glow): string[] =>
  agree(0.05, glow.long, glow.short) ? [`pane (${pane}) has no long axis in its ${light}: ${px(glow.long)} by ${px(glow.short)}`] : [];
function axesThatDisagree(panes: Pane[], planted?: Planted): string[] {
  const out = dir();
  const glows = glowsOf(gpu(), out, panes.flatMap((pane) => DISKS.map((disk) => paneAndGlowingDisk(out, pane, BRUSH, disk))), planted);
  return panes.flatMap((pane, k) => {
    const [refracted, mirrored] = [glows[2 * k]!, glows[2 * k + 1]!];
    const apart = degreesApart(refracted.angle, mirrored.angle);
    return [
      ...roundness(pane, 'refracted glow', refracted), ...roundness(pane, 'highlight', mirrored),
      ...(apart <= 5 ? [] : [`pane (${pane}) has its highlight's long axis at ${mirrored.angle.toFixed(1)}° and its refracted glow's at ${refracted.angle.toFixed(1)}°, ${apart.toFixed(1)}° apart`]),
    ];
  });
}

describe(`${AC[3]} the highlight of a disk mirrored in a brushed pane, beside the glow of one behind it`, () => {
  it(`${AC[3]} the two long axes are within 5° of each other, through a thin wall and through a slab brushed at 45°`, () => {
    none(axesThatDisagree(['thin_wall', 'slab']), 'the panes in a final');
  }, TIMEOUT);

  it(`${AC[3]} a planted tracer that stretches only the refraction fails this, and one that stretches only the reflection fails the first criterion, each naming the pane`, () => {
    failsNaming(axesThatDisagree(['thin_wall'], 'final_stretches_refraction_only'), 'pane (thin_wall) has no long axis in its highlight', '--planted final_stretches_refraction_only');
    failsNaming(stretchOfTheRefraction(gpu(), dir(), 'final_stretches_reflection_only').failures, 'at strength 0.5 the pane spreads its glow', '--planted final_stretches_reflection_only');
  }, TIMEOUT);
});

import type { DriverLocator, Locator } from './journey.js';
import type { Box } from './png.js';

export type Rgba = [number, number, number, number];
export interface UsedFact { locator: DriverLocator; box: Box | null; reach: Box | null; count: number }
interface ControlFact { locator: Locator; name: string; box: Box; rects?: Box[] }
interface TextFact { locator: Locator; box: Box; text: string; name: string; clipped: boolean; ink: Rgba; fills: (Rgba | 'picture')[] }
export interface LayoutFacts { viewport: { width: number; height: number }; used: UsedFact[]; controls: ControlFact[]; texts: TextFact[] }

export type FindingKind = 'outside-viewport' | 'cut-off' | 'overlap' | 'no-name' | 'contrast';
export interface Finding { kind: FindingKind; locator: Locator; box: Box; with?: { locator: Locator; box: Box }; ratio?: number }

const CONTRAST_FLOOR = 4.5;

const within = (inner: Box, outer: Box): boolean => inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.width <= outer.x + outer.width && inner.y + inner.height <= outer.y + outer.height;
const overlaps = (a: Box, b: Box): boolean => Math.min(a.x + a.width, b.x + b.width) > Math.max(a.x, b.x) && Math.min(a.y + a.height, b.y + b.height) > Math.max(a.y, b.y);

const partsOf = (c: ControlFact): Box[] => (c.rects?.length ? c.rects : [c.box]);
const drawnOver = (a: ControlFact, b: ControlFact): boolean => partsOf(a).some((x) => partsOf(b).some((y) => overlaps(x, y)));
const nestedIn = (a: ControlFact, b: ControlFact): boolean => partsOf(b).some((r) => within(a.box, r));

const channel = (c: number): number => { const s = c / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const luminance = ([r, g, b]: Rgba): number => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
const over = (top: Rgba, below: Rgba): Rgba => {
  const a = top[3];
  return [top[0] * a + below[0] * (1 - a), top[1] * a + below[1] * (1 - a), top[2] * a + below[2] * (1 - a), 1];
};
export const contrastRatio = (ink: Rgba, fill: Rgba): number => {
  const [hi, lo] = [luminance(ink), luminance(fill)].sort((a, b) => b - a) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};
const WHITE: Rgba = [255, 255, 255, 1];

function fillBehind(fills: readonly (Rgba | 'picture')[]): Rgba | null {
  let fill = WHITE;
  for (const f of [...fills].reverse()) {
    if (f === 'picture') return null;
    fill = over(f, fill);
  }
  return fill;
}

const fromDriver = (l: DriverLocator): Locator => {
  const out: Locator = {};
  if (l.role !== undefined) out.role = l.role;
  if (l.name !== undefined) out.name = l.name;
  if (l.label !== undefined) out.label = l.label;
  if (l.testId !== undefined) out.testId = l.testId;
  if (l.container?.role !== undefined && l.container.name !== undefined) out.within = { role: l.container.role, name: l.container.name };
  return out;
};

export function findings(facts: LayoutFacts): Finding[] {
  const out: Finding[] = [];
  for (const u of facts.used) if (u.box && u.count === 1 && u.reach && !within(u.box, u.reach)) out.push({ kind: 'outside-viewport', locator: fromDriver(u.locator), box: u.box });
  for (const c of facts.controls) if (!c.name.trim()) out.push({ kind: 'no-name', locator: c.locator, box: c.box });
  facts.controls.forEach((a, i) => {
    for (const b of facts.controls.slice(i + 1)) {
      if (!drawnOver(a, b) || nestedIn(a, b) || nestedIn(b, a)) continue;
      out.push({ kind: 'overlap', locator: a.locator, box: a.box, with: { locator: b.locator, box: b.box } });
    }
  });
  for (const t of facts.texts) {
    if (t.clipped && !t.name.includes(t.text)) out.push({ kind: 'cut-off', locator: t.locator, box: t.box });
    const fill = fillBehind(t.fills);
    if (!fill) continue;
    const ratio = contrastRatio(over(t.ink, fill), fill);
    if (ratio < CONTRAST_FLOOR) out.push({ kind: 'contrast', locator: t.locator, box: t.box, ratio: Math.round(ratio * 10_000) / 10_000 });
  }
  return out;
}

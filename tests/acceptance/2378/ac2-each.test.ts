import { describe, expect, it } from 'vitest';
import { spritesHold } from '../../../packages/jobs/import/sprites/check.mjs';
import type { Node } from './compose.ts';
import { HALF_OPACITY, IMAGE_LAYERS, PROBES, SHADE_OPACITY, STACK, TAG, aseprite } from './fixtures.ts';
import { TIMEOUT, drawnProblems, fragmentDrawn, fragmentOf, frameImage, imported, namedIn, none, shown, type Fragment, type Json, type Ran } from './helpers.ts';

const GROUP_LAYERS = ['shade'];
const OPACITY: Record<string, number> = { base: 1, half: HALF_OPACITY / 255, 'shade/mul': SHADE_OPACITY / 255 };
const BLEND: Record<string, string> = { base: 'normal', half: 'normal', 'shade/mul': 'multiply' };

function drawOrder(nodes: Node[], opacity = 1): { name: string; opacity: number; blend: string; images: number }[] {
  return nodes.flatMap((n) => (n.kind === 'group'
    ? [{ name: n.name, opacity: opacity * n.opacity, blend: n.blend, images: n.children.filter((c) => c.kind === 'image').length }, ...drawOrder(n.children, opacity * n.opacity)]
    : []));
}
const layerGroups = (f: Fragment) => drawOrder(f.nodes).filter((g) => !GROUP_LAYERS.includes(g.name));

function groupProblems(f: Fragment): string[] {
  const out = [...f.problems];
  const order = layerGroups(f);
  if (order.map((g) => g.name).join() !== IMAGE_LAYERS.join()) out.push(`the fragment's layer groups draw ${order.map((g) => g.name).join(', ') || 'none'}, bottom to top, where the file's visible image layers are ${IMAGE_LAYERS.join(', ')}`);
  for (const g of order) {
    if (g.images !== 1) out.push(`the group ${g.name} holds ${g.images} flipbooks, where each layer's group holds its one`);
    const [o, b] = [OPACITY[g.name], BLEND[g.name]];
    if (o !== undefined && Math.abs(g.opacity - o) > 1 / 255) out.push(`the group ${g.name} draws at opacity ${g.opacity.toFixed(4)} with its groups', where the file gives ${o.toFixed(4)}`);
    if (b !== undefined && g.blend !== b) out.push(`the group ${g.name} blends by ${g.blend}, where the file gives ${b}`);
  }
  if (f.flipbooks.length !== IMAGE_LAYERS.length) out.push(`the fragment holds ${f.flipbooks.length} flipbooks (${f.flipbooks.map((i) => shown(i['name'])).join(', ')}), where the file has ${IMAGE_LAYERS.length} visible image layers`);
  const left = [...f.flipbooks, ...f.groups].filter((i: Json) => /\b(?:hidden|guide)\b/.test(String(i['name'])));
  if (left.length) out.push(`the fragment holds ${left.map((i) => shown(i['name'])).join(', ')}, a flipbook or group for the hidden or the reference layer`);
  return out;
}
const asJob = (ran: Ran) => ({
  outputs: Object.fromEntries(Object.entries(ran.outputs).map(([n, b]) => [n, b.toString('base64')])),
  job: { params: { from: 'sprites', layers: 'each' }, inputs: { file: aseprite(STACK).toString('base64') } },
});

describe('AC2 #2378.38f8e152 each gives a flipbook a visible image layer and a fragment of groups that draws what merge gives', () => {
  it('AC2 #2378.38f8e152 with each, the stack gives one flipbook per visible image layer, base, half and shade/mul in the file\'s order, none for hidden or guide, each in a group with its opacity and blend, and the fragment drawn from its groups at frame 1 equals the merge frame within one code a channel at every pixel', () => {
    const each = imported(STACK, 'each');
    const f = fragmentOf(each);
    none(groupProblems(f), 'the fragment: a group a visible image layer, named by its path, in file order, with its opacity and blend, each holding its flipbook');
    none(drawnProblems(STACK, fragmentDrawn(f, STACK), frameImage(imported(STACK, 'merge'), TAG, 0)), 'the fragment drawn by the group formulas at frame 1 equals merge at every pixel');
    const { outputs, job } = asJob(each);
    expect(spritesHold(outputs, job) ?? null, 'the each import passes its kind\'s own check import.sprites').toBeNull();
  }, TIMEOUT);

  it('AC2 #2378.38f8e152 planted fragment_top_to_bottom writes the groups shade/mul, half, base, and the fragment drawn differs from merge at the probes, so the check fails', () => {
    const f = fragmentOf(imported(STACK, 'each', 'fragment_top_to_bottom'));
    expect(layerGroups(f).map((g) => g.name), 'the planted importer writes the layer groups top to bottom').toEqual([...IMAGE_LAYERS].reverse());
    const merged = frameImage(imported(STACK, 'merge'), TAG, 0);
    namedIn(drawnProblems(STACK, fragmentDrawn(f, STACK), merged, PROBES), [/^probe [1-4]\b/, /the fragment draws/], 'the probe check of the planted fragment against merge');
    none(drawnProblems(STACK, fragmentDrawn(fragmentOf(imported(STACK, 'each')), STACK), merged, PROBES), 'the right importer\'s fragment passes the check the planted one fails');
  }, TIMEOUT);

  it('AC2 #2378.38f8e152 the fragment drawn at frame 1 by a render on the reference Mac equals the merge frame within one code a channel at every pixel; that render is the reference Mac\'s, so here it is INCONCLUSIVE, never PASS', () => {
    const each = imported(STACK, 'each');
    none(fragmentOf(each).problems, 'the each import writes a fragment the render can take');
    expect.fail('INCONCLUSIVE: the comparison of the rendered fragment with the merge frame reads a render, which runs on the reference Mac (the issue\'s Runs on); this suite drives no renderer, no GPU and no Rust binary, so it reads the fragment\'s groups by the group formulas above instead; this is not a pass');
  }, TIMEOUT);
});

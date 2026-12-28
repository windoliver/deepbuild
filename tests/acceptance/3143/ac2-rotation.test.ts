import { describe, it } from 'vitest';
import { TIMEOUT, failsNaming, none, useDir, useGpu } from '../2773/helpers.ts';
import { paneAndGlowingDisk } from './fixtures.ts';
import { AC, agree, glowsOf, px, spreadsOf, type Glow, type Planted } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();

function spreadsThatDidNotSwap(planted?: Planted): string[] {
  const out = dir();
  const [unturned, turned] = glowsOf(gpu(), out, [0, 90].map((rotation) => paneAndGlowingDisk(out, 'slab', { strength: 0.5, rotation })), planted) as [Glow, Glow];
  return [
    ...(turned.v > turned.u ? [] : [`at rotation 90 the ${spreadsOf(turned)}, so its long axis is not along v`]),
    ...(agree(0.1, turned.v, unturned.u) ? [] : [`at rotation 90 the ${spreadsOf(turned)}, and at rotation 0 ${px(unturned.u)} along u, more than 10% from the turned one along v`]),
    ...(agree(0.1, turned.u, unturned.v) ? [] : [`at rotation 90 the ${spreadsOf(turned)}, and at rotation 0 ${px(unturned.v)} along v, more than 10% from the turned one along u`]),
  ];
}

describe(`${AC[2]} the glow through a pane of strength 0.5 at rotation 90 beside rotation 0`, () => {
  it(`${AC[2]} has its long axis along v, and the two spreads swap within 10%`, () => {
    none(spreadsThatDidNotSwap(), 'the turned pane in a final');
  }, TIMEOUT);

  it(`${AC[2]} through a planted tracer that ignores rotation keeps its long axis along u and fails, naming the pane`, () => {
    failsNaming(spreadsThatDidNotSwap('final_ignores_rotation'), 'pane spreads its glow', '--planted final_ignores_rotation');
  }, TIMEOUT);
});

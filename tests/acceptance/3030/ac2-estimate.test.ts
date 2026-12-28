import { describe, it } from 'vitest';
import { TURNS, boxUnderASun, brief, charged, costOf, none, presented, sealedTerms, termAt, totals, useDeepShow, useScratch } from './helpers.ts';

const deepShow = useDeepShow();
const scratch = useScratch();
const SIZE: [number, number] = [1280, 720];
const PX = SIZE[0] * SIZE[1];
const close = (actual: number, expected: number): boolean => Math.abs(actual - expected) <= 0.01 * Math.abs(expected) + 1e-9;

function turnFailures(pass: string): string[] {
  const without = costOf(deepShow(), scratch(), boxUnderASun(`Box under a sun without ${pass}`, SIZE));
  const scene = boxUnderASun(`Box under a sun with ${pass}`, SIZE);
  TURNS[pass]!(scene);
  const withIt = costOf(deepShow(), scratch(), scene);
  presented(without, `the box under a sun without ${pass}`);
  presented(withIt, `the box under a sun with ${pass}`);
  const term = termAt(sealedTerms(withIt.registry, pass), PX);
  const [a, b] = [totals(withIt.cost), totals(without.cost)];
  const row = charged(withIt.cost, pass);
  const [dMs, dMb] = [a.gpuMs - b.gpuMs, a.gpuMb - b.gpuMb];
  console.log(`AC2 ${pass} at 1280 × 720: GPU ${b.gpuMs} → ${a.gpuMs} ms, memory ${b.gpuMb} → ${a.gpuMb} MB; its term ${term.gpuMs} ms and ${term.gpuMb} MB; its row ${row.gpuMs} ms and ${row.gpuMb} MB`);
  const out: string[] = [];
  if (!(term.gpuMs > 0) || !(term.gpuMb > 0)) out.push(`${pass}'s sealed term charges ${term.gpuMs} ms and ${term.gpuMb} MB at 1280 × 720: ${brief(sealedTerms(withIt.registry, pass))}`);
  if (!(dMs > 0)) out.push(`${pass} adds no GPU time: ${a.gpuMs} ms with it, ${b.gpuMs} ms without`);
  if (!(dMb > 0)) out.push(`${pass} adds no GPU memory: ${a.gpuMb} MB with it, ${b.gpuMb} MB without`);
  if (dMs < term.gpuMs * 0.999) out.push(`${pass} adds ${dMs} ms of GPU time, less than its term's ${term.gpuMs} ms at 1280 × 720`);
  if (dMb < term.gpuMb * 0.999) out.push(`${pass} adds ${dMb} MB of GPU memory, less than its term's ${term.gpuMb} MB at 1280 × 720`);
  if (!close(row.gpuMs, term.gpuMs) || !close(row.gpuMb, term.gpuMb)) out.push(`cost's row for ${pass} charges ${row.gpuMs} ms and ${row.gpuMb} MB, not its term's ${term.gpuMs} ms and ${term.gpuMb} MB at 1280 × 720`);
  return out;
}

describe('AC2 a box under a sun estimates more GPU time and memory with each pass than without, by the pass\'s term at the document\'s size', () => {
  it('AC2 a mirror adds scene3d.mirror\'s term to the GPU time and memory at 1280 × 720', () => {
    none(turnFailures('scene3d.mirror'), 'the box under a sun with and without a mirror');
  });

  it('AC2 depth of field adds scene3d.dof\'s term to the GPU time and memory at 1280 × 720', () => {
    none(turnFailures('scene3d.dof'), 'the box under a sun with and without depth of field');
  });

  it('AC2 ao in the look adds scene3d.ao\'s term to the GPU time and memory at 1280 × 720', () => {
    none(turnFailures('scene3d.ao'), 'the box under a sun with and without ao');
  });

  it('AC2 water adds scene3d.water\'s term to the GPU time and memory at 1280 × 720', () => {
    none(turnFailures('scene3d.water'), 'the box under a sun with and without water');
  });

  it('AC2 a cascaded sun adds scene3d.cascade\'s term to the GPU time and memory at 1280 × 720', () => {
    none(turnFailures('scene3d.cascade'), 'the box under an unshadowed sun and under a sun with four cascades');
  });
});

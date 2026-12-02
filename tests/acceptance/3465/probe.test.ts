import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { TIMEOUT, brief, fixtures, mediaScenario, runShow, useBinary, useTemp, videoStreamOf, type FixtureName } from './helpers.ts';

const deepShow = useBinary('deep-show');
const temp = useTemp('3465-probe');

function probeFailures(bin: string, dir: string, name: FixtureName, path: string, transfer: string): string[] {
  const [reply] = runShow(bin, mediaScenario(join(dir, `evidence-${name}`), [{ call: 'media_import', path }]), `the probe of ${name}`);
  const stream = videoStreamOf(reply!);
  if (typeof stream === 'string') return [`${name}: ${stream}`];
  const f: string[] = [];
  if (!('depth' in stream)) f.push(`${name}: the probe's video stream holds no \`depth\` field; it must be 10, the bits of a sample (stream ${brief(stream)})`);
  else if (stream['depth'] !== 10) f.push(`${name}: the probe's video stream's \`depth\` is ${brief(stream['depth'])}, not 10`);
  const color = stream['color'];
  const got = typeof color === 'object' && color !== null && !Array.isArray(color) ? color['transfer'] : undefined;
  if (got !== transfer) f.push(`${name}: the probe's \`color.transfer\` is ${brief(got)}, not ${brief(transfer)}`);
  return f;
}

describe('criterion 2: the probe names the bits of a sample', () => {
  it('the probes of the 10-bit HEVC fixtures tagged HLG, BT.709 and PQ give depth 10 and each its own transfer', () => {
    const dir = temp();
    const fx = fixtures(dir);
    const failures = [
      ...probeFailures(deepShow(), dir, 'hlg10', fx.hlg10, 'hlg'),
      ...probeFailures(deepShow(), dir, 'bt709_10', fx.bt709_10, 'bt709'),
      ...probeFailures(deepShow(), dir, 'pq10', fx.pq10, 'pq'),
    ];
    expect(failures, failures.join(' | ')).toEqual([]);
  }, TIMEOUT);
});

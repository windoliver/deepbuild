import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { before, describe, test } from 'node:test';
import { HEAVY, LIGHT, MESHES, judged, probeReading, scratch } from '../4402/helpers.mjs';
import { ID, builtProbe, measured } from './helpers.mjs';

const TIMEOUT = 6 * 3_600_000;
const FRESH_SLACK = 64;
const TIME_SHARE = 1 / 5;
const RESIDENT_SHARE = 1 / 4;
const ORDER = ['FAIL', 'BLOCKED', 'INCONCLUSIVE'];
const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const megabytes = (bytes) => `${(bytes / 1e6).toFixed(1)} MB`;

function residentShown(raw, side) {
  const loads = raw.flatMap((run) => run[side]);
  const peak = median(loads.map((r) => r.loader_peak_bytes));
  const meshes = median(loads.map((r) => r.mesh_bytes));
  const above = median(loads.map((r) => r.loader_peak_bytes - r.mesh_bytes));
  return `${side}: p50 of ${loads.length} loads, peak resident growth ${megabytes(peak)}, the eight meshes' element bytes ${megabytes(meshes)}, the loader's own ${megabytes(above)}`;
}

describe(`${ID} heavy.scene's eight 100,000-triangle GLBs read through deep_canvas_scene3d::gltf::mesh`, () => {
  let changeProbe;
  let counts;
  before(() => { changeProbe = builtProbe('change'); }, { timeout: TIMEOUT });
  const countedReads = () => {
    counts ??= probeReading(changeProbe, ['count']).meshes;
    assert.equal(counts.length, MESHES, `the probe read ${counts.length} GLBs, not ${MESHES}`);
    for (const m of counts) {
      assert.deepEqual(m.heavy, HEAVY, `heavy GLB ${m.k} reads as ${JSON.stringify(m.heavy)}`);
      assert.deepEqual(m.light, LIGHT, `the 12-triangle twin of GLB ${m.k} reads as ${JSON.stringify(m.light)}`);
    }
    return counts;
  };

  test(`${ID} reading each 50,451-vertex GLB makes at most 64 more fresh heap allocations than reading its 12-vertex twin: none per vertex`, () => {
    const perVertex = countedReads()
      .filter((m) => m.heavy_fresh - m.light_fresh > FRESH_SLACK)
      .map((m) => `GLB ${m.k}: ${m.heavy_fresh} fresh allocations for ${HEAVY.vertices} vertices against ${m.light_fresh} for ${LIGHT.vertices}, ${m.heavy_fresh - m.light_fresh} more`);
    assert.deepEqual(perVertex, [], `FAIL: the loader allocates with the vertex count:\n  ${perVertex.join('\n  ')}`);
  }, { timeout: TIMEOUT });

  test(`${ID} reading each GLB makes no allocation the size of the file or of its binary chunk: no full-buffer clone`, () => {
    const clones = countedReads()
      .filter((m) => m.whole_buffer_sized > 0)
      .map((m) => `GLB ${m.k}: ${m.whole_buffer_sized} allocations of the file's ${m.file_bytes} bytes or the binary chunk's ${m.chunk_bytes} (within 64 bytes over)`);
    assert.deepEqual(clones, [], `FAIL: the loader clones a whole buffer:\n  ${clones.join('\n  ')}`);
  }, { timeout: TIMEOUT });

  test(`${ID} a cold load of the eight GLBs in a fresh process takes at most a fifth of the merge base's p50 time, and its peak resident memory above the eight meshes it returns at most a quarter of the merge base's, in each of five runs on the reference Mac`, () => {
    const baseProbe = builtProbe('base');
    const dir = scratch('overhead');
    try {
      probeReading(changeProbe, ['write', dir]);
      const reading = measured([baseProbe, changeProbe, dir]);
      const [first] = reading.raw;
      for (const side of ['base', 'change']) {
        const loads = first[side].map(({ files, vertices, triangles }) => ({ files, vertices, triangles }));
        for (const load of loads) assert.deepEqual(load, { files: MESHES, vertices: MESHES * HEAVY.vertices, triangles: MESHES * HEAVY.triangles }, `the ${side} loader's cold load read ${JSON.stringify(load)}`);
        console.log(residentShown(reading.raw, side));
      }
      const verdicts = [
        judged('cold load p50 time of the eight GLBs, change ÷ merge base', reading.time, reading.fingerprint, TIME_SHARE),
        judged('peak loader resident memory above the eight meshes it returns, change ÷ merge base', reading.resident, reading.fingerprint, RESIDENT_SHARE),
      ].filter((v) => v.status !== 'PASS').sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status));
      if (verdicts.length) assert.fail(verdicts.map((v) => v.line).join('\n'));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, { timeout: TIMEOUT });
});

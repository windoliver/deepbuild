import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { decodeRgbaPng, sha256Hex } from '../674-redraft-3151/png.mjs';

const root = resolve(import.meta.dirname, '../../..');
const window = [430, 605];
const size = [859, 1210];
const seconds = 705_600_000;
const highlight = [110, 538, 416, 32];

function page() {
  const items = {};
  function add(id, kind, params) {
    const order = 'a' + Object.keys(items).length;
    return items[id] = { id, name: id, kind, params, order, layer: 'main' };
  }
  function text(id, y, size, words) {
    add(id, 'text@1', { ...words, size, font: 'body', paint: { fill: { role: 'ink' } } }).at = { pos: [83.5, y, 0] };
  }
  add('cam', 'camera@1', { position: [0, 1, 6], target: [0, 0, 0], fov: 40 });
  add('page', 'mark.box@1', { size: [2, 3, 0.1] });
  add('paper', 'rect@1', { box: [0, 0, ...size], paint: { fill: { role: 'ground' } } });
  text('above', 92, 28, { text: 'A book on the shelf stores energy.\nAs it falls, it speeds up.' });
  text('below', 906, 28, { text: 'When the book comes to rest,\nthe page and the book are warmer.' });
  text('joules', 504.25, 80, { template: '{data/joules} J' });
  add('highlight', 'rect@1', { box: highlight, paint: { fill: { role: 'accent' } } }).adjust = { opacity: 0.35 };
  const keys = Object.fromEntries([5, 12345, 2].map((value, i) => ['k' + i, { t: i + 's', value }]));
  return {
    format: 1, profile: 'scene', size, camera: 'cam', items, transport: { span: '3s' },
    layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } },
    requires: { modules: { scene3d: '^1', motion: '^1' } },
    data: { joules: { source: 'story', value: 5 } },
    channels: { readout: { target: 'data/joules', type: 'f32', keys } },
  };
}

function capture(app, times) {
  const home = mkdtempSync(join(tmpdir(), 'page-5568-'));
  try {
    const bytes = JSON.stringify(page());
    const scene = sha256Hex(bytes);
    mkdirSync(join(home, scene.slice(0, 2)));
    writeFileSync(join(home, scene.slice(0, 2), scene.slice(2)), bytes);
    const layer = { layer: 'main', owner: 'you', band: 'you', scene };
    const presented = { doc: 'lesson', rev: 1, rect: [0, 0, ...window], layers: [layer] };
    const camera = { user: { azimuth: 0, elevation: 0, zoom: 1, pan: [0, 0, 0] } };
    const replies = times.map((t, i) => ({
      at_ms: i === 0 ? 0 : 3000 + 1200 * i,
      reply: { state: { camera, view: { playhead: t * seconds } } },
    }));
    const capture_ms = replies.map(({ at_ms }) => at_ms === 0 ? 3500 : at_ms + 800);
    const path = join(home, 'scenario.json');
    writeFileSync(path, JSON.stringify({
      window, evidence: home, out: home, decode_ms: 0, run_ms: capture_ms.at(-1) + 400,
      revisions: [{ at_ms: 0, presented }], replies, capture_ms,
    }));
    const report = execFileSync(app, ['--canvas', path], {
      cwd: root, encoding: 'utf8', env: { HOME: home, PATH: process.env.PATH }, timeout: 60_000, maxBuffer: 8 << 20,
    });
    const frames = JSON.parse(report.trim()).frames.filter(frame => frame.capture);
    assert.equal(frames.length, times.length, 'one canvas capture per requested playhead');
    return frames.map(({ slots, capture }, i) => {
      assert.equal(slots[0]?.t, times[i] * seconds, 'the captured slot reached the requested playhead');
      return decodeRgbaPng(readFileSync(capture));
    });
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}

function sameFrame(frame, fresh) {
  assert.equal(sha256Hex(frame.rgba), sha256Hex(fresh.rgba), 'canvas pixels differ from a fresh draw');
}

test('AC2 #5568.7b9090a1 longer and shorter joules under a translucent mark and a backward seek match fresh draws, and a stale label fails', () => {
  assert.equal(process.platform, 'darwin', 'BLOCKED without the macOS canvas window');
  execFileSync('scripts/lease', ['cargo', 'build', '--locked', '-p', 'deep-app', '--bin', 'deep-app', '--features', 'canvas-fixture'], {
    cwd: root, stdio: 'inherit', env: { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' },
  });
  const app = resolve(root, process.env.CARGO_TARGET_DIR ?? 'target', 'debug', 'deep-app');
  const [start, longer, shorter, sought] = capture(app, [0, 1, 2, 1]);
  const [long] = capture(app, [1]);
  const [short] = capture(app, [2]);
  const scale = long.height / size[1];
  const [x, y, width, height] = highlight.map(n => Math.round(n * scale));
  const underMark = image => Array.from({ length: height }, (_, row) => {
    const offset = 4 * ((y + row) * image.width + x);
    return image.rgba.subarray(offset, offset + 4 * width);
  });
  assert.ok(!Buffer.concat(underMark(start)).equals(Buffer.concat(underMark(long))), 'the changing glyphs cross the highlight');
  sameFrame(longer, long);
  sameFrame(shorter, short);
  sameFrame(sought, long);
  assert.throws(() => sameFrame(longer, short), /canvas pixels differ/);
});

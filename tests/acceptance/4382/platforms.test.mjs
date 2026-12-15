import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { BASE, git, lockPackages, releaseApp, replica, root, runReplica } from './helpers.mjs';

const BACKENDS = { darwin: ['metal'], linux: ['vulkan'], win32: ['dx12', 'vulkan'] };
const HANDOFF = /IOSurface|DXGI|dma_buf|DmaBuf|DMA-BUF/;

function handoffShaders(rev) {
  const files = rev ? git('ls-tree', '-r', '--name-only', rev, '--', 'crates', 'vendor') : git('ls-files', '--', 'crates', 'vendor');
  return files.split('\n').filter((path) => /\.(metal|hlsl)$/.test(path));
}

function handoffSources(rev) {
  const listed = git('ls-tree', '-r', '--name-only', rev ?? 'HEAD', '--', 'crates/deep-gpu/src', 'crates/deep-shell', 'crates/deep-app/src').split('\n').filter((path) => /surface|deep-shell|deep-app/.test(path) && path.endsWith('.rs'));
  return listed.filter((path) => HANDOFF.test(rev ? git('show', `${rev}:${path}`) : readFileSync(join(root, path), 'utf8')));
}

test('#4382 AC5 deep-app links deep-shell, and deep-shell sits on winit, wgpu 30, taffy 0.14 and accesskit in Cargo.lock', () => {
  const packages = lockPackages(readFileSync(join(root, 'Cargo.lock'), 'utf8'));
  const named = (name) => packages.find((pkg) => pkg.name === name);
  assert.ok(named('deep-shell'), 'Cargo.lock has no deep-shell package');
  assert.ok(named('deep-app').dependencies.includes('deep-shell'), 'deep-app doesn\'t depend on deep-shell');
  for (const dependency of ['winit', 'wgpu', 'taffy', 'accesskit']) assert.ok(named('deep-shell').dependencies.includes(dependency), `deep-shell doesn't depend on ${dependency}`);
  assert.deepEqual(packages.filter((pkg) => pkg.name === 'wgpu').map((pkg) => pkg.version.split('.')[0]), ['30']);
  assert.deepEqual(packages.filter((pkg) => pkg.name === 'taffy').map((pkg) => pkg.version.split('.').slice(0, 2).join('.')), ['0.14']);
});

test('#4382 AC5 no Metal or HLSL handoff shader is left in crates/ or vendor/, and no surface handoff in deep-gpu\'s surface, deep-shell or deep-app', () => {
  assert.deepEqual(handoffShaders(), []);
  assert.deepEqual(handoffSources(), []);
});

test('#4382 AC5 planted: the base tree is found holding the Metal and HLSL handoff shaders and deep-gpu\'s IOSurface/DXGI handoff', () => {
  assert.ok(handoffShaders(BASE).some((path) => path.endsWith('.metal')), 'the base\'s Metal shaders were missed');
  assert.ok(handoffShaders(BASE).some((path) => path.endsWith('.hlsl')), 'the base\'s HLSL shaders were missed');
  assert.ok(handoffSources(BASE).includes('crates/deep-gpu/src/surface.rs'), `the base's deep-gpu surface handoff was missed: ${handoffSources(BASE).join(', ')}`);
});

for (const [platform, backends] of Object.entries(BACKENDS)) {
  test(`#4382 AC5 on ${platform} the release deep-app builds and the replica renders the first screen and a 3D canvas natively on ${backends.join(' or ')}`, (t) => {
    if (process.platform !== platform) return t.skip(`BLOCKED: needs ${platform} hardware; this is ${process.platform}`);
    assert.ok(releaseApp());
    const ran = runReplica(replica(), ['--first-screen', '--scene3d']);
    assert.equal(ran.status, 0, `deep-replica --first-screen --scene3d exited ${ran.status}: ${ran.stderr.slice(-800)}`);
    const render = ran.read('render.json');
    assert.ok(render, 'deep-replica wrote no render.json');
    assert.ok(backends.includes(render.backend), `rendered on ${render.backend}, not ${backends.join(' or ')}`);
    for (const kind of ['chrome', 'scene3d']) assert.ok(render.layers.includes(kind), `render.json composes no ${kind} layer: ${JSON.stringify(render.layers)}`);
  });
}

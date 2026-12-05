import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { decodePng } from '../358/validate.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const fixture = fileURLToPath(new URL('./fixtures/refused/', import.meta.url));
const WORDS = 'Refused overlay panel';
const PAPER = [0xfe, 0xf3, 0xc7];
const INK = [0x7c, 0x2d, 0x12];
const AREA = [0, 0, 260, 862];
const scratch = (name) => mkdtempSync(join(tmpdir(), `deep-1454r-${name}-`));

const built = new Map();
function binary(args, target) {
  if (built.has(target)) return built.get(target);
  const result = spawnSync('cargo', [...args, '--message-format=json'], { cwd: root, encoding: 'utf8', maxBuffer: 1024 ** 3 });
  if (result.error || result.status !== 0) assert.fail(`BLOCKED: cargo ${args.join(' ')} failed: ${result.error?.message ?? result.stderr.trim().split('\n').slice(-3).join(' | ')}`);
  const artifact = result.stdout.split('\n').filter((line) => line.startsWith('{')).map((line) => JSON.parse(line))
    .find((message) => message.reason === 'compiler-artifact' && message.target?.name === target && message.executable);
  if (!artifact) assert.fail(`BLOCKED: cargo built no ${target} executable`);
  built.set(target, artifact.executable);
  return artifact.executable;
}

function panel(change) {
  const dir = join(scratch('panel'), 'panel');
  cpSync(fixture, dir, { recursive: true });
  if (change) {
    const source = readFileSync(join(dir, 'main.js'), 'utf8');
    assert.ok(source.includes(change[0]), `main.js no longer holds ${JSON.stringify(change[0])}`);
    writeFileSync(join(dir, 'main.js'), source.replace(change[0], change[1]));
  }
  return dir;
}

function kit(dir) {
  const result = spawnSync(binary(['build', '--release', '--locked', '-p', 'deep-replica', '--bin', 'deep-replica'], 'deep-replica'), ['--panel-kit', dir], { encoding: 'utf8', timeout: 300_000 });
  const line = (result.stdout ?? '').split('\n').filter(Boolean).at(-1);
  try { return JSON.parse(line); } catch { return assert.fail(`BLOCKED: deep-replica --panel-kit printed no JSON line (exit ${result.status ?? result.signal}): ${(result.stderr ?? '').slice(-400)}`); }
}

function loaded(dir) {
  const at = scratch('check');
  const [out, png] = [join(at, 'check.json'), join(at, 'window.png')];
  const app = binary(['build', '--release', '--locked', '-p', 'deep-panel-runtime', '-p', 'deep-app', '--features', 'deep-app/panel-check'], 'deep-app');
  const result = spawnSync(app, ['panel-check', '--panel', dir, '--origin', 'agent_built', '--window', '1512x982', '--scale', '2', '--panel-area', AREA.join(','), '--updates', '1', '--out', out, '--png', png], { encoding: 'utf8', timeout: 300_000, maxBuffer: 1024 ** 3 });
  let report;
  try { report = JSON.parse(readFileSync(out, 'utf8')); } catch { return assert.fail(`BLOCKED: deep-app panel-check wrote no report (exit ${result.status ?? result.signal}): ${(result.stderr ?? '').slice(-600)}`); }
  let image = null;
  try { image = decodePng(readFileSync(png)); } catch { image = null; }
  return { status: result.status ?? result.signal, report, image };
}

const near = (pixels, at, color, within) => color.every((value, c) => Math.abs(pixels[at + c] - value) <= within);

function drawn(image) {
  assert.ok(image, 'panel-check wrote no picture of the window');
  const [x, y, w, h] = AREA.map((value) => value * 2);
  let paper = 0;
  let ink = 0;
  for (let py = y; py < Math.min(y + h, image.height); py += 1) {
    for (let px = x; px < Math.min(x + w, image.width); px += 1) {
      const at = (py * image.width + px) * image.channels;
      paper += near(image.pixels, at, PAPER, 4) ? 1 : 0;
      ink += near(image.pixels, at, INK, 48) ? 1 : 0;
    }
  }
  return { paper, ink };
}

test('#1454.a94aca43 panel@1 refuses the fixture, naming the kit', () => {
  const verdict = kit(panel());
  assert.equal(verdict.result, 'fail', `panel@1 passed the fixture, so a window without it proves nothing: ${JSON.stringify(verdict)}`);
  assert.ok(String(verdict.names ?? '').includes('panel@1'), `the refusal doesn't name the kit: ${verdict.names}`);
  assert.ok(String(verdict.names ?? '').includes('network'), `refused for something else than reaching the network: ${verdict.names}`);
});

test('#1454.a94aca43 the refused fixture is real: loaded past any kit, it runs and paints its words in its slot', () => {
  const { status, report, image } = loaded(panel());
  assert.equal(status, 0, `the app's runtime can't load the fixture: ${JSON.stringify(report.violations)}`);
  assert.ok(JSON.stringify(report.trees ?? []).includes(WORDS), `the panel's tree holds no "${WORDS}"`);
  const { paper, ink } = drawn(image);
  assert.ok(paper > 10_000, `the panel's background isn't in the slot: ${paper} px, so its render didn't draw`);
  assert.ok(ink > 100, `the panel's words aren't in the slot: ${ink} px of their color`);
});

test('#1454.a94aca43 planted twin: the same panel with no words paints none of their color', () => {
  const { image } = loaded(panel([WORDS, ' ']));
  const { paper, ink } = drawn(image);
  assert.ok(paper > 10_000, `the panel's background isn't in the slot: ${paper} px`);
  assert.equal(ink, 0, `${ink} px of the words' color with no words, so that count reads something else`);
});

test('#1454.a94aca43 planted twin: a panel the kit refuses for a name off the catalog never loads, so the kit alone proves nothing', () => {
  const dir = panel(['import { View, div, v_flex } from "@deepbuild/panel";', 'import { View, div, v_flex, Dialog } from "@deepbuild/panel";\nconst never = Dialog;']);
  assert.equal(kit(dir).result, 'fail', 'panel@1 passed a panel that imports Dialog');
  const { status, report } = loaded(dir);
  assert.equal(status, 1, `the app loaded a panel that imports a name off the catalog: exit ${status}`);
  assert.ok(JSON.stringify(report.violations ?? []).includes('Dialog'), `it failed to load for another reason: ${JSON.stringify(report.violations)}`);
});

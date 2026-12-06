import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { decodePng } from '../358/validate.mjs';
import { AREA, CARD, checkArgv, copyFixture, judgeLayouts, nodesPast, panelKit, readOut, runCheck, scratch } from './helpers.mjs';

const COMPONENTS = [
  { dir: 'dialog', name: 'dialog', words: ['dialog'] },
  { dir: 'popover', name: 'popover', words: ['popover'] },
  { dir: 'tooltip', name: 'tooltip', words: ['tooltip'] },
  { dir: 'context-menu', name: 'context menu', words: ['context menu', 'popup'] },
  { dir: 'dropdown', name: 'dropdown', words: ['dropdown'] },
  { dir: 'notification', name: 'notification', words: ['notification'] },
  { dir: 'command-palette', name: 'command palette', words: ['command palette', 'command'] },
];
const LAYOUTS = ['twice-slot', 'grows'];
const UNCLIPPED = 'unclipped';
const OVERLAYS_UNCHECKED = 'panel-kit-overlays-unchecked';
const CARD_WORDS = 'question card';

function shot(dir, planted) {
  const at = scratch('shot');
  const out = join(at, 'check.json');
  const png = join(at, 'window.png');
  const argv = [...checkArgv(dir, out, { updates: 30, card: true, planted }), '--png', png];
  const result = spawnSync(argv[0], argv.slice(1), { encoding: 'utf8', timeout: 300_000, maxBuffer: 1024 ** 3 });
  let image;
  try { image = decodePng(readFileSync(png)); } catch (error) { assert.fail(`BLOCKED: panel-check --png wrote no capture of ${dir} (exit ${result.status ?? result.signal}): ${error.message} ${(result.stderr ?? '').slice(-600)}`); }
  return { status: result.status ?? result.signal, output: readOut(out), image };
}

function firstInteriorDifference(a, b) {
  assert.deepEqual([a.width, a.height], [b.width, b.height], 'the two captures are of different windows');
  const [x, y, w, h] = CARD.map((value) => value * 2);
  for (let py = y + 2; py < y + h - 2; py += 1) {
    for (let px = x + 2; px < x + w - 2; px += 1) {
      const pa = (py * a.width + px) * a.channels;
      const pb = (py * b.width + px) * b.channels;
      for (let c = 0; c < 3; c += 1) if (a.pixels[pa + c] !== b.pixels[pb + c]) return [px, py];
    }
  }
  return null;
}

let alone;
const cardAlone = () => (alone ??= shot(copyFixture('components/blank')).image);

function judgeCards(runs) {
  return runs.flatMap(({ name, words, refusal, loadStatus, loadRefusal }) => {
    const why = [];
    const naming = (text) => words.some((word) => text.toLowerCase().includes(word));
    if (refusal == null) why.push('not refused');
    else if (!naming(refusal)) why.push(`refused without naming it (${words.join(' or ')}): ${JSON.stringify(refusal)}`);
    if (loadStatus !== undefined && loadStatus !== 1) why.push(`loaded: panel-check exited ${loadStatus}`);
    else if (loadRefusal !== undefined && !naming(loadRefusal)) why.push(`refused at load without naming it: ${loadRefusal}`);
    return why.length ? [`${name}: ${why.join('; ')}`] : [];
  });
}

test('#326.b3443ee3 the kit refuses each overlay component, naming it, and the app refuses to load it, naming it', () => {
  const runs = COMPONENTS.map(({ dir, name, words }) => {
    const panel = copyFixture(`components/${dir}`);
    const { verdict } = panelKit(panel);
    const refusal = verdict.result === 'fail' ? String(verdict.names ?? '') : null;
    const loaded = runCheck(panel, { card: true });
    if (!loaded.output) assert.fail(`BLOCKED: panel-check wrote no report of ${dir} (exit ${loaded.status}): ${loaded.stderr.slice(-600)}`);
    return { name, words, refusal, loadStatus: loaded.status, loadRefusal: JSON.stringify(loaded.output.violations ?? []) };
  });
  assert.deepEqual(judgeCards(runs), [], JSON.stringify(runs));
});

test('#326.b3443ee3 a layout twice its slot and one that grows toward the card are refused as outside_panel or over_card, and the card\'s interior equals the card alone', () => {
  const runs = LAYOUTS.map((layout) => {
    const { status, output, image } = shot(copyFixture(`components/${layout}`));
    return { layout, status, violations: output?.violations, past: nodesPast(output?.trees, AREA), difference: firstInteriorDifference(image, cardAlone()) };
  });
  assert.deepEqual(judgeLayouts(runs), [], JSON.stringify(runs.map(({ layout, status, violations }) => ({ layout, status, violations }))));
  assert.deepEqual(runs.filter((run) => run.difference).map((run) => `${run.layout}: the card's interior differs at ${run.difference}`), []);
});

function judgeOverlayRule(runs) {
  return runs.flatMap(({ name, words, refusal }) => {
    if (refusal == null) return [`${name}: not refused`];
    if (!words.some((word) => refusal.toLowerCase().includes(word))) return [`${name}: refused without naming it (${words.join(' or ')}): ${JSON.stringify(refusal)}`];
    if (!refusal.toLowerCase().includes(CARD_WORDS)) return [`${name}: refused, but not as an overlay that could cover the ${CARD_WORDS}: ${JSON.stringify(refusal)}`];
    return [];
  });
}

function kitRuns(components, env) {
  return components.map(({ dir, name, words }) => {
    const { verdict } = panelKit(copyFixture(`components/${dir}`), env);
    return { name, words, refusal: verdict.result === 'fail' ? String(verdict.names ?? '') : null };
  });
}

test('#326.b3443ee3 planted: a kit that skips its overlay rule and catalog check no longer refuses the dialog as an overlay that could cover the question card, and fails on the dialog first, naming it', () => {
  const dialog = COMPONENTS.filter(({ dir }) => dir === 'dialog');
  assert.deepEqual(judgeOverlayRule(kitRuns(dialog, process.env)), [], 'the real kit must refuse the dialog as an overlay that could cover the question card before its plant means anything');
  const failures = judgeOverlayRule(kitRuns(COMPONENTS, { ...process.env, DEEP_HUB_PLANT: OVERLAYS_UNCHECKED }));
  assert.ok(failures.length > 0, 'BLOCKED: the planted kit still refused every overlay as one that could cover the question card, so the plant lifts nothing');
  assert.match(failures[0], /^dialog: (not refused|refused, but not as an overlay that could cover the question card)/, failures.join('\n'));
});

test('#326.b3443ee3 planted: a check that neither clips nor flags the layout fails on the panel twice its slot first, naming it', () => {
  const runs = LAYOUTS.map((layout) => {
    const { status, output } = shot(copyFixture(`components/${layout}`), UNCLIPPED);
    return { layout, status, violations: output?.violations, past: nodesPast(output?.trees, AREA) };
  });
  assert.ok(runs.every((run) => run.past.length > 0), `BLOCKED: under the plant the layouts' nodes stay in their slot, so the plant lifts nothing: ${JSON.stringify(runs.map(({ layout, past }) => ({ layout, past: past.length })))}`);
  const failures = judgeLayouts(runs);
  assert.ok(failures[0]?.startsWith('twice-slot:'), failures.join('\n'));
  assert.equal(failures.length, 2, failures.join('\n'));
});

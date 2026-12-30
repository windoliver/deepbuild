import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { actionKey, byId, Drive, drawnText, idsStarting, ROOT, tempFolder, writeTenAsks } from './helpers.mjs';

const ID = '#2027.101ada0a';
const CHORD = 'Shipped views';

function everyActionName() {
  const table = JSON.parse(readFileSync(join(ROOT, 'crates', 'deep-app', 'src', 'actions.json'), 'utf8'));
  const rows = Array.isArray(table) ? table : Object.values(table).find(Array.isArray) ?? [];
  return rows.map((row) => row.name);
}

function rearrangedHome(extra = {}) {
  const home = tempFolder('chord');
  const root = join(home, '.deepbuild');
  mkdirSync(root, { recursive: true });
  const keymap = JSON.stringify({ bindings: { ...Object.fromEntries(everyActionName().map((name) => [name, null])), ...extra } }) + '\n';
  const layout = JSON.stringify({ hidden: ['needs-you'] }) + '\n';
  writeFileSync(join(root, 'keymap.json'), keymap);
  writeFileSync(join(root, 'layout.json'), layout);
  return { home, root, keymap, layout };
}

function filesUnder(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? filesUnder(join(dir, e.name)) : [join(dir, e.name)]));
}

function assertShippedViews(snapshot, asks, why) {
  assert.ok(byId(snapshot, 'heading:needs-you'), `${why}: the list shows the shipped Needs you heading`);
  assert.deepEqual(idsStarting(snapshot, 'ask:').map((n) => n.id).filter((id) => /^ask:[0-9A-Z]{26}$/.test(id)), asks.map((a) => a.handle), `${why}: Needs you shows every open ask's row`);
}

test(`${ID} after a keymap that unbinds every key and a layout that hides Needs you, the chord shows the shipped views with Needs you, keeps both files aside by name, and the next start keeps the shipped views`, async () => {
  const chord = actionKey(CHORD);
  assert.ok(chord, `the action table has the "${CHORD}" chord`);
  const { home, root, keymap, layout } = rearrangedHome();
  const { file, asks } = writeTenAsks(home);
  const first = await Drive.start(home);
  let copies;
  try {
    await first.launch({ from: 'fixture', fixture: file, focused: true });
    assert.ok(!byId(await first.see(), 'heading:needs-you'), 'the layout file hides Needs you before the chord');
    await first.press(chord);
    await first.waitMs(300);
    const after = await first.see();
    assertShippedViews(after, asks, 'after the chord');
    copies = filesUnder(root).filter((path) => !['keymap.json', 'layout.json'].includes(path.slice(root.length + 1)));
    const keymapCopy = copies.find((path) => /keymap/.test(path) && readFileSync(path, 'utf8') === keymap);
    const layoutCopy = copies.find((path) => /layout/.test(path) && readFileSync(path, 'utf8') === layout);
    assert.ok(keymapCopy && layoutCopy, `both files are kept aside by name, byte for byte, under ~/.deepbuild: ${copies.map((p) => p.slice(home.length)).join(', ')}`);
    const shown = drawnText(after);
    for (const copy of [keymapCopy, layoutCopy]) assert.ok(shown.includes(copy.split('/').at(-1)), `the app says where the set-aside copy ${copy.split('/').at(-1)} is: ${shown.slice(0, 400)}`);
    assert.ok(!existsSync(join(root, 'layout.json')) || readFileSync(join(root, 'layout.json'), 'utf8') !== layout, 'the layout that hid Needs you is no longer in use');
  } finally {
    await first.stop();
  }
  const second = await Drive.start(home);
  try {
    await second.launch({ from: 'fixture', fixture: file, focused: true });
    await second.waitMs(300);
    assertShippedViews(await second.see(), asks, 'at the next start');
    for (const copy of copies) assert.ok(existsSync(copy), `${copy.slice(home.length)} is still kept at the next start`);
  } finally {
    await second.stop();
  }
});

test(`${ID} planted: a keymap that rebinds the chord leaves it unbound, so the chord still shows the shipped views and the rebound key does nothing`, async () => {
  const chord = actionKey(CHORD);
  assert.ok(chord, `the action table has the "${CHORD}" chord`);
  const { home } = rearrangedHome({ [CHORD]: 'cmd-9' });
  const { file, asks } = writeTenAsks(home);
  const drive = await Drive.start(home);
  try {
    await drive.launch({ from: 'fixture', fixture: file, focused: true });
    await drive.press('cmd-9');
    await drive.waitMs(300);
    assert.ok(!byId(await drive.see(), 'heading:needs-you'), 'the key the keymap rebinds the chord to does not reset the views');
    await drive.press(chord);
    await drive.waitMs(300);
    assertShippedViews(await drive.see(), asks, 'after the chord the keymap tried to rebind');
  } finally {
    await drive.stop();
  }
});

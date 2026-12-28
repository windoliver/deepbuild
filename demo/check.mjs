import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { chromium } from 'playwright';

const dir = resolve(process.argv[2] || import.meta.dirname);
const doc = JSON.parse(readFileSync(join(dir, 'piece.json')));
const app = spawn(process.execPath, [join(import.meta.dirname, 'play.mjs'), dir], { stdio: ['ignore', 'pipe', 'inherit'] });
let browser;
try {
  let url;
  for await (const line of createInterface({ input: app.stdout })) {
    url = line.match(/http:\/\/127\.0\.0\.1:\d+\/index.html/)?.[0];
    if (url) break;
  }
  assert.ok(url);
  browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist'] });
  const tab = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  tab.on('pageerror', error => errors.push(error.message));
  tab.on('request', r => {
    if (/^https?:/.test(r.url()) && new URL(r.url()).origin !== new URL(url).origin) errors.push('Off-site request');
  });
  await tab.goto(url);
  const player = tab.locator('deep-player');
  await tab.waitForFunction(() => document.querySelector('deep-player')?.ready, null, { timeout: 90000 });
  const play = player.getByRole('button', { name: 'Play', exact: true });
  assert.ok(await play.isVisible(), 'The opening needs a visible Play action');
  await play.click();
  await tab.waitForFunction(() => document.querySelector('deep-player').currentTime > 0);
  await player.getByRole('button', { name: 'Pause', exact: true }).click();
  assert.ok(await player.evaluate(p => p.paused));
  const [id, spec] = Object.entries(doc.controls).find(([, c]) => c.kind === 'slider');
  const slider = player.getByRole('slider', { name: spec.label, exact: true }).filter({ visible: true });
  await slider.press('End');
  const state = await player.evaluate(p => p.probe());
  assert.equal(state.entries.at(-1)?.control, id);
  assert.equal(state.values['controls/' + id + '/value'], spec.range[1]);
  assert.equal(state.stopped, null);
  assert.deepEqual(state.raised, []);
  const readout = player.locator('output').filter({ visible: true });
  assert.match(await readout.innerText({ timeout: 2500 }), /Heat\+sound 10 J/);
  await slider.press('Home');
  assert.match(await readout.innerText(), /Height 10 J/);
  assert.deepEqual(errors, []);
  console.log('Play, pause and slider input verified offline in Chrome.');
} finally {
  await browser?.close();
  app.kill('SIGTERM');
}

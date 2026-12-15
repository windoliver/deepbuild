import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { chromium } from 'playwright';

const app = spawn(process.execPath, [join(import.meta.dirname, 'play.mjs'), ...process.argv.slice(2)], { stdio: ['ignore', 'pipe', 'inherit'] });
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
  const chapters = player.getByRole('combobox', { name: 'Chapter' });
  assert.ok(await chapters.isVisible(), 'The reader needs to get straight to the experiment.');
  await chapters.selectOption('explore');
  assert.equal(await player.evaluate(p => p.stage), 'explore');
  const pick = player.getByRole('combobox', { name: 'Where does the energy go?' });
  await pick.selectOption('thermal');
  const read = () => player.evaluate(p => p.probe());
  assert.equal((await read()).entries.at(-1)?.value, 'thermal');
  const slider = player.getByRole('slider', { name: 'Drop the book' }).filter({ visible: true });
  const heights = [];
  for (let i = 0; i <= 50; i++) {
    await slider.press(i === 0 ? 'Home' : 'ArrowRight');
    const { values, stopped, raised } = await read();
    assert.equal(stopped, null);
    assert.deepEqual(raised, []);
    const [up, moving, heat] = ['grav', 'kin', 'therm'].map(k => values['data/jj_' + k]);
    assert.ok(Math.abs(up + moving + heat - 14.7) < 0.001);
    if (i === 0) assert.ok(up > 14.69);
    if (i === 25) assert.ok(moving > 1 && up > 1);
    if (i === 50) assert.ok(heat > 14.69);
    heights.push(values['items/fbook/at/pos/1']);
  }
  assert.ok(heights[0] > heights.at(-1));
  await chapters.selectOption('answer');
  assert.equal(await player.evaluate(p => p.stage), 'answer');
  assert.deepEqual(errors, []);
  console.log('The prediction, 51 drop positions, energy transfer and chapter navigation passed in Chrome.');
} finally {
  await browser?.close();
  app.kill('SIGTERM');
}

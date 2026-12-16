import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const jars = [
  ['grav', 487, 171], ['kin', 541, 162], ['therm', 594, 153], ['elas', 645, 144],
  ['chem', 487, 228], ['magn', 540, 219], ['estat', 593, 210], ['nuc', 645, 201],
];
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1042 }, hasTouch: true });
  await page.goto(process.argv[2]);
  const player = page.locator('deep-player');
  await page.waitForFunction(() => document.querySelector('deep-player')?.ready, null, { timeout: 90000 });
  const chapter = player.getByRole('combobox', { name: 'Chapter' });
  await chapter.press('Home');
  await chapter.press('ArrowDown');
  assert.equal(await player.evaluate(p => p.stage), 'explore');
  const slider = player.getByRole('slider', { name: 'Drop the book' }).filter({ visible: true });
  const box = await player.locator('canvas').boundingBox();
  const scale = Math.min(box.width / 960, box.height / 632);
  const read = () => player.evaluate(p => p.probe());
  const misses = [];
  for (const key of ['End', 'Home']) {
    await slider.press(key);
    await player.evaluate(p => { p.pause(); p.currentTime = 2.38; });
    const gravity = (await read()).values['data/jj_grav'];
    assert.ok(key === 'End' ? gravity === 0 : gravity > 14.69);
    for (const [id, x, y] of [...jars, ['shelf', 456, 278]]) {
      const at = [box.x + box.width / 2 + (x - 480) * scale, box.y + box.height / 2 + (y - 316) * scale];
      if (id === 'shelf' && key === 'Home') continue;
      for (const pointer of ['mouse', 'touch']) {
        const before = (await read()).entries.length;
        if (pointer === 'touch') await page.touchscreen.tap(...at);
        else await page.mouse.click(...at);
        const { entries, stopped, raised } = await read();
        assert.equal(stopped, null);
        assert.deepEqual(raised, []);
        const added = entries.slice(before);
        const expected = id === 'shelf' ? null : 't_' + id;
        const ok = expected === null ? !added.length : added.length === 1 && added[0].control === expected && added[0].value === (pointer === 'mouse');
        if (!ok) misses.push([key, id, pointer, added.map(e => e.control)]);
      }
    }
  }
  assert.deepEqual(misses, []);
  console.log('Mouse and touch reached every jar in both slider positions. The empty shelf added no input.');
} finally {
  await browser.close();
}

import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { webkit } from 'playwright';

const dir = process.argv[2];
if (!dir) {
  process.stderr.write('Usage: node scripts/checkpoint-1159-shots/render.mjs <folder holding steps.json>\n');
  process.exit(2);
}
const steps = JSON.parse(readFileSync(join(dir, 'steps.json'), 'utf8'));
const html = readFileSync(new URL('./player.html', import.meta.url), 'utf8').replace('__STEPS__', () => JSON.stringify(steps).replace(/</g, '\\u003c'));
writeFileSync(join(dir, 'player.html'), html);

const browser = await webkit.launch();
try {
  const still = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
  await still.setContent(html);
  for (const [i] of steps.entries()) {
    await still.evaluate((n) => window.show(n), i);
    await still.screenshot({ path: join(dir, `step-${i + 1}.png`), fullPage: true });
  }
  const raw = join(dir, 'video-raw');
  rmSync(raw, { recursive: true, force: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, recordVideo: { dir: raw, size: { width: 1280, height: 800 } } });
  const moving = await context.newPage();
  await moving.setContent(html);
  await moving.evaluate(() => window.playAll());
  await context.close();
  const [webm] = readdirSync(raw);
  const made = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', join(raw, webm), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '24', '-movflags', '+faststart', join(dir, 'checkpoint.mp4')], { encoding: 'utf8' });
  if (made.status !== 0) throw Error(`ffmpeg failed: ${made.stderr}`);
  rmSync(raw, { recursive: true, force: true });
} finally {
  await browser.close();
}

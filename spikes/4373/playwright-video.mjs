import { execFileSync } from 'node:child_process';

const [, , url, out, ms] = process.argv;
const { chromium } = await import('playwright');
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });
const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1, recordVideo: { dir: out, size: { width: 1280, height: 720 } } });
const page = await context.newPage();
await page.goto(url, { waitUntil: 'load' });
let ffmpegPeakKb = 0;
const until = Date.now() + Number(ms ?? 5000);
while (Date.now() < until) {
  const rows = execFileSync('/bin/ps', ['-A', '-o', 'pid=,ppid=,rss=,comm='], { encoding: 'utf8' }).trim().split('\n').map((l) => l.trim().split(/\s+/));
  for (const [, ppid, rss, comm] of rows) if (Number(ppid) === process.pid && /ffmpeg/.test(comm)) ffmpegPeakKb = Math.max(ffmpegPeakKb, Number(rss));
  await new Promise((r) => setTimeout(r, 100));
}
await context.close();
await browser.close();
console.log(JSON.stringify({ driverPeakRssBytes: process.resourceUsage().maxRSS * 1024, ffmpegPeakRssBytes: ffmpegPeakKb * 1024 }));

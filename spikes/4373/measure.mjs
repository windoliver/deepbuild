import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { cpus, homedir, loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const HERE = fileURLToPath(new URL('./', import.meta.url));
const REPO = join(HERE, '../../');
const RUNS = Number(process.env.SPIKE_RUNS ?? 15);
const cache = join(homedir(), process.platform === 'darwin' ? 'Library/Caches/ms-playwright' : '.cache/ms-playwright');
const shell = JSON.parse(readFileSync(join(REPO, 'node_modules/playwright-core/browsers.json'), 'utf8')).browsers.find((b) => b.name === 'chromium-headless-shell');
const chrome = join(cache, `chromium_headless_shell-${shell.revision}`, process.platform === 'darwin' ? `chrome-headless-shell-mac-${process.arch === 'arm64' ? 'arm64' : 'x64'}` : 'chrome-headless-shell-linux64', 'chrome-headless-shell');
if (!existsSync(chrome)) throw Error(`no headless shell at ${chrome}`);
const rust = join(HERE, 'target/release/spike-4373');

const page = '<!doctype html><title>spike</title><main><h1>Cart</h1><button>Add</button><p role="status">Total $18.00</p></main>';
const server = createServer((_, res) => { res.setHeader('content-type', 'text/html'); res.end(page); });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/`;
const dir = mkdtempSync(join(tmpdir(), 'spike-4373-'));

function once(argv) {
  return new Promise((resolve, reject) => {
    const started = performance.now();
    const child = spawn(argv[0], argv.slice(1), { cwd: REPO, stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, PLAYWRIGHT_BROWSERS_PATH: cache } });
    let out = '';
    child.stdout.on('data', (c) => { out += c; });
    child.on('exit', (code) => {
      const wallMs = performance.now() - started;
      if (code !== 0) return reject(Error(`${argv.join(' ')} exited ${code}`));
      resolve({ wallMs, ...JSON.parse(out.trim().split('\n').at(-1)) });
    });
  });
}
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };
const sides = {
  playwright: (shot) => [process.execPath, join(HERE, 'playwright.mjs'), url, shot],
  rust: (shot) => [rust, chrome, url, shot],
};
const runs = { playwright: [], rust: [] };
for (const name of Object.keys(sides)) await once(sides[name](join(dir, `warm-${name}.png`)));
for (let i = 0; i < RUNS; i++) for (const name of Object.keys(sides)) {
  const shot = join(dir, `${name}-${i}.png`);
  const r = await once(sides[name](shot));
  r.pngBytes = statSync(shot).size;
  runs[name].push(r);
}
server.close();
const anim = '<!doctype html><style>@keyframes m{to{transform:translateX(1000px) rotate(360deg)}}.b{width:200px;height:200px;background:linear-gradient(red,blue);animation:m 2s infinite alternate}</style><h1>Cart</h1><div class=b></div><p>Total $18.00</p>';
const animFile = join(dir, 'anim.html');
writeFileSync(animFile, anim);
const rustVideo = await once([rust, chrome, `file://${animFile}`, join(dir, 'v.png'), join(dir, 'v.webm'), '5000']);
const calls = async (argv) => {
  const rs = [];
  for (let i = 0; i < 3; i++) rs.push(await new Promise((resolve, reject) => {
    const child = spawn(argv[0], argv.slice(1), { cwd: REPO, stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, PLAYWRIGHT_BROWSERS_PATH: cache, SPIKE_CALLS: '500' } });
    let out = '';
    child.stdout.on('data', (c) => { out += c; });
    child.on('exit', (code) => { if (code !== 0) return reject(Error(`${argv.join(' ')} exited ${code}`)); const r = JSON.parse(out.trim().split('\n').at(-1)); resolve(r.callMs ?? r.marks.callMs); });
  }));
  return Math.round(median(rs) * 1000) / 1000;
};
const roundTrip = { rustMs: await calls(sides.rust(join(dir, 'c.png')).map((a) => (a === url ? `file://${animFile}` : a))), playwrightMs: await calls(sides.playwright(join(dir, 'c.png')).map((a) => (a === url ? `file://${animFile}` : a))) };
mkdirSync(join(dir, 'pw'));
const pwVideo = await new Promise((resolve, reject) => {
  const child = spawn(process.execPath, [join(HERE, 'playwright-video.mjs'), `file://${animFile}`, join(dir, 'pw'), '5000'], { cwd: REPO, stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, PLAYWRIGHT_BROWSERS_PATH: cache } });
  let out = '';
  child.stdout.on('data', (c) => { out += c; });
  child.on('exit', (code) => (code === 0 ? resolve(JSON.parse(out.trim())) : reject(Error(`playwright-video exited ${code}`))));
});
const head = readFileSync(join(dir, 'v.webm')).subarray(0, 4).toString('hex');
rmSync(dir, { recursive: true, force: true });
const summary = Object.fromEntries(Object.entries(runs).map(([name, rs]) => [name, {
  wallMsP50: Math.round(median(rs.map((r) => r.wallMs))),
  untilLoadedMsP50: Math.round(median(rs.map((r) => r.marks.loaded))),
  peakRssMbMax: Math.round(Math.max(...rs.map((r) => r.peakRssBytes)) / 1e5) / 10,
  peakRssMbP50: Math.round(median(rs.map((r) => r.peakRssBytes)) / 1e5) / 10,
  browser: rs[0].browser,
  ...(name === 'rust' ? { browserTcpListenersMax: Math.max(...rs.map((r) => r.browserTcpListeners)) } : {}),
}]));
const model = (() => { try { return execFileSync('/usr/sbin/sysctl', ['-n', 'hw.model'], { encoding: 'utf8' }).trim(); } catch { return process.platform; } })();
const record = {
  date: new Date().toISOString().slice(0, 10), machine: model, cores: cpus().length, load: loadavg().map((l) => Math.round(l * 100) / 100), node: process.version, runs: RUNS,
  method: 'Each side spawned from this script, one warm-up run each, then alternating runs: launch the headless shell, open a 1280x720 page, load a local page, one PNG screenshot, close. wallMs is spawn to exit. Peak RSS is the driver process alone (getrusage RUSAGE_SELF / process.resourceUsage), never the browser.',
  summary, savedMsP50: summary.playwright.wallMsP50 - summary.rust.wallMsP50,
  roundTrip: { method: 'Median of 3 runs of 500 sequential Runtime.evaluate("document.title") calls (Rust, over the pipe) against page.evaluate (Playwright), per call.', ...roundTrip },
  video: {
    method: '5 s of a CSS animation at 1280x720, 15 fps. Rust: Page.startScreencast JPEG frames decoded by zune-jpeg and encoded in process by rav1e 0.8.1 (speed 10, one thread, its NEON asm, quantizer 120, low latency) into an AV1 WebM. Playwright: recordVideo, its ffmpeg child sampled every 100 ms with ps.',
    rust: { peakRssMb: Math.round(rustVideo.peakRssBytes / 1e5) / 10, ...rustVideo.video, ebmlHeader: head === '1a45dfa3' },
    playwright: { driverPeakRssMb: Math.round(pwVideo.driverPeakRssBytes / 1e5) / 10, ffmpegPeakRssMb: Math.round(pwVideo.ffmpegPeakRssBytes / 1e5) / 10 },
  },
};
writeFileSync(join(HERE, 'record.json'), `${JSON.stringify(record, null, 2)}\n`);
console.log(JSON.stringify(record, null, 2));

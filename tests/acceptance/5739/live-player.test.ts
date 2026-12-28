import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { cpus, loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { Chrome, Server, type Size, type Tab } from '../172/helpers.ts';
import { decodePng, type Image } from '../501/helpers.ts';

const REPO = join(import.meta.dirname, '..', '..', '..');
const PIECE = join(REPO, 'demo', 'every-joule', 'piece.json');
const ISSUE_DOCUMENT = 'f7948cacd81b21fbd9645ec0769e8a17b4d5bd768de671c05b9b2a43611e25ff';
const ISSUE_CHANGES_PER_SECOND = 4.31;
const ISSUE_VIEWPORT: Size = [1440, 1042];
const ISSUE_OBSERVED_SECONDS = 13.5;
const ISSUE_MOVES = [[0.2, 2], [2.42, 3.6], [5.1, 6.17], [8.05, 9.13], [10.2, 11.17]] as const;
const MINUTES = 60_000;
const FLICKS = 705_600_000;
const STEPS_A_SECOND = 60;
const SECONDS_INSIDE_THE_MOVES = [1, 3, 5.6, 8.6, 10.7];
const A_TENTH = 0.1;
const CANVAS = '960 x 632';
const TITLE = 'Every Joule';
const READOUT_BEFORE_THE_DROP = 'Book · Height 14.7 J · Motion 0.0 J · Heat 0.0 J';
const CONTROL_NAMES = ['Drop the book', 'Where does the energy go?', 'Tap the battery', 'Tap the spring', 'Tap the balloon', 'Lift the flap', 'Tap the book on the shelf', 'Tap the bicycle', 'Tap the magnets', 'Tap the sun lamp', 'Tap the mug'];
const WHOLE_CANVAS = { left: 0, top: 0, width: 960, height: 632 };
const CAPTION = { left: 42, top: 578, width: 380, height: 28 };

interface Picture { playhead: number; seconds: number; hash: string }
interface Load { before: number; after: number; cpus: number }
interface MoveReading { from: number; to: number; pictures: number; changes: number; seconds: number }
interface Verdict { word: 'FASTER' | 'NOT FASTER' | 'INCONCLUSIVE' | 'INVALID'; changes: number; rate: number; moves: MoveReading[]; why: string }
interface Seeked { seconds: number; step: number; title: string; readout: string; names: string[]; picture: Image }
interface Beat { wall: number; playhead: number; canvas: string }
interface Entry { t: number; control: string; value: unknown }
interface Playing {
  canvases: string[];
  seeked: Seeked[];
  paused: { playhead: number; picture: Image; seekedThere: Image; seekedSooner: Image; seekedLater: Image };
  pace: { playhead: number; wall: number };
  pressedBetween: [number, number];
  entries: Entry[];
}

let folder = '';
const site = new Server();
let address = '';
let browser: Chrome | undefined;
const native = new Map<number, Image>();

beforeAll(async () => {
  execFileSync('cargo', ['build', '--locked', '--bin', 'deep-show'], { cwd: REPO, stdio: 'inherit' });
  folder = mkdtempSync(join(tmpdir(), 'deep-5739-'));
  const evidence = join(folder, 'evidence');
  mkdirSync(evidence);
  const out = join(folder, 'web');
  const doc = '01JB0573900000000000000001';
  const document = JSON.parse(readFileSync(PIECE, 'utf8')) as { size: [number, number] };
  const times = SECONDS_INSIDE_THE_MOVES.flatMap((s) => [s - A_TENTH, s, s + A_TENTH]);
  const request = {
    evidence,
    sessions: { author: { thread: 'book', name: 'Author', process: { pid: process.pid, start: 1 } } },
    panels: { main: { rect: [0, 0, ...document.size] } },
    docs: { [doc]: { panel: 'main' } },
    calls: [
      { call: 'deep_show', doc, session: 'author', document, include: ['issues'] },
      { call: 'export', doc, out, video: { codec: 'web', quality: 'master' } },
      ...times.map((s) => ({ call: 'eval', doc, t: Math.round(s * FLICKS), pixels: true })),
    ],
  };
  const answer = execFileSync(join(REPO, 'target', 'debug', 'deep-show'), ['run'], { cwd: REPO, input: `${JSON.stringify(request)}\n`, maxBuffer: 2 ** 30 });
  const { replies } = JSON.parse(answer.toString()) as { replies: { outcome: string; snapshots?: { sha256: string }[] }[] };
  expect(replies.map((r) => r.outcome), answer.toString().slice(0, 3000)).toEqual(['presented', 'exported', ...times.map(() => 'evaluated')]);
  times.forEach((s, n) => {
    const hash = replies[n + 2]!.snapshots![0]!.sha256;
    native.set(s, decodePng(readFileSync(join(evidence, hash.slice(0, 2), hash.slice(2)))));
  });
  address = `${await site.start(out)}/index.html`;
}, 60 * MINUTES);

afterEach(async () => {
  await browser?.close();
  browser = undefined;
});

afterAll(async () => {
  await site.stop();
  if (folder) rmSync(folder, { recursive: true, force: true });
});

class Page {
  constructor(private readonly tab: Tab) {}
  send(method: string, params: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
    const { cdp, session } = this.tab as unknown as { cdp: { send(method: string, params: object, session: string): Promise<Record<string, unknown>> }; session: string };
    return cdp.send(method, params, session);
  }
  evaluate<T, A = undefined>(read: (given: A) => T | Promise<T>, given?: A): Promise<T> {
    return this.tab.evaluate<T>(`(${read.toString()})(${JSON.stringify(given)})`);
  }
  mustBeReady(): Promise<void> { return this.tab.mustBeReady('the Every Joule player', 2 * MINUTES); }
  async click(button: string): Promise<void> {
    const at = await this.evaluate((name) => {
      const box = [...document.querySelectorAll('deep-player button')].find((b) => b.textContent!.trim() === name)!.getBoundingClientRect();
      return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    }, button);
    for (const type of ['mousePressed', 'mouseReleased']) await this.send('Input.dispatchMouseEvent', { type, ...at, button: 'left', clickCount: 1 });
  }
  async pressRightOn(slider: string): Promise<void> {
    await this.evaluate((name) => {
      [...document.querySelectorAll<HTMLInputElement>('deep-player input[type="range"]')].find((i) => i.labels![0]!.textContent!.includes(name))!.focus();
    }, slider);
    for (const type of ['rawKeyDown', 'keyUp']) await this.send('Input.dispatchKeyEvent', { type, key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 });
  }
  async screenshot(width: number, height: number): Promise<Image> {
    const { data } = await this.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width, height, scale: 1 } });
    return decodePng(Buffer.from(String(data), 'base64'));
  }
}

async function openPlayer(beforeLoad?: () => void): Promise<Page> {
  browser = await Chrome.open();
  const page = new Page(await browser.open('about:blank', { viewport: ISSUE_VIEWPORT }));
  if (beforeLoad) await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `(${beforeLoad.toString()})()` });
  await page.send('Page.navigate', { url: address });
  await page.mustBeReady();
  return page;
}

function framesArriveThreeTimesASecond(): void {
  const request = window.requestAnimationFrame.bind(window);
  const cancel = window.cancelAnimationFrame.bind(window);
  const asked = new Map<number, number>();
  window.requestAnimationFrame = (draw) => {
    const id = window.setTimeout(() => asked.set(id, request(draw)), 333);
    return id;
  };
  window.cancelAnimationFrame = (id) => {
    window.clearTimeout(id);
    cancel(asked.get(id) ?? 0);
  };
}

function canvasesHoldHalfTheirSize(): void {
  for (const side of ['width', 'height'] as const) {
    const real = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, side)!;
    Object.defineProperty(HTMLCanvasElement.prototype, side, { ...real, set(pixels: number) { real.set!.call(this, Math.round(pixels / 2)); } });
  }
}

async function watchFromOnePressOfPlay(page: Page): Promise<Picture[]> {
  await page.evaluate(() => {
    const [width, height, across] = [144, 95, 30];
    const player = document.querySelector('deep-player') as HTMLElement & { currentTime: number };
    const canvas = player.querySelector('canvas')!;
    const [track] = canvas.captureStream(60).getVideoTracks();
    const Processor = (window as unknown as { MediaStreamTrackProcessor: new (o: object) => { readable: ReadableStream<VideoFrame> } }).MediaStreamTrackProcessor;
    const frames = new Processor({ track, maxBufferSize: 30 }).readable.getReader();
    const sheet = new OffscreenCanvas(width * across, height * across).getContext('2d')!;
    const seen: { playhead: number; seconds: number }[] = [];
    const watched = (async () => {
      for (let n = 0; n < across * across; n++) {
        const { done, value } = await frames.read();
        if (done) break;
        seen.push({ playhead: player.currentTime, seconds: value.timestamp / 1e6 });
        sheet.drawImage(value, (n % across) * width, Math.floor(n / across) * height, width, height);
        value.close();
      }
    })();
    (window as unknown as { pictures: () => Promise<unknown> }).pictures = async () => {
      track!.stop();
      await watched;
      return Promise.all(seen.map(async (at, n) => {
        const tile = sheet.getImageData((n % across) * width, Math.floor(n / across) * height, width, height).data;
        const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', tile));
        return { ...at, hash: Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('') };
      }));
    };
  });
  await page.click('Play');
  await new Promise((passed) => setTimeout(passed, ISSUE_OBSERVED_SECONDS * 1000));
  return page.evaluate(() => (window as unknown as { pictures: () => Promise<Picture[]> }).pictures());
}

function changesInside(pictures: readonly Picture[], [from, to]: readonly [number, number]): MoveReading {
  const inside = pictures.filter((p) => p.playhead >= from && p.playhead <= to);
  const changes = inside.filter((p, n) => n > 0 && p.hash !== inside[n - 1]!.hash).length;
  const seconds = inside.length > 1 ? inside.at(-1)!.seconds - inside[0]!.seconds : to - from;
  return { from, to, pictures: inside.length, changes, seconds };
}

function judgeAgainstTheIssue(pictures: readonly Picture[], load: Load): Verdict {
  const moves = ISSUE_MOVES.map((move) => changesInside(pictures, move));
  const changes = moves.reduce((sum, m) => sum + m.changes, 0);
  const rate = changes / moves.reduce((sum, m) => sum + m.seconds, 0);
  const busiest = Math.max(load.before, load.after);
  const word = changes === 0 || !Number.isFinite(rate) ? 'INVALID'
    : rate > ISSUE_CHANGES_PER_SECOND ? 'FASTER'
      : busiest > load.cpus ? 'INCONCLUSIVE' : 'NOT FASTER';
  const each = moves.map((m) => `${m.from}-${m.to} s: ${m.changes} changes of ${m.pictures} pictures in ${m.seconds.toFixed(3)} s`).join('; ');
  const why = `${word}: ${rate.toFixed(2)} changed pictures per second against the issue's ${ISSUE_CHANGES_PER_SECOND}, at one-minute load ${load.before.toFixed(1)} before and ${load.after.toFixed(1)} after on ${load.cpus} CPUs (${each})`;
  return { word, changes, rate, moves, why };
}

async function readAgainstTheIssue(page: Page): Promise<Verdict> {
  const before = loadavg()[0]!;
  const pictures = await watchFromOnePressOfPlay(page);
  return judgeAgainstTheIssue(pictures, { before, after: loadavg()[0]!, cpus: cpus().length });
}

async function pictureOf(page: Page): Promise<Image> {
  const { width, height } = WHOLE_CANVAS;
  const style = await page.evaluate((size) => {
    const canvas = document.querySelector('deep-player canvas')!;
    const before = canvas.getAttribute('style') ?? '';
    canvas.setAttribute('style', `position:fixed;left:0;top:0;width:${size.width}px;height:${size.height}px;max-width:none;max-height:none;z-index:99`);
    return new Promise<string>((shown) => requestAnimationFrame(() => requestAnimationFrame(() => shown(before))));
  }, { width, height });
  const picture = await page.screenshot(width, height);
  await page.evaluate((before) => document.querySelector('deep-player canvas')!.setAttribute('style', before), style);
  return picture;
}

async function seek(page: Page, seconds: number): Promise<Seeked> {
  const read = await page.evaluate(async (at) => {
    const player = document.querySelector('deep-player') as HTMLElement & { currentTime: number; pause(): void; probe(): Promise<{ step: number }> };
    player.pause();
    player.currentTime = at;
    const { step } = await player.probe();
    const plain = (text: string | null | undefined): string => (text ?? '').replace(/\s+/g, ' ').trim();
    const names = [...player.querySelectorAll('section[role="document"] [aria-label]')].map((node) => plain(node.getAttribute('aria-label')));
    return { seconds: at, step, title: plain(player.querySelector('strong')?.textContent), readout: plain(player.querySelector('output')?.textContent), names };
  }, seconds);
  return { ...read, picture: await pictureOf(page) };
}

function levelsApart(a: Image, b: Image, { left, top, width, height } = WHOLE_CANVAS): number {
  if (a.width !== b.width || a.height !== b.height) return Infinity;
  let sum = 0;
  for (let y = top; y < top + height; y++) {
    for (let n = 4 * (y * a.width + left); n < 4 * (y * a.width + left + width); n++) sum += Math.abs(a.rgba[n]! - b.rgba[n]!);
  }
  return sum / (3 * width * height);
}

function nearest(picture: Image, among: readonly number[], region = WHOLE_CANVAS): number {
  const apart = (s: number): number => levelsApart(picture, native.get(s)!, region);
  return among.reduce((best, s) => (apart(s) < apart(best) ? s : best));
}

const playheadOf = (page: Page): Promise<number> => page.evaluate(() => (document.querySelector('deep-player') as unknown as { currentTime: number }).currentTime);

async function playheadPasses(page: Page, seconds: number): Promise<number> {
  await expect.poll(() => playheadOf(page), { timeout: MINUTES, interval: 10 }).toBeGreaterThanOrEqual(seconds);
  return playheadOf(page);
}

async function readThePlayer(page: Page): Promise<Playing> {
  const seeked: Seeked[] = [];
  for (const seconds of SECONDS_INSIDE_THE_MOVES) seeked.push(await seek(page, seconds));
  await page.evaluate(() => {
    const live = document.querySelector('deep-player') as HTMLElement & { currentTime: number };
    const canvas = live.querySelector('canvas')!;
    const beats: Beat[] = [];
    live.currentTime = 0;
    live.addEventListener('timeupdate', () => beats.push({ wall: performance.now() / 1000, playhead: live.currentTime, canvas: `${canvas.width} x ${canvas.height}` }));
    (window as unknown as { beats: Beat[] }).beats = beats;
  });
  await page.click('Play');
  await playheadPasses(page, 2.7);
  await page.click('Pause');
  const playhead = await playheadOf(page);
  const picture = await pictureOf(page);
  const seekedSooner = (await seek(page, playhead - A_TENTH)).picture;
  const seekedLater = (await seek(page, playhead + A_TENTH)).picture;
  const seekedThere = (await seek(page, playhead)).picture;
  const resumed = await page.evaluate(() => (window as unknown as { beats: Beat[] }).beats.length);
  await page.click('Play');
  const before = await playheadPasses(page, 5.2);
  await page.pressRightOn('Drop the book');
  const after = await playheadPasses(page, 0.001 + await playheadOf(page));
  await playheadPasses(page, 11.2);
  const beats = await page.evaluate(() => (window as unknown as { beats: Beat[] }).beats);
  const entries = await page.evaluate(async () => (await (document.querySelector('deep-player') as unknown as { probe(): Promise<{ entries: Entry[] }> }).probe()).entries);
  const [first, last] = [beats[resumed]!, beats.at(-1)!];
  return {
    canvases: [...new Set(beats.map((b) => b.canvas))],
    seeked,
    paused: { playhead, picture, seekedThere, seekedSooner, seekedLater },
    pace: { playhead: last.playhead - first.playhead, wall: last.wall - first.wall },
    pressedBetween: [before, after],
    entries,
  };
}

function changesTheReaderWouldMeet(got: Playing): string[] {
  const found: string[] = [];
  for (const canvas of got.canvases) if (canvas !== CANVAS) found.push(`the canvas holds ${canvas} pixels, not ${CANVAS}`);
  for (const { seconds, step, title, readout, names, picture } of got.seeked) {
    if (step !== Math.round(seconds * STEPS_A_SECOND)) found.push(`${seconds} s is step ${step}, not ${Math.round(seconds * STEPS_A_SECOND)}`);
    if (title !== TITLE) found.push(`the title at ${seconds} s is ${JSON.stringify(title)}, not ${JSON.stringify(TITLE)}`);
    if (readout !== READOUT_BEFORE_THE_DROP) found.push(`the readout at ${seconds} s is ${JSON.stringify(readout)}, not ${JSON.stringify(READOUT_BEFORE_THE_DROP)}`);
    for (const name of CONTROL_NAMES) if (!names.includes(name)) found.push(`no control is named ${JSON.stringify(name)} at ${seconds} s`);
    const shown = nearest(picture, [seconds - A_TENTH, seconds, seconds + A_TENTH]);
    if (shown !== seconds) found.push(`the picture at ${seconds} s is nearest the app's at ${shown.toFixed(1)} s, so the camera is off its time`);
    const captioned = nearest(picture, SECONDS_INSIDE_THE_MOVES, CAPTION);
    if (captioned !== seconds) found.push(`the caption at ${seconds} s is nearest the one the app draws at ${captioned} s`);
  }
  const { playhead, picture, seekedThere, seekedSooner, seekedLater } = got.paused;
  const away = levelsApart(picture, seekedThere);
  const tenth = Math.min(levelsApart(seekedThere, seekedSooner), levelsApart(seekedThere, seekedLater));
  if (!(away < tenth)) found.push(`the picture paused at ${playhead.toFixed(3)} s is ${away.toFixed(3)} levels from the one a seek there shows, and a tenth of a second is ${tenth.toFixed(3)}`);
  if (!(got.pace.wall > 5 && Math.abs(got.pace.playhead - got.pace.wall) <= 0.5)) found.push(`the playhead moved ${got.pace.playhead.toFixed(3)} s in ${got.pace.wall.toFixed(3)} s`);
  const pressed = got.entries.map((e) => ({ control: e.control, value: e.value, seconds: e.t / FLICKS }));
  const [from, to] = got.pressedBetween;
  const [press] = pressed;
  if (pressed.length !== 1 || press!.control !== 'drop' || Math.abs(Number(press!.value) - 0.02) > 1e-6 || press!.seconds < from - 0.02 || press!.seconds > to + 0.02) {
    found.push(`one press of the slider between ${from.toFixed(3)} s and ${to.toFixed(3)} s left the entries ${JSON.stringify(pressed)}`);
  }
  return found;
}

describe('#5739 the exported player during the camera moves of the Every Joule book', () => {
  it('changes pictures faster than the 4.31 per second the issue read, by the issue\'s own method on the issue\'s own document', async () => {
    expect(createHash('sha256').update(readFileSync(PIECE)).digest('hex')).toBe(ISSUE_DOCUMENT);
    const verdict = await readAgainstTheIssue(await openPlayer());
    console.log(`#5739 live ${verdict.why}`);
    expect(verdict.word, verdict.why).toBe('FASTER');
  }, 10 * MINUTES);

  it('planted: the same page whose frames arrive about three times a second is not judged faster', async () => {
    const verdict = await readAgainstTheIssue(await openPlayer(framesArriveThreeTimesASecond));
    console.log(`#5739 planted slow frames ${verdict.why}`);
    expect(verdict.changes, verdict.why).toBeGreaterThan(0);
    expect(['NOT FASTER', 'INCONCLUSIVE'], verdict.why).toContain(verdict.word);
  }, 10 * MINUTES);

  it('keeps its canvas pixels, text, camera, pace and pictures through the moves, and records a press made while it plays', async () => {
    const got = await readThePlayer(await openPlayer());
    console.log(`#5739 kept: pace ${JSON.stringify(got.pace)}, paused at ${got.paused.playhead} s, entries ${JSON.stringify(got.entries)}`);
    expect(changesTheReaderWouldMeet(got)).toEqual([]);
  }, 10 * MINUTES);

  it('planted: the same page whose canvas holds half the pixels a side is rejected, naming its size', async () => {
    const found = changesTheReaderWouldMeet(await readThePlayer(await openPlayer(canvasesHoldHalfTheirSize)));
    console.log(`#5739 planted half canvas: ${found[0]}`);
    expect(found).toContain('the canvas holds 480 x 316 pixels, not 960 x 632');
  }, 10 * MINUTES);
});

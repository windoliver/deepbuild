import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect } from 'vitest';
import { REPO, TIMEOUT, bundleFailures, exportOnce, play, webReceiptOf, type JsonObject, type JsonValue, type Played, type Tab } from '../172/helpers.ts';
import { Script, arr, at, atSeconds, decodePng, num, runShow, scenario, stateOf, str, type Image, type V2 } from '../1638/helpers.ts';
import { DRAG, SIZE, type Orbit, type V3 } from './fixtures.ts';

export { FULL, TIMEOUT, done, useBrowsers, useFileTemp, useShow } from '../172/helpers.ts';
export type { Image } from '../1638/helpers.ts';

export const AC = { 1: '#6302.71dc12f1', 2: '#6302.915156ff', 3: '#6302.11311326', 4: '#6302.2d0175e4' } as const;

const tilde = (text: string): string => text.split(REPO).join('<checkout>').split(`/private${tmpdir()}`).join('<tmp>').split(tmpdir()).join('<tmp>').split(homedir()).join('~');
const shown = (v: unknown, most = 1500): string => tilde((JSON.stringify(v) ?? 'undefined').slice(0, most));
export const none = (failures: readonly string[], what: string): void => expect(failures, `${what}:\n  ${failures.slice(0, 20).join('\n  ')}`).toEqual([]);

export const hashOf = (image: Image): string => createHash('sha256').update(`${image.width}x${image.height}:`).update(image.rgba).digest('hex');
export function shareApart(a: Image, b: Image): number {
  expect([b.width, b.height], 'two pictures of one size').toEqual([a.width, a.height]);
  let apart = 0;
  for (let i = 0; i < a.rgba.length; i += 4) if ([0, 1, 2].some((k) => Math.abs(a.rgba[i + k]! - b.rgba[i + k]!) > 8)) apart++;
  return apart / (a.width * a.height);
}
const SAME_VIEW = 0.005;
const ANOTHER_VIEW = 0.05;
export const percent = (share: number): string => `${(share * 100).toFixed(2)}%`;
export const sameView = (a: Image, b: Image): boolean => shareApart(a, b) <= SAME_VIEW;
export const anotherView = (a: Image, b: Image): boolean => shareApart(a, b) >= ANOTHER_VIEW;

const DEGREES = 0.1;
const METRES = 0.01;
const around = (a: number, b: number): number => Math.abs(((((a - b) % 360) + 540) % 360) - 180);
export function poseFailures(got: Orbit, want: Orbit, where: string): string[] {
  const parted: [string, number, number, number, number][] = [
    ['azimuth', got.azimuth, want.azimuth, around(got.azimuth, want.azimuth), DEGREES],
    ['elevation', got.elevation, want.elevation, Math.abs(got.elevation - want.elevation), DEGREES],
    ['distance', got.distance, want.distance, Math.abs(got.distance - want.distance), METRES],
    ...got.target.map((v, i): [string, number, number, number, number] => [`target ${'xyz'[i]}`, v, want.target[i]!, Math.abs(v - want.target[i]!), METRES]),
  ];
  return parted.filter(([, , , by, most]) => !(by <= most)).map(([field, is, should]) => `${where}: the view's ${field} is ${is.toFixed(4)}, want ${should.toFixed(4)}`);
}

interface Wire { cdp: { send(method: string, params: Record<string, unknown>, session: string): Promise<Record<string, unknown>> }; session: string }
function send(tab: Tab, method: string, params: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
  const wire = tab as unknown as Wire;
  return wire.cdp.send(method, params, wire.session);
}

export function exportPage(bin: string, folder: string, document: JsonObject): string {
  const out = join(folder, 'bundle');
  const what = String(document['title']);
  none(bundleFailures(out, webReceiptOf(exportOnce(bin, folder, document, out, what), what), what), `${what}: its web export`);
  return out;
}

const PLAYER = "document.querySelector('deep-player')";
const CANVAS = "document.querySelector('deep-player canvas')";
const STILL_FRAMES = 60;
const SETTLED = `new Promise((done, fail) => {
  const p = ${PLAYER}; const c = ${CANVAS}; let last = ''; let same = 0;
  const look = async () => {
    const now = JSON.stringify([(await p.probe()).camera, p.currentTime, location.hash, c.width, c.height, c.getBoundingClientRect()]);
    same = now === last ? same + 1 : 0; last = now;
    if (same >= ${STILL_FRAMES}) done(true); else requestAnimationFrame(() => look().catch(fail));
  };
  look().catch(fail);
})`;
const settled = (tab: Tab): Promise<boolean> => tab.evaluate<boolean>(SETTLED, 120_000);

export async function openPage(keep: (p: Played) => Played, folder: string, t: number): Promise<Played> {
  const page = keep(await play(folder, { viewport: [1280, 1000] }));
  await page.tab.mustBeReady('the yard');
  await page.tab.evaluate(`void (${CANVAS}.style.outline = 'none')`);
  await seek(page.tab, t);
  return page;
}
export async function seek(tab: Tab, t: number): Promise<void> {
  await tab.evaluate(`void (${PLAYER}.pause(), ${PLAYER}.currentTime = ${t})`);
  await settled(tab);
}

interface Box { x: number; y: number; width: number; height: number }
const boxOf = (tab: Tab): Promise<Box> => tab.evaluate<Box>(`(() => { const r = ${CANVAS}.getBoundingClientRect(); return { x: r.left + scrollX, y: r.top + scrollY, width: r.width, height: r.height }; })()`);
export async function picture(tab: Tab): Promise<Image> {
  const shot = await send(tab, 'Page.captureScreenshot', { format: 'png', clip: { ...await boxOf(tab), scale: 1 } });
  return decodePng(Buffer.from(String(shot['data']), 'base64'), 'the canvas');
}

const MOVES = 10;
const FROM: [number, number] = [220, 150];
const along = (share: number): [number, number] => [FROM[0] + DRAG[0] * share, FROM[1] + DRAG[1] * share];
export async function dragCanvas(tab: Tab): Promise<void> {
  const box = await boxOf(tab);
  const cssPerPx = Math.min(box.width / SIZE[0], box.height / SIZE[1]);
  const left = box.x + (box.width - SIZE[0] * cssPerPx) / 2;
  const top = box.y + (box.height - SIZE[1] * cssPerPx) / 2;
  const pointer = async (type: string, share: number, buttons: number): Promise<void> => {
    const [x, y] = along(share);
    await send(tab, 'Input.dispatchMouseEvent', { type, x: left + x * cssPerPx, y: top + y * cssPerPx, button: 'left', buttons, clickCount: type === 'mouseMoved' ? 0 : 1 });
  };
  await pointer('mousePressed', 0, 1);
  for (let k = 1; k <= MOVES; k++) await pointer('mouseMoved', k / MOVES, 1);
  await pointer('mouseReleased', 1, 0);
  await settled(tab);
}

export async function pressReset(tab: Tab): Promise<string[]> {
  const focused = await tab.evaluate<boolean>(`(${CANVAS}.focus({ preventScroll: true }), document.activeElement === ${CANVAS})`);
  const key = { key: 'r', code: 'KeyR', windowsVirtualKeyCode: 82 };
  await send(tab, 'Input.dispatchKeyEvent', { type: 'keyDown', text: 'r', unmodifiedText: 'r', ...key });
  await send(tab, 'Input.dispatchKeyEvent', { type: 'keyUp', ...key });
  await settled(tab);
  return focused ? [] : ['the canvas takes no focus, so the key of camera.reset reaches nothing'];
}

type Camera = Orbit & { position: V3 };
export const viewOf = (tab: Tab): Promise<Camera> => tab.evaluate<Camera>(`(async () => (await ${PLAYER}.probe()).camera)()`);
export interface Sample { t: number; view: Camera }
export const playUntil = (tab: Tab, end: number): Promise<Sample[]> => tab.evaluate<Sample[]>(`new Promise((done, fail) => {
  const p = ${PLAYER}; const seen = [];
  const look = async () => {
    const t = p.currentTime; seen.push({ t, view: (await p.probe()).camera });
    if (t >= ${end} || p.paused) { p.pause(); done(seen); } else requestAnimationFrame(() => look().catch(fail));
  };
  p.play(); look().catch(fail);
})`, 120_000, true);

const AXIS_MARKERS_CORNER = 88;
export function withoutAxisMarkers({ width, height, rgba }: Image): Image {
  const scene = Buffer.from(rgba);
  for (let y = height - AXIS_MARKERS_CORNER; y < height; y++) scene.fill(0, y * width * 4, (y * width + AXIS_MARKERS_CORNER) * 4);
  return { width, height, rgba: scene };
}
function axisMarkersIn({ width, height, rgba }: Image): Image {
  const rows = Array.from({ length: AXIS_MARKERS_CORNER }, (_, k) => (height - AXIS_MARKERS_CORNER + k) * width * 4);
  return { width: AXIS_MARKERS_CORNER, height: AXIS_MARKERS_CORNER, rgba: Buffer.concat(rows.map((row) => rgba.subarray(row, row + AXIS_MARKERS_CORNER * 4))) };
}
export function frameFailures(got: Image, want: Image, what: string): string[] {
  const [frame, corner] = [shareApart(got, want), shareApart(axisMarkersIn(got), axisMarkersIn(want))];
  return Math.max(frame, corner) <= SAME_VIEW ? [] : [`${what}: ${percent(frame)} of the frame's pixels part, and ${percent(corner)} of those in the axis markers' corner`];
}

const DOWN_AT = 0.3;
const UP_AT = 0.5;
const RESET_AT = 0.7;
export type Hands = 'none' | 'drag' | 'drag, then camera.reset';
export function windowPicture(bin: string, folder: string, document: JsonObject, t: number, hands: Hands): Image {
  const doc = String(document['id']);
  const what = `the window at ${t} s, ${document['title']}, input: ${hands}`;
  const script = new Script();
  script.present(doc, document);
  if (hands !== 'none') {
    script.down(FROM, atSeconds(DOWN_AT));
    for (let k = 1; k <= MOVES; k++) script.move(along(k / MOVES), atSeconds(DOWN_AT + ((UP_AT - DOWN_AT) * k) / (MOVES + 1)));
    script.up(along(1), atSeconds(UP_AT));
  }
  if (hands === 'drag, then camera.reset') script.input({ type: 'key', code: 'KeyR', key: 'r', phase: 'down' }, atSeconds(RESET_AT));
  const out = join(folder, `${doc}-${t}-${hands.replace(/\W+/g, '-')}.png`);
  const line = { ...scenario(folder, doc, script.calls), window: SIZE, panels: { p1: { rect: [0, 0, ...SIZE] } }, out, t: atSeconds(t), scale: 1 };
  const run = spawnSync(bin, ['screen'], { cwd: REPO, input: `${JSON.stringify(line)}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: TIMEOUT / 4, killSignal: 'SIGKILL' });
  const last = (run.stdout ?? '').trim().split('\n').pop() ?? '';
  const answer = (last.startsWith('{') ? JSON.parse(last) : { said: last }) as { [key: string]: JsonValue };
  expect(answer['ok'], `${what}: deep-show screen draws it; it answered ${shown(answer)}; stderr ${tilde((run.stderr ?? '').slice(-800))}`).toBe(true);
  const [show] = (answer['replies'] ?? []) as JsonObject[];
  expect(show?.['outcome'], `${what}: the document is presented: ${shown(show)}`).toBe('presented');
  expect(existsSync(out), `${what}: the window's PNG is written`).toBe(true);
  return decodePng(readFileSync(out), what);
}

const MARKERS_APART = 0.2;
export function markerFailures(bin: string, folder: string, got: JsonObject, want: JsonObject, t: number): string[] {
  const [seen, wanted] = [got, want].map((document) => {
    const doc = String(document['id']);
    const what = `the scope at ${t} s, ${document['title']}`;
    const script = new Script();
    script.present(doc, document);
    const read = script.scope(atSeconds(t));
    const replies = runShow(bin, { ...scenario(folder, doc, script.calls), panels: { p1: { rect: [0, 0, ...SIZE] } } }, what);
    return new Map(arr(at(stateOf(replies[read], what), 'axes', 'markers'), `${what}: state.axes.markers`).map((marker) => {
      const [x, y] = arr(at(marker, 'pos'), `${what}: a marker's pos`);
      return [str(at(marker, 'axis'), `${what}: a marker's axis`), [num(x, `${what}: pos x`), num(y, `${what}: pos y`)] as V2];
    }));
  }) as [Map<string, V2>, Map<string, V2>];
  expect([...wanted.keys()].sort(), 'the still camera has six axis markers').toEqual(['+x', '+y', '+z', '-x', '-y', '-z']);
  return [...wanted].flatMap(([axis, [x, y]]) => {
    const [gotX, gotY] = seen.get(axis) ?? [NaN, NaN];
    return Math.hypot(gotX - x, gotY - y) <= MARKERS_APART ? [] : [`the scope reply at ${t} s has the ${axis} marker at ${gotX.toFixed(2)}, ${gotY.toFixed(2)}, and the still camera's at ${x.toFixed(2)}, ${y.toFixed(2)}`];
  });
}

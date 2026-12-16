import { expect } from 'vitest';
import {
  arr, bundleFailures, exportOnce, int, none, obj, play, show, str, webReceiptOf, type JsonObject, type JsonValue, type Played, type Size, type Tab,
} from '../172/helpers.ts';

export {
  FULL, REPO, TIMEOUT, done, failsNaming, hex64, inconclusive, none, obj, sha256, show, useBrowsers, useFileTemp, useShow, useTemp,
} from '../172/helpers.ts';
export type { JsonObject, JsonValue, Played } from '../172/helpers.ts';

export const AC = {
  1: '#1270.2145503d',
  2: '#1270.17b5df2e',
  3: '#1270.16331521',
  4: '#1270.253190df',
  5: '#1270.f0fcbb83',
  6: '#1270.03e44197',
} as const;

export const PLANTED = { pushesHistory: 'web_view_pushes_history', setsControl: 'web_view_sets_control' } as const;

const SIZE: Size = [1200, 750];
const VIEWPORT: Size = [1280, 1000];
export const ZOOM_BOUNDS = [0.25, 4] as const;
const TOLERANCE = 1e-5;
export const STILL_MS = 1_500;
export const FLIGHT_MS = 1_500;
export const SHARE = 'button[data-deep-share]';
export const SHARED = '[data-deep-shared]';
export const SHARE_LINK = 'input[data-deep-share-link]';
export const GOTO = 'input[type=search][data-deep-goto]';
export const TIDE_DEFAULT = 5;

export const sleep = (ms: number): Promise<void> => new Promise((wake) => setTimeout(wake, ms));

export interface Place { name: string; point?: [number, number]; bounds?: [number, number, number, number] }
const placeAt = (name: string, x: number, y: number): Place => ({ name, point: [x, y] });
export const HARBOUR: Place = { name: 'Harbour Square', bounds: [80, 480, 400, 200] };
export const CAFE: Place = { name: 'Café Row', bounds: [640, 400, 500, 250] };
export const PLACES: Place[] = [
  placeAt('Old Harbour Steps', 150, 700), placeAt('North Pier', 520, 60), placeAt('Lighthouse Point', 1120, 40), HARBOUR, placeAt('Market Hall', 600, 300),
  CAFE, placeAt('Fish Quay', 420, 420), placeAt('Station Road', 900, 120), placeAt('Old Town Gate', 760, 200), placeAt('Rope Walk', 300, 360),
  placeAt('Chapel Lane', 680, 260), placeAt("Harbourmaster's House", 200, 450), placeAt('West Beach', 40, 600), placeAt('East Beach', 1160, 620), placeAt('Mill Pond', 980, 300),
  placeAt('Clock Tower', 640, 180), placeAt('Ferry Landing', 260, 720), placeAt('Little Café Corner', 1000, 700), placeAt('Saltworks', 80, 300), placeAt('Boatyard', 360, 640),
  placeAt('Sea Wall', 560, 720), placeAt('Coastguard Cottages', 1100, 200), placeAt('Bandstand', 820, 380), placeAt('Customs House', 480, 520), placeAt('Net Loft', 540, 600),
  placeAt('Signal Hill', 1060, 80), placeAt("Smugglers' Cove", 20, 20), placeAt('Tidal Pool', 720, 700), placeAt('Cannery Row', 880, 660), placeAt('South Harbour Wall', 300, 740),
];

const orderOf = (k: number): string => `a${String(k).padStart(4, '0')}`;
const rect = (id: string, box: [number, number, number, number], role: string, k: number, extra: JsonObject = {}): JsonObject =>
  ({ id, kind: 'rect@1', name: id, order: orderOf(k), params: { box, paint: { fill: { role } } }, at: { pos: [0, 0, 0] }, ...extra });

function mapDoc(o: { places: boolean }): JsonObject {
  const items: JsonObject[] = [
    { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0000cam', params: { projection: 'orthographic', target: [SIZE[0] / 2, SIZE[1] / 2, 0], view_width: SIZE[0] } },
    rect('sea', [0, 0, SIZE[0], SIZE[1]], 'raised', 1, { role: 'decoration' }),
    rect('land', [0, 380, SIZE[0], 370], 'divider', 2, { role: 'decoration' }),
    rect('harbour_square', HARBOUR.bounds!, 'muted', 3, { role: 'part' }),
    rect('cafe_row', CAFE.bounds!, 'muted', 4, { role: 'part' }),
    rect('boat', [0, 0, 40, 20], 'ink', 5, { role: 'part', at: { pos: [100, 200, 0] } }),
  ];
  return {
    format: 1, id: `01JB1270D${'0'.repeat(16)}1`, profile: 'figure', title: 'A harbour town', description: 'A map of a harbour town and its thirty named places, for the #1270 view-link tests.',
    size: SIZE, camera: 'cam', transport: { span: '2s', frame_rate: [30, 1] },
    items: Object.fromEntries(items.map((i) => [String(i['id']), i])),
    controls: { tide: { kind: 'slider', class: 'document', label: 'Tide', role: 'slider', range: [0, 10], default: TIDE_DEFAULT, increment: 0.5 } },
    drivers: { sail: { target: 'items/boat/at/pos/0', expr: '100 + 20 * h', vars: { h: 'controls/tide/value' } } },
    ...(o.places ? { viewer_tools: { goto: { places: PLACES.map((p) => ({ ...p }) as JsonObject) } } } : {}),
  };
}

export function exportMap(bin: string, evidence: string, out: string, o: { places: boolean; planted?: string }, what: string): string {
  const reply = exportOnce(bin, evidence, mapDoc(o), out, what, o.planted ? { planted: o.planted } : {});
  none(bundleFailures(out, webReceiptOf(reply, what), what), `${what}: the bundle holds every file its receipt names, each by its hash`);
  return out;
}

interface Wire { cdp: { send(method: string, params: Record<string, unknown>, session: string): Promise<Record<string, unknown>> }; session: string }
const wireOf = (tab: Tab): Wire => tab as unknown as Wire;
const sendToPage = (tab: Tab, method: string, params: Record<string, unknown> = {}): Promise<Record<string, unknown>> => wireOf(tab).cdp.send(method, params, wireOf(tab).session);
const sendToBrowser = (tab: Tab, method: string, params: Record<string, unknown> = {}): Promise<Record<string, unknown>> => wireOf(tab).cdp.send(method, params, '');

export async function openMap(keep: (p: Played) => Played, folder: string, fragment = ''): Promise<Played> {
  const page = keep(await play(folder, { fragment, viewport: VIEWPORT }));
  await page.tab.mustBeReady(`the map at ${fragment || 'its plain address'}`);
  return page;
}
export async function openInNewPage(page: Played, url: string): Promise<Tab> {
  const tab = await page.chrome.open(url, { viewport: VIEWPORT });
  await tab.mustBeReady(`${url} opened in a new page`);
  await sleep(STILL_MS);
  return tab;
}

export interface Seen { probe: JsonObject; href: string; hash: string; history: number; time: number }
const SEEN = `(async () => {
  const p = document.querySelector('deep-player');
  const probe = await p.probe();
  return JSON.parse(JSON.stringify({ probe, href: location.href, hash: location.hash, history: history.length, time: p.currentTime }));
})()`;
export async function seen(tab: Tab, what: string): Promise<Seen> {
  const s = obj(await tab.evaluate<JsonValue>(SEEN), `${what}: the page`);
  return { probe: obj(s['probe'], `${what}: probe()`), href: str(s['href'], `${what}: location.href`), hash: str(s['hash'], `${what}: location.hash`), history: int(s['history'], `${what}: history.length`), time: Number(s['time']) };
}

export interface Camera { position: number[]; target: number[]; azimuth: number; elevation: number; distance: number; fov: number; view_width: number; zoom: number }
export interface FlatView { x: number; y: number; zoom: number }
function finite(v: JsonValue | undefined, what: string): number {
  expect(typeof v === 'number' && Number.isFinite(v), `${what} is a finite number, got ${show(v ?? null)}`).toBe(true);
  return v as number;
}
function triple(v: JsonValue | undefined, what: string): number[] {
  const a = arr(v, what);
  expect(a.length, `${what} holds 3 numbers`).toBe(3);
  return a.map((x, i) => finite(x, `${what}[${i}]`));
}
export function cameraOf(s: Seen, what: string): Camera {
  const c = obj(s.probe['camera'], `${what}: probe().camera`);
  const n = (k: string): number => finite(c[k], `${what}: probe().camera.${k}`);
  return {
    position: triple(c['position'], `${what}: probe().camera.position`), target: triple(c['target'], `${what}: probe().camera.target`),
    azimuth: n('azimuth'), elevation: n('elevation'), distance: n('distance'), fov: n('fov'), view_width: n('view_width'), zoom: n('zoom'),
  };
}
export function flatViewOf(s: Seen, what: string): FlatView {
  const v = obj(s.probe['view'], `${what}: probe().view`);
  return { x: finite(v['x'], `${what}: probe().view.x`), y: finite(v['y'], `${what}: probe().view.y`), zoom: finite(v['zoom'], `${what}: probe().view.zoom`) };
}
const scalarsOf = (c: Camera): [string, number][] => [
  ...c.position.map((v, i): [string, number] => [`position[${i}]`, v]), ...c.target.map((v, i): [string, number] => [`target[${i}]`, v]),
  ['azimuth', c.azimuth], ['elevation', c.elevation], ['distance', c.distance], ['fov', c.fov], ['view_width', c.view_width], ['zoom', c.zoom],
];
export function cameraDifferences(want: Camera, got: Camera, where: string, against: string): string[] {
  const g = new Map(scalarsOf(got));
  return scalarsOf(want).filter(([k, v]) => !(Math.abs((g.get(k) ?? NaN) - v) <= TOLERANCE)).map(([k, v]) => `${where}: camera.${k} is ${g.get(k)}, ${against} ${v}`);
}
export function viewDifferences(want: FlatView, got: FlatView, where: string, against: string): string[] {
  return (['x', 'y', 'zoom'] as const).filter((k) => !(Math.abs(got[k] - want[k]) <= TOLERANCE)).map((k) => `${where}: the view's ${k} is ${got[k]}, ${against} ${want[k]}`);
}

const viewNumbersOf = (hash: string): string[] | null => {
  const m = /^#view=(.*)$/.exec(decodeURIComponent(hash));
  return m ? m[1]!.split(',') : null;
};
function significantDigits(written: string): number {
  const mantissa = written.replace(/^[-+]/, '').split(/e/i)[0]!;
  const digits = mantissa.replace('.', '').replace(/^0+/, '');
  return (mantissa.includes('.') ? digits : digits.replace(/0+$/, '')).length;
}
export function fragmentFailures(s: Seen, where: string): string[] {
  const numbers = viewNumbersOf(s.hash);
  if (!numbers) return [`${where}: the address's fragment is "${s.hash}", not #view=`];
  const f: string[] = [];
  if (numbers.length !== 3) f.push(`${where}: #view= writes ${numbers.length} numbers for a flat view, not 3: ${s.hash}`);
  for (const n of numbers) if (!Number.isFinite(Number(n)) || significantDigits(n) > 6) f.push(`${where}: #view= writes "${n}", not a number of at most 6 significant digits`);
  if (numbers.length === 3) {
    const [x, y, zoom] = numbers.map(Number) as [number, number, number];
    f.push(...viewDifferences(flatViewOf(s, where), { x, y, zoom }, `${where}: the link's #view=`, 'where probe().view reads'));
  }
  return f;
}

function framing(place: Place): FlatView & { view_width: number } {
  const [x, y, w, h] = place.bounds!;
  const width = 1.2 * Math.max(w, (h * SIZE[0]) / SIZE[1]);
  const zoom = Math.min(ZOOM_BOUNDS[1], Math.max(ZOOM_BOUNDS[0], SIZE[0] / width));
  return { x: x + w / 2, y: y + h / 2, zoom, view_width: SIZE[0] / zoom };
}
export function framingFailures(s: Seen, place: Place, where: string): string[] {
  const want = framing(place);
  const v = flatViewOf(s, where);
  const got = { ...v, view_width: cameraOf(s, where).view_width };
  return (['x', 'y', 'zoom', 'view_width'] as const).filter((k) => !(Math.abs(got[k] - want[k]) <= TOLERANCE))
    .map((k) => `${where}: the view's ${k} is ${got[k]}, where framing ${place.name}'s bounds ${JSON.stringify(place.bounds)} puts it at ${want[k]}`);
}

async function boxOf(tab: Tab, selector: string): Promise<{ x: number; y: number }> {
  const b = await tab.evaluate<{ x: number; y: number } | null>(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return null;
    e.scrollIntoView({ block: 'center', inline: 'center' }); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  expect(b, `the page shows ${selector}`).not.toBeNull();
  return b!;
}
const mouse = (tab: Tab, type: string, x: number, y: number, buttons: number): Promise<Record<string, unknown>> =>
  sendToPage(tab, 'Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: type === 'mouseMoved' ? 0 : 1 });
export async function clickOn(tab: Tab, selector: string): Promise<void> {
  const { x, y } = await boxOf(tab, selector);
  await mouse(tab, 'mousePressed', x, y, 1);
  await mouse(tab, 'mouseReleased', x, y, 0);
}
export async function panAndZoom(tab: Tab): Promise<void> {
  const { x, y } = await boxOf(tab, 'deep-player canvas');
  await mouse(tab, 'mousePressed', x, y, 1);
  for (let i = 1; i <= 12; i++) { await mouse(tab, 'mouseMoved', x - 10 * i, y - 6 * i, 1); await sleep(16); }
  await mouse(tab, 'mouseReleased', x - 120, y - 72, 0);
  await sleep(100);
  await sendToPage(tab, 'Input.dispatchMouseEvent', { type: 'mouseWheel', x: x + 100, y: y + 50, deltaX: 0, deltaY: -100 });
}

export async function typeText(tab: Tab, text: string): Promise<void> {
  for (const ch of text) {
    const key = { key: ch, code: `Key${ch.toUpperCase()}`, windowsVirtualKeyCode: ch.toUpperCase().charCodeAt(0) };
    await sendToPage(tab, 'Input.dispatchKeyEvent', { type: 'keyDown', text: ch, unmodifiedText: ch, ...key });
    await sendToPage(tab, 'Input.dispatchKeyEvent', { type: 'keyUp', ...key });
    await sleep(40);
  }
}
export async function pressEnter(tab: Tab): Promise<void> {
  const key = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 };
  await sendToPage(tab, 'Input.dispatchKeyEvent', { type: 'keyDown', text: '\r', unmodifiedText: '\r', ...key });
  await sendToPage(tab, 'Input.dispatchKeyEvent', { type: 'keyUp', ...key });
}
export async function clearField(tab: Tab, selector: string): Promise<void> {
  await clickOn(tab, selector);
  const all = { key: 'a', code: 'KeyA', modifiers: 4, windowsVirtualKeyCode: 65 };
  await sendToPage(tab, 'Input.dispatchKeyEvent', { type: 'keyDown', commands: ['selectAll'], ...all });
  await sendToPage(tab, 'Input.dispatchKeyEvent', { type: 'keyUp', ...all });
  const back = { key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 };
  await sendToPage(tab, 'Input.dispatchKeyEvent', { type: 'keyDown', ...back });
  await sendToPage(tab, 'Input.dispatchKeyEvent', { type: 'keyUp', ...back });
}
export async function optionsListed(tab: Tab): Promise<string[]> {
  await sleep(500);
  return tab.evaluate<string[]>(`[...document.querySelectorAll('[data-deep-goto-list] [role=option]')].filter((e) => !e.hidden && e.getClientRects().length > 0).map((e) => (e.textContent || '').trim())`);
}
export const noticesOf = (tab: Tab, kind: string): Promise<string[]> =>
  tab.evaluate<string[]>(`[...document.querySelectorAll('[data-deep-notice=${JSON.stringify(kind)}]')].map((e) => (e.textContent || '').trim())`);
export const pageHas = (tab: Tab, selector: string): Promise<boolean> => tab.evaluate<boolean>(`!!document.querySelector(${JSON.stringify(selector)})`);

export async function allowClipboard(page: Played): Promise<void> {
  await sendToBrowser(page.tab, 'Browser.grantPermissions', { origin: page.server.origin, permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'] });
  await sendToPage(page.tab, 'Emulation.setFocusEmulationEnabled', { enabled: true });
}
export async function refuseClipboard(page: Played): Promise<void> {
  await sendToBrowser(page.tab, 'Browser.setPermission', { origin: page.server.origin, permission: { name: 'clipboard-write' }, setting: 'denied' });
  await sendToPage(page.tab, 'Emulation.setFocusEmulationEnabled', { enabled: true });
}
export const clipboardText = (tab: Tab): Promise<string> => tab.evaluate<string>('navigator.clipboard.readText()');

export async function wholePageScreenshot(tab: Tab): Promise<Buffer> {
  await sendToPage(tab, 'Page.bringToFront');
  const { cssContentSize } = await sendToPage(tab, 'Page.getLayoutMetrics') as { cssContentSize: { width: number; height: number } };
  const clip = { x: 0, y: 0, width: Math.ceil(cssContentSize.width), height: Math.ceil(cssContentSize.height), scale: 1 };
  const shot = await sendToPage(tab, 'Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip });
  return Buffer.from(String(shot['data']), 'base64');
}

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tempDir } from '../16/helpers.ts';
import { App, axFlat, blocked, CHOICE, DAY, inboxRows, PROJECT, SECOND, sleep, type AskSpec, type AxNode, type World } from '../1806/helpers.ts';

export {
  App, blocked, cleanup, finishWorld, inconclusive, MINUTE, PROJECT, realWindowAccess, SECOND, sha256, sleep, world, type World,
} from '../1806/helpers.ts';

export const SUITE = new URL('.', import.meta.url).pathname;

export const ID = {
  overlap: '#5213.1361a177',
  shown: '#5213.da0ee4f9',
} as const;

export const PLANT = 'projects-at-fixed-height';

const TITLES = ['Release notes', 'Search index', 'Order history', 'Price list', 'Stock counts', 'Gift cards', 'Coupons', 'Reviews'];

export const asksOpen = (n: number): AskSpec[] =>
  TITLES.slice(0, n).map((title, i) => ({ key: `ask${i + 1}`, title, question: `Which store keeps the ${title.toLowerCase()}?`, ...CHOICE, due: 2 * DAY }));

export interface Box { id: string; name: string; frame: number[] }
export interface Sidebar { rows: Box[]; label: Box | null }

const ROW = /^ask:[0-9A-Z]{26}$/;
const boxOf = (n: AxNode): Box => ({ id: n.identifier ?? '', name: (n.description ?? n.title ?? n.value ?? '').replace(/\s+/g, ' ').trim(), frame: n.frame });
const at = (f: number[]): string => `[${f.map((v) => Math.round(v * 10) / 10).join(', ')}]`;
const across = (a: number[], b: number[]): boolean =>
  a[0]! < b[0]! + b[2]! - 0.5 && b[0]! < a[0]! + a[2]! - 0.5 && a[1]! < b[1]! + b[3]! - 0.5 && b[1]! < a[1]! + a[3]! - 0.5;

export async function sidebarOf(app: App): Promise<Sidebar> {
  const list = (await app.nodes()).find((n) => n.identifier === 'list');
  const nodes = list ? axFlat(list) : [];
  const label = nodes.find((n) => n.identifier === `heading:${PROJECT}`);
  return { rows: nodes.filter((n) => ROW.test(n.identifier ?? '')).map(boxOf), label: label ? boxOf(label) : null };
}

const missingFrom = (s: Sidebar, w: World): string[] => [
  ...Object.values(w.asks).filter((a) => !s.rows.some((r) => r.id === a.handle)).map((a) => `the Needs you row ${a.handle} ("${a.question}")`),
  ...(s.label ? [] : [`the project label heading:${PROJECT}`]),
  ...[...s.rows, ...(s.label ? [s.label] : [])].filter((b) => !(b.frame[2]! > 0 && b.frame[3]! > 0)).map((b) => `a frame for ${b.id} (it reads ${at(b.frame)})`),
];

export const overlapsIn = (s: Sidebar, raised: number): string[] =>
  s.label ? s.rows.filter((r) => across(r.frame, s.label!.frame)).map((r) =>
    `with ${s.rows.length} asks in Needs you (${raised} raised by the world, the rest by the hub), the row "${r.name}" (${r.id}) at ${at(r.frame)} overlaps the project label "${s.label!.name}" at ${at(s.label!.frame)}`) : [];

export async function sidebarOnceItHoldsTheWorld(app: App, w: World, ms = 60 * SECOND): Promise<Sidebar> {
  const by = Date.now() + ms;
  for (;;) {
    const s = await sidebarOf(app);
    const missing = missingFrom(s, w);
    if (!missing.length) return s;
    if (Date.now() > by) blocked(`the real app's list never drew ${missing.join(', ')} in ${ms / 1000} s; it drew rows ${s.rows.map((r) => r.id).join(', ') || 'none'} (${app.stderr().slice(-300)})`);
    await sleep(300);
  }
}

export async function overlapsWhileTheListSettles(app: App, w: World, ms = 20 * SECOND): Promise<string[]> {
  const raised = Object.keys(w.asks).length;
  const found = new Map<string, string>();
  const read = async (): Promise<Sidebar> => {
    const s = await sidebarOf(app);
    if (!missingFrom(s, w).length) for (const said of overlapsIn(s, raised)) found.set(said.replace(/ at \[.*$/, ''), said);
    return s;
  };
  let s = await sidebarOnceItHoldsTheWorld(app, w);
  const by = Date.now() + ms;
  while (Date.now() < by) {
    s = await read();
    await sleep(500);
  }
  const open = (await inboxRows(w)).map((r) => String(r.id));
  const unlisted = (): string[] => [...missingFrom(s, w), ...open.filter((id) => !s.rows.some((r) => r.id === id)).map((id) => `a Needs you row for the record's open ask ${id}`)];
  for (let i = 0; i < 20 && unlisted().length; i++) {
    s = await read();
    if (unlisted().length) await sleep(500);
  }
  if (unlisted().length) blocked(`the settled list misses ${unlisted().join(', ')}`);
  return [...found.values()];
}

export const screensDir = (): string => {
  const dir = process.env.DA5213_SCREENS ?? join(tempDir(), 'screens');
  mkdirSync(dir, { recursive: true });
  return dir;
};

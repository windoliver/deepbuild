import { describe, expect, it } from 'vitest';
import { byId, driveBinary, flat, MIN, Replica, requireMacos, sessionAt, SESSIONS, useCleanup, type Snapshot, type SNode } from '../1462/helpers.ts';

useCleanup();
const ID = '#5094.75b3bd48';
const CART = SESSIONS.A;
const CART_LINE = `${CART.title} · needs you`;

interface Run { text: string; bounds: number[] }
const within = (b: number[], box: number[]): boolean => b[0]! >= box[0]! - 1 && b[1]! >= box[1]! - 1 && b[0]! + b[2]! <= box[0]! + box[2]! + 1 && b[1]! + b[3]! <= box[1]! + box[3]! + 1;
const withoutMark = (name: string): string => name.replace(/^[^\p{L}\p{N}]+\s+/u, '');

async function pageOf(id: string): Promise<{ s: Snapshot; page: SNode }> {
  requireMacos();
  const r = await Replica.on(await driveBinary());
  try {
    await r.open(sessionAt(id));
    await r.pass(500);
    const s = (await r.see()).snapshot;
    const page = byId(s, sessionAt(id));
    if (!page) throw Error(`the window shows no page ${sessionAt(id)} after opening it`);
    return { s, page };
  } finally {
    await r.stop();
  }
}

const statusLines = (page: SNode, title: string): string[] => flat(page).filter((n) => n.role !== 'text_run').map((n) => n.name ?? '').filter((name) => withoutMark(name).startsWith(`${title} · `));
const drawnRuns = (s: Snapshot, page: SNode): string[] => ((s as Snapshot & { runs?: Run[] }).runs ?? []).filter((r) => within(r.bounds, page.bounds)).map((r) => r.text.trim());
const repeated = (lines: readonly string[]): string[] => [...new Set(lines.filter((line, i) => lines.indexOf(line) !== i))];

describe(`${ID} a session page draws its status line once`, () => {
  it(`${ID} the Cart totals page reads "${CART_LINE}" on one line, never two identical status lines`, async () => {
    const { s, page } = await pageOf(CART.id);
    const lines = statusLines(page, CART.title);
    expect(lines.map(withoutMark), `the page's status lines: ${JSON.stringify(lines)}`).toContain(CART_LINE);
    expect(repeated(lines), `the page's status lines: ${JSON.stringify(lines)}`).toEqual([]);
    expect(drawnRuns(s, page).filter((text) => text === CART_LINE), `the page draws "${CART_LINE}" more than once`).toHaveLength(1);
  }, 30 * MIN);

  it(`${ID} no session page of the fixture draws two identical status lines`, async () => {
    const out: string[] = [];
    for (const session of Object.values(SESSIONS)) {
      const { s, page } = await pageOf(session.id);
      const twice = repeated(statusLines(page, session.title));
      if (twice.length) out.push(`${sessionAt(session.id)} (${session.title}) reads ${JSON.stringify(twice)} on two of its nodes`);
      const drawnTwice = repeated(drawnRuns(s, page).filter((text) => text.startsWith(`${session.title} · `)));
      if (drawnTwice.length) out.push(`${sessionAt(session.id)} (${session.title}) draws ${JSON.stringify(drawnTwice)} twice`);
    }
    expect(out).toEqual([]);
  }, 30 * MIN);
});

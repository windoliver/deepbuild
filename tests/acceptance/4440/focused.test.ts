import { readFileSync } from 'node:fs';
import { afterAll, describe, expect, it } from 'vitest';
import { cleanup, Drive, makeWorld, type SessionSpec, type World } from '../1463/helpers.ts';
import { ID, MIN, PLANT, replicaBinaries } from './helpers.ts';

afterAll(cleanup, MIN);

const DAY = 86_400_000;
const SPECS: SessionSpec[] = [
  { key: 'cart', repo: 'shop', title: 'Cart totals', calls: 1, stop: true, asks: [{ kind: 'choice', question: 'Which store keeps the cart totals?', options: [['sqlite', 'SQLite'], ['files', 'Plain files']], default: 'sqlite', deadline: (at) => at + DAY }] },
  { key: 'notes', repo: 'docs', title: 'Release notes', calls: 1, stop: true, asks: [{ kind: 'taste', question: 'Which heading opens the release notes?', options: [['short', 'A short heading'], ['long', 'A long heading']], default: 'short', deadline: (at) => at + DAY }] },
];
const FLICKS_PER_SECOND = 705_600_000;

interface Banner { ask: string | null; session: string; text: string }

let made: Promise<World> | undefined;
const world = (): Promise<World> => (made ??= makeWorld(SPECS));

async function bannersInKeyWindow(w: World, page: string | null, plant?: string): Promise<Banner[]> {
  const bins = replicaBinaries();
  const drive = await Drive.start(plant ? bins.plants : bins.plain, w.home, plant);
  try {
    await drive.must({ call: 'launch', launch: { from: 'record_copy' } });
    if (page) await drive.must({ call: 'open', open: { address: page } });
    await drive.must({ call: 'wait_for', wait_for: { t: 4 * FLICKS_PER_SECOND }, timeout: 10_000 });
    const closed = await drive.must({ call: 'close' });
    return (JSON.parse(readFileSync(String(closed.trace.path), 'utf8')) as { notifications: Banner[] }).notifications;
  } finally {
    await drive.stop();
  }
}

const askBanners = (posted: Banner[], w: World): Banner[] => posted.filter((n) => w.asks.some((a) => a.handle === n.ask));

describe(`AC4 ${ID.interrupt} With the DeepBuild window focused, an ask that comes due posts 0 OS notification banners`, () => {
  it(`${ID.interrupt} the key window showing the Needs you list: asks from two sessions come due and the replica posts no banner`, async () => {
    const w = await world();
    const posted = await bannersInKeyWindow(w, null);
    expect(askBanners(posted, w), 'OS banners posted for the asks while the window was key on the list').toEqual([]);
  }, 30 * MIN);

  it(`${ID.interrupt} the key window showing one session's page: the other session's ask comes due and the replica posts no banner`, async () => {
    const w = await world();
    const [shown, other] = w.sessions;
    const posted = await bannersInKeyWindow(w, `session/${shown!.id}`);
    const otherAsk = w.asks.find((a) => a.session === other!.id)!;
    expect(askBanners(posted, w), `OS banners posted while the window was key on ${shown!.title}'s page, ${otherAsk.handle} from ${other!.title} among the asks`).toEqual([]);
  }, 30 * MIN);

  it(`${ID.interrupt} wrong program: a notifier that posts an OS banner while the window is key on the list (${PLANT.bannerWhileFocused}) fails`, async () => {
    const w = await world();
    const posted = await bannersInKeyWindow(w, null, PLANT.bannerWhileFocused);
    expect(askBanners(posted, w).length, `the planted notifier must post a banner the judge refuses: it posted ${JSON.stringify(posted).slice(0, 400)}`).toBeGreaterThan(0);
  }, 30 * MIN);
});

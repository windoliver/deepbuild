import { readFileSync } from 'node:fs';
import { afterAll, describe, expect, it } from 'vitest';
import { cleanup, Drive, makeWorld, type SessionSpec, type World } from '../../1463/helpers.ts';
import { ID, MIN, PLANT, replicaBinaries } from '../helpers.ts';

afterAll(cleanup, MIN);

const DAY = 86_400_000;
const FLICKS_PER_SECOND = 705_600_000;
const SPECS: SessionSpec[] = [
  { key: 'cart', repo: 'shop', title: 'Cart totals', calls: 1, stop: true, asks: [{ kind: 'choice', question: 'Which store keeps the cart totals?', options: [['sqlite', 'SQLite'], ['files', 'Plain files']], default: 'sqlite', deadline: (at) => at + DAY }] },
  { key: 'notes', repo: 'docs', title: 'Release notes', calls: 1, stop: true, asks: [{ kind: 'taste', question: 'Which heading opens the release notes?', options: [['short', 'A short heading'], ['long', 'A long heading']], default: 'short', deadline: (at) => at + DAY }] },
];

interface Banner { ask: string | null; session: string; text: string }
interface Replica { focused: boolean; page?: string; plant?: string }

let made: Promise<World> | undefined;
const world = (): Promise<World> => (made ??= Promise.resolve().then(() => { replicaBinaries(); return makeWorld(SPECS); }));

async function askBannersPostedInReplica(w: World, replica: Replica): Promise<Banner[]> {
  const bins = replicaBinaries();
  const drive = await Drive.start(replica.plant ? bins.plants : bins.plain, w.home, replica.plant);
  try {
    await drive.must({ call: 'launch', launch: { from: 'record_copy', ...(replica.focused ? { focused: true } : {}) } });
    if (replica.page) await drive.must({ call: 'open', open: { address: replica.page } });
    await drive.must({ call: 'wait_for', wait_for: { t: 4 * FLICKS_PER_SECOND }, timeout: 10_000 });
    const closed = await drive.must({ call: 'close' });
    const posted = (JSON.parse(readFileSync(String(closed.trace.path), 'utf8')) as { notifications: Banner[] }).notifications;
    return posted.filter((n) => w.asks.some((a) => a.handle === n.ask));
  } finally {
    await drive.stop();
  }
}

function sessionShownAndOtherAsk(w: World): { shown: World['sessions'][number]; otherAsk: World['asks'][number] } {
  const [shown, other] = w.sessions;
  return { shown: shown!, otherAsk: w.asks.find((a) => a.session === other!.id)! };
}

describe(`AC4 ${ID.interrupt} A replica launched with focused: true stands for a focused DeepBuild window, and an ask that comes due posts 0 OS banners`, () => {
  it(`${ID.interrupt} focused replica on the Needs you list: asks from two sessions come due and no OS banner posts`, async () => {
    const w = await world();
    const posted = await askBannersPostedInReplica(w, { focused: true });
    expect(posted, 'OS banners posted for the asks while the focused window showed the list').toEqual([]);
  }, 30 * MIN);

  it(`${ID.interrupt} focused replica on one session's page: the other session's ask comes due and no OS banner posts`, async () => {
    const w = await world();
    const { shown, otherAsk } = sessionShownAndOtherAsk(w);
    const posted = await askBannersPostedInReplica(w, { focused: true, page: `session/${shown.id}` });
    expect(posted, `OS banners posted while the focused window showed ${shown.title}'s page, ${otherAsk.handle} from the other session among the asks`).toEqual([]);
  }, 30 * MIN);

  it(`${ID.interrupt} wrong program: a notifier that posts an OS banner in a focused replica on the list (${PLANT.bannerWhileFocused}) fails`, async () => {
    const w = await world();
    const posted = await askBannersPostedInReplica(w, { focused: true, plant: PLANT.bannerWhileFocused });
    expect(posted.length, 'the planted notifier must post a banner the judge refuses').toBeGreaterThan(0);
  }, 30 * MIN);
});

describe(`AC4 ${ID.interrupt} A replica launched without focused keeps the base's notification rule`, () => {
  it(`${ID.interrupt} replica launched without focused on one session's page: the other session's ask still posts its OS banner`, async () => {
    const w = await world();
    const { shown, otherAsk } = sessionShownAndOtherAsk(w);
    const posted = await askBannersPostedInReplica(w, { focused: false, page: `session/${shown.id}` });
    expect(posted.map((n) => n.ask), `OS banners posted while the unfocused replica showed ${shown.title}'s page`).toContain(otherAsk.handle);
  }, 30 * MIN);
});

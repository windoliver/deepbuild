import { test } from 'vitest';
import { approveMatching, differenceAsks, MIN, must, mustFail, named, openShop, passOf, planOf, plantListed, SAME_ON_BOTH, type Line, type World } from './helpers.ts';

const TEN: Record<string, string> = {
  'Crème Brûlée': 'creme-brulee', 'Café au Lait': 'cafe-au-lait', 'Jalapeño Popper': 'jalapeno-popper', 'Piñata Party': 'pinata-party', 'Smörgåsbord Board': 'smorgasbord-board',
  'Façade Paint': 'facade-paint', 'Naïve Guess': 'naive-guess', 'Señor Taco': 'senor-taco', 'Voilà Soup': 'voila-soup', 'Noël Tree': 'noel-tree',
};
const RECORDING = [...Object.entries(TEN).map(([request, answer]) => ({ request, answer })), { request: SAME_ON_BOTH, answer: 'hello-world' }];
const PLANT = 'difference-ask-each';

async function judgeOneAskWithTenRows(w: World, run: Line): Promise<void> {
  const events = await w.events();
  const rows = (run.differences?.proposed ?? []) as Line[];
  const asks = [...new Set([...rows.map((r) => String(r.ask)), ...differenceAsks(events)])];
  must(asks.length === 1, `ten differences found in one pass raised ${asks.length} asks (${asks.join(', ')}), not one ask with ten rows`);
  const numbers = rows.map((r) => Number(r.row)).sort((a, b) => a - b);
  must(rows.length === 10 && rows.every((r) => TEN[String(r.request)] === r.answer) && new Set(rows.map((r) => r.request)).size === 10 && numbers.every((n, i) => n === i + 1), `${asks[0]} holds the ten differing requests as rows 1 to 10, each with the recorded answer: ${JSON.stringify(rows)}`);
  const steps = (planOf(events, asks[0]!)?.steps ?? []) as Line[];
  must(steps.length === 10 && steps.every((s, i) => rows.some((r) => r.row === i + 1 && s.changes[0] === r.check && String(s.does).includes(String(r.request)))), `${asks[0]}'s newest plan.proposed has one step a row, in the page's order: ${JSON.stringify(steps)}`);
  must(run.differences.requests === RECORDING.length, `the pass compared all ${RECORDING.length} recorded requests, not ${run.differences.requests}`);
}

test(named(5), async () => {
  const shop = await openShop({ recording: RECORDING });
  await judgeOneAskWithTenRows(shop.w, await passOf(shop.w, await approveMatching(shop, '#100')));

  must(plantListed(PLANT), `packages/hub/src/plant.ts lists no planted hub ${PLANT}`);
  const planted = await openShop({ recording: RECORDING, plant: PLANT });
  const plantedRun = await passOf(planted.w, await approveMatching(planted, '#100'));
  await mustFail(`the planted hub (DEEP_HUB_PLANT=${PLANT})`, () => judgeOneAskWithTenRows(planted.w, plantedRun), ['raised 10 asks']);
}, 150 * MIN);

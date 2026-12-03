import { describe, it } from 'vitest';
import { CARDS_PATH } from './fixtures.ts';
import { AC, FULL, LEAK, TIMEOUT, failsNaming, none, secretHandFailures, serveCards, useBuilds, useChildren, useTemp } from './helpers.ts';

const builds = useBuilds({ show: [FULL] });
useChildren();
const temp = useTemp();

describe(`${AC[4]} a server that broadcasts full state fails criterion 1 on the socket capture`, () => {
  it(`${AC[4]} the shipped server passes criterion 1's judgement, and the planted server_broadcasts_full_state fails it with ${LEAK} naming player 1, ${CARDS_PATH} and another player's index`, async () => {
    const shipped = await serveCards(builds.show(), temp(), 'AC4 shipped server');
    none(secretHandFailures(shipped, 'AC4 shipped'), 'the shipped server strips other hands');
    const planted = await serveCards(builds.show(), temp(), 'AC4 planted server', 'server_broadcasts_full_state');
    failsNaming(secretHandFailures(planted, 'AC4 planted'), [/net\.visibility_leak/, /player: 1\b/, /array_path: hand\.cards\b/, /index: (?:[5-9]|1\d)\b/], 'the planted server that broadcasts full state');
  }, TIMEOUT);
});

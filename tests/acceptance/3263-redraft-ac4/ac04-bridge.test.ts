import { describe, it } from 'vitest';
import { CLEAN, DECK, DEFAULT_KINDS, DROP, NODE, POST, TWIN, fixtureFacts, linkFrom } from './graph.ts';
import { PAIR, TIMEOUT, admittedFailures, bridgeWorld, check, issuesOf, none, physics, prebuild, reach, registered } from './helpers.ts';
import { SKIPPED, inconclusiveWrong, passedWrong, skippedWrong, unjoinedWrong } from './judges.ts';

prebuild();

const ID = 'AC4 #3263.a50d3e46';
const FIXTURE = 'the bridge world and its twin, by this suite\'s own search over the graph it gives: the pair is joined; with the bridge\'s nodes blocked it is not; in the twin it is, by the drop link alone; and over walk links alone it is not';

describe(`${ID} a nav.reach need holds a pair to its bridge: with the bridge's nodes blocked no route may join it`, () => {
  it(`${ID} on a world with a goal across a gap and one bridge, through: [bridge] passes; its twin with a drop link that lands past the bridge fails nav.skipped, naming the pair, a route that stays off the bridge and the link; and the same twin with kinds: [walk] passes`, () => {
    none(fixtureFacts(registered()), FIXTURE);
    const w = bridgeWorld();
    const [checked, bridged, dropped, walked] = physics([check(w), reach(w, CLEAN), reach(w, TWIN), reach(w, TWIN, { kinds: ['walk'] })]);
    none(admittedFailures(issuesOf(checked!, 'the bridge world')), 'the bridge world is a world the physics module builds: its document check raises no error');
    none(passedWrong(bridged, PAIR), 'on the bridge world, nav.reach with needs: [{start, goal, through: [bridge]}] passes: the pair is joined, and with the bridge\'s nodes blocked no route joins it');
    none(
      skippedWrong(dropped, { graph: TWIN, pair: PAIR, from: NODE.start, to: NODE.goal, kinds: DEFAULT_KINDS, closed: DECK, link: linkFrom(TWIN, DROP.a, DROP.b) }),
      `the twin, whose graph holds one more link, a drop link that lands past the bridge, fails ${SKIPPED} once: the failure names the pair and a route from the start's node to the goal's, link by link, that crosses no node on the bridge, and its links name the drop link`,
    );
    none(passedWrong(walked, PAIR), 'the same twin with kinds: [walk] passes: the drop link is in the graph and not followed');
  }, TIMEOUT);

  it(`${ID} on the same fixture, a pair the plain search doesn't join stays one failure and its need isn't judged, and a need whose through holds no node of the graph is INCONCLUSIVE, naming it, never PASS`, () => {
    none(fixtureFacts(registered()), `${FIXTURE}; over drop links alone the search from the start reaches no other node; and no node lies inside the post`);
    const w = bridgeWorld();
    const [unjoined, unsure] = physics([reach(w, TWIN, { kinds: ['drop'], through: [POST] }), reach(w, CLEAN, { through: [POST] })]);
    none(unjoinedWrong(unjoined, PAIR), `the twin with kinds: [drop], over which the plain search doesn't join the pair, fails with one failure that names the pair and isn't ${SKIPPED}, and its need, through: [post], is named nowhere`);
    none(inconclusiveWrong(unsure, PAIR, [POST]), 'on the bridge world, the need through: [post], an item no node of the graph lies inside, reads INCONCLUSIVE, naming the need by its pair and its through, with the pair joined and nothing failing: never PASS');
  }, TIMEOUT);
});

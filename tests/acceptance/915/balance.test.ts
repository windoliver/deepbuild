import { describe, expect, it } from 'vitest';
import {
  AC, BALANCE, FULL, KIND_RULES_CHECK, SOURCE, SPAN_S, TIMEOUT, brief, claimId, claimOf, docId, entriesOf, fl, flowRun, gapOf, isRule, lampFilm, namesId, presented,
  raised, reqId, rowOf, show, timeOf, useBuilds, useFolders, verdict, type JsonObject,
} from './helpers.ts';

const bin = useBuilds([FULL]);
const folder = useFolders();
const [SHORT, STORED] = [docId(3), docId(30)];
const PLANTED = { lamp: 60, light: 6, thermal: 50 };

describe(`${AC[3]} flow.balance holds every node to its outflow plus its store`, () => {
  it(`${AC[3]} a planted graph whose sinks read 6 W and 50 W fails flow.balance, INVALID, naming the source node, the sample time and the 4 W gap; with the source declaring a store of 4 W it passes`, () => {
    const claims = { [claimId(1)]: claimOf(SHORT, reqId(1), KIND_RULES_CHECK), [claimId(2)]: claimOf(STORED, reqId(2), KIND_RULES_CHECK) };
    const [short, stored, v1, v2] = flowRun(bin(FULL), folder(), [SHORT, STORED], claims, [
      show(SHORT, lampFilm('Sinks short by 4 W', PLANTED)), show(STORED, lampFilm('Sinks short by the 4 W the lamp stores', PLANTED, { store: { [SOURCE]: 4 } })),
      verdict(claimId(1)), verdict(claimId(2)),
    ]);
    const row = rowOf(v1!, reqId(1), 'the graph short by 4 W');
    expect(row.result, `a node out of balance is INVALID: ${brief(row.raw, 2500)}`).toBe('INVALID');
    const found = entriesOf(short!, row).filter((e) => isRule(e, BALANCE));
    expect(found.length, `${BALANCE} is raised: ${brief(entriesOf(short!, row), 2500)}`).toBeGreaterThan(0);
    const naming = (e: JsonObject): boolean => {
      const t = timeOf(e);
      return namesId(e, SOURCE) && gapOf(e, 4) && t !== null && t >= 0 && t <= fl(SPAN_S);
    };
    expect(found.some(naming), `${BALANCE} names the source node ${SOURCE}, a sample time within the film and the 4 W gap: ${brief(found, 2500)}`).toBe(true);

    presented(stored!, 'the graph whose source stores 4 W');
    const passed = rowOf(v2!, reqId(2), 'the graph whose source stores 4 W');
    expect(passed.result, `with a store of 4 W at ${SOURCE} the graph balances: ${brief(passed.raw, 2500)}`).toBe('PASS');
    expect(raised(passed).map((i) => brief(i.raw, 600)), 'and raises nothing').toEqual([]);
  }, TIMEOUT);
});

import { afterAll, expect, it } from 'vitest';
import { session } from '../63/corpus.ts';
import { cleanup } from '../63/helpers.ts';
import { openWorld } from '../63/world.ts';
import { leftOutProblems } from './checks.ts';
import { answerInWords, countOf, deepRead, raiseChoice } from './world.ts';

afterAll(cleanup);

const ASKS = 45;

it('#1030.f135d097 a session with 45 asks lists 20 links, says 25 were left out and gives a cursor that lists them, and the slice stays under the cap', async () => {
  const asking = session(1045, { project: 'api', count: 30, size: 1000 });
  const w = await openWorld();
  try {
    await w.seed([asking]);
    const asks: string[] = [];
    for (let n = 1; n <= ASKS; n++) {
      const ask = await raiseChoice(w, asking, `Table ${n} of the api store: keep it on SQLite, where the importer wrote its rows and the nightly report already reads them, or move it to plain files?`);
      await answerInWords(w, ask, `Keep table ${n} on SQLite until the report moves.`);
      asks.push(ask);
    }
    await w.record.sync();
    const id = asking.handle.slice('session:'.length);
    const raised = await countOf(w, 'SELECT count(*) AS n FROM asks WHERE session_id = ?', [id]);
    const decided = await countOf(w, 'SELECT count(*) AS n FROM decisions', []);
    if (raised !== ASKS || decided !== 0) throw Error(`BLOCKED: the fixture session holds ${raised} asks and the record ${decided} decisions, not ${ASKS} and none`);

    expect(leftOutProblems(deepRead(w.root), asking.handle, asks), `deep read ${asking.handle} --slice --json, and the cursor it gives`).toEqual([]);
  } finally {
    await w.close();
  }
}, 900_000);

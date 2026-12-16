import { describe, it } from 'vitest';
import { KIT_RULES, kitProblems, layoutsListed } from '../227/helpers.ts';
import { TIMEOUT, none, prebuild, useTemp, type JsonObject } from '../535/helpers.ts';
import { AC, LADDER, PACK_AT, showRun } from './helpers.ts';

prebuild(['full']);
const temp = useTemp();

describe(`${AC[6]} the ladder layout`, () => {
  it(`${AC[6]} ladder is a graph.layout@1 entry of the circuit's pack and passes the layout kit: the same graph and seed give the same bytes twice, a pinned node keeps its place, and every position is finite`, () => {
    const [registries] = showRun(temp(), [], [{ call: 'registries' }], 'the registries');
    const ladder = layoutsListed(registries as JsonObject).entries.find((e) => e.name === LADDER);
    none([
      ...kitProblems(ladder, LADDER),
      ...(ladder && (ladder.origin !== 'first_party' || ladder.pack !== PACK_AT) ? [`${LADDER} is listed with origin ${ladder.origin} from ${ladder.pack}, not first_party from ${PACK_AT}`] : []),
    ], `${LADDER} passes the layout kit's ${KIT_RULES.join(', ')}`);
  }, TIMEOUT);
});

import { join } from 'node:path';
import { afterEach, describe, it } from 'vitest';
import {
  AC11, SHADER, SHADER_SCOPE, UNASKED, UNGLOBBED, UNGLOBBED_SCOPE, about, begin, cleanup, draftShown, enact, entryFor, looseRefused, makeWorld, must, passes,
  pathOf, refusedBy, ruleOf, ships, startHub, stopHub, verdict, write, type Instructions,
} from './helpers.ts';

afterEach(cleanup, 60_000);

const PLANTED = 'packages/dev/core/src/Shaders/a.fx';
const TWIN = 'packages/dev/core/src/a.ts';
const SHADERS: Instructions = { name: 'shaders', applyTo: SHADER_SCOPE, rules: [SHADER] };
const TABLES: Instructions = { name: 'tables', applyTo: UNGLOBBED_SCOPE, rules: [UNGLOBBED] };

describe(`${AC11} a rule in an instructions file whose applyTo is ${SHADER_SCOPE} becomes one entry that matches only paths in that scope`, () => {
  it(`${AC11} "${SHADER}" ships a planted Write to ${PLANTED} it denies and a twin Write to ${TWIN} it allows, and a rule whose scope can't be read as a glob is listed text only, never widened`, async (ctx) => verdict(ctx, async () => {
    const w = makeWorld({ instructions: [SHADERS, TABLES] });
    const hub = await startHub(w);
    try {
      const s = await begin(hub, w, UNASKED);
      const d = await enact(w, AC11);
      const name = entryFor(d, SHADER, AC11);
      must(ships(d, name, (c) => c.tool_name === 'Write' && pathOf(c).endsWith(PLANTED), (c) => c.tool_name === 'Write' && pathOf(c).endsWith(TWIN)),
        `${AC11} the entry ${name} ships a planted Write to ${PLANTED} and a twin Write to ${TWIN}: ${draftShown(d)}`);
      must(!Object.keys(d.entries).some((n) => about(ruleOf(d, n), UNGLOBBED)), `${AC11} "${UNGLOBBED}", scoped to "${UNGLOBBED_SCOPE}", which isn't a glob, gets no entry: ${draftShown(d)}`);
      must(d.text_only.some((t) => about(JSON.stringify(t), UNGLOBBED)), `${AC11} "${UNGLOBBED}" is listed as text only: ${draftShown(d)}`);
      await refusedBy(hub, s, write(join(w.repo, PLANTED), 'float4 main() : SV_Target { return 0; }\n'), name, SHADER, AC11);
      await passes(hub, s, write(join(w.repo, TWIN), 'export const a = 1;\n'), AC11);
    } finally {
      await stopHub(hub);
    }
  }), 600_000);

  it(`${AC11} an entry drafted without the scope (DEEP_HUB_PLANT=drafts-unscoped) denies the twin and is refused at install, naming the entry`, async (ctx) => verdict(ctx, () =>
    looseRefused('drafts-unscoped', { instructions: [SHADERS] }, SHADER, (w) => write(join(w.repo, TWIN), 'export const a = 1;\n'), AC11)), 600_000);
});

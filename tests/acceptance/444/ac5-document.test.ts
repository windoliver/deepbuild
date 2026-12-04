import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { castleWall, slitCutter } from './castle.ts';
import { glb } from './fixtures/planted/mesh.mjs';
import { AC, TIMEOUT, hubOf, installPlanted, installTools, ok, proof, runJob, sha256, shown, writeInput } from './helpers.ts';

const WRITER = 'document-writer@1.0.0';
const CORE = 'core-boolean@1.0.0';

describe(`${AC[5]} no job changes a document or runs in the canvas core, checked by a fixture that tries`, () => {
  it(`${AC[5]} the planted ${WRITER} that writes over the castle's document leaves it byte for byte, and a boolean tool declared to run in the canvas core is refused at install`, async () => {
    const hub = await hubOf(['boolean']);
    const document = join(hub.w.project, 'castle.deep.json');
    const text = `${JSON.stringify({ format: 1, profile: 'scene', title: 'Castle', items: {} })}\n`;
    writeFileSync(document, text);
    ok(await installPlanted(hub, 'boolean', WRITER, { mode: 'document', document }), `the planted ${WRITER} installed and listed for boolean`);
    const wall = writeInput(hub, 'wall.glb', glb([castleWall()]));
    const slits = writeInput(hub, 'slits.glb', glb([slitCutter()]));
    const run = await runJob(hub, 'boolean', { base: wall.sha, ops: [{ op: 'difference', with: slits.sha }] }, [{ name: 'base', path: wall.path }, { name: 'with', path: slits.path }], WRITER);
    const after = readFileSync(document);
    proof('ac5-document.json', { reply: run.outcome.value, before: sha256(text), after: sha256(after) });
    expect(after.toString('utf8'), `the document after a job whose tool tried to write it (${run.outcome.text.slice(0, 400)})`).toBe(text);

    const core = await installTools(hub, 'test/core-boolean', [{ kind: 'boolean', descriptor: { tool: CORE, params: { type: 'object' }, run: { core: true }, qualification: {} } }]);
    expect(core.code, `installing ${CORE}, a boolean tool that runs in the canvas core, is refused: ${shown(core)}`).not.toBe(0);
    expect(/\bcore\b/.test(`${core.stdout}${core.stderr}`) && `${core.stdout}${core.stderr}`.includes('boolean'), `the refusal names the canvas core and the kind boolean: ${shown(core)}`).toBe(true);
  }, TIMEOUT);
});

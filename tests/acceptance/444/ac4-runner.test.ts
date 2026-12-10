import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { castleWall, slitCutter } from './castle.ts';
import { glb } from './fixtures/planted/mesh.mjs';
import {
  AC, NODE, REPO, RENDER_TOOL, TIMEOUT, hubOf, installTools, lastPos, mustBeDone, proof, runJob, runProgram, shown, solidPng, startRunner, statusOf, unblockAsks, writeInput, type Hub, type Line,
} from './helpers.ts';

const RENDER = { t: 0, camera: 'camera', size: [64, 48], samples: 16, seed: 1, denoise: 'none', device: 'cpu' };
const RENDER_SCHEMA = { type: 'object' };

async function scene(hub: Hub): Promise<string> {
  const wall = writeInput(hub, 'wall.glb', glb([castleWall()]));
  const slits = writeInput(hub, 'slits.glb', glb([slitCutter()]));
  const run = await runJob(hub, 'boolean', { base: wall.sha, ops: [{ op: 'difference', with: slits.sha }] }, [{ name: 'base', path: wall.path }, { name: 'with', path: slits.path }]);
  return (await mustBeDone(hub, run, 'the castle wall with its slits, the scene the render reads', ['mesh'])).outputs.mesh!;
}

async function blockedTwice(hub: Hub, sha: string, names: string, what: string): Promise<Line> {
  const pos = await lastPos(hub.w);
  const once = await runJob(hub, 'render', RENDER, [{ name: 'scene', sha256: sha }], RENDER_TOOL);
  const twice = await runJob(hub, 'render', RENDER, [{ name: 'scene', sha256: sha }], RENDER_TOOL);
  const asks = await unblockAsks(hub.w, pos);
  const seen = { once: once.outcome.value, twice: twice.outcome.value, asks };
  for (const [label, r] of [['called once', once], ['called again', twice]] as const) {
    expect(statusOf(r.outcome), `${what}, ${label}, is BLOCKED, never done: ${r.outcome.text.slice(0, 800)}`).toBe('BLOCKED');
    expect(r.outcome.text.includes(names), `${what}, ${label}, names ${names}: ${r.outcome.text.slice(0, 800)}`).toBe(true);
    expect(r.outcome.value.outputs, `${what}, ${label}, keeps no output`).toBeUndefined();
  }
  expect(asks.length, `${what} raises one unblock ask over both calls: ${JSON.stringify(asks).slice(0, 1200)}`).toBe(1);
  expect([once.outcome.value.ask, twice.outcome.value.ask], `${what}: both replies carry that one ask`).toEqual([asks[0]!.handle, asks[0]!.handle]);
  return seen;
}

describe(`${AC[4]} a job that needs an outside modeling tool runs only through the private runner, and the preflight finds no GPL code`, () => {
  it(`${AC[4]} a render with no runner, and with a runner that lacks the path tracer, is BLOCKED with one unblock ask each and sends nothing; a render tool on this machine is refused at install`, async () => {
    const hub = await hubOf(['boolean', 'render']);
    const sha = await scene(hub);
    const none = await blockedTwice(hub, sha, 'runner', `a render on ${RENDER_TOOL} with no runner installed`);

    const local = await installTools(hub, 'test/local-tracer', [{ kind: 'render', descriptor: { tool: 'local-tracer@1.0.0', params: RENDER_SCHEMA, run: { dir: 'bin', entry: 'tracer.mjs' }, qualification: {} } }], {}, { 'bin/tracer.mjs': 'process.stdout.write("{}\\n");\n' });
    expect(local.code, `installing a render tool that runs on this machine is refused: ${shown(local)}`).not.toBe(0);
    expect(/runner/.test(`${local.stdout}${local.stderr}`), `the refusal names the runner: ${shown(local)}`).toBe(true);

    const runner = await startRunner([], solidPng(64, 48, [200, 120, 40, 255]));
    const installed = await installTools(hub, 'test/runner-stand-in', [{ kind: 'render', descriptor: { tool: RENDER_TOOL, params: RENDER_SCHEMA, run: { url: `${runner.url}/render` }, needs: [RENDER_TOOL], qualification: {} } }], { [RENDER_TOOL]: runner.host });
    expect(installed.code, `the stand-in runner's plug-in installs: ${shown(installed)}`).toBe(0);
    const posted = runner.posts();
    const lacking = await blockedTwice(hub, sha, RENDER_TOOL, `a render on ${RENDER_TOOL} through a runner whose report lacks it`);
    expect(runner.posts(), 'the runner that lacks the tool is sent no render').toBe(posted);
    proof('ac4-blocked.json', { none, lacking });
  }, TIMEOUT);

  it(`${AC[4]} the release preflight's license scan of the public tree passes, with no GPL license allowed or excepted and no GPL source file tracked`, async () => {
    const ran = await runProgram(NODE, [join(REPO, 'scripts/repo-rules.mjs')], { cwd: REPO, env: { ...process.env, PATH: `/opt/homebrew/opt/rustup/bin:${process.env.PATH ?? '/usr/bin:/bin'}` }, timeoutMs: 1_800_000 });
    const lines = `${ran.stdout}\n${ran.stderr}`.split('\n').filter((l) => / licenses: /.test(l));
    proof('ac4-licenses.json', lines);
    expect(lines.filter((l) => !l.startsWith('PASS ') && !l.startsWith('NOTE ')), `the license scan's findings: ${lines.join('\n')}`).toEqual([]);
    expect(lines.some((l) => l.startsWith('PASS ')), `the license scan ran and passed: ${lines.join('\n') || shown(ran)}`).toBe(true);
    const rules = JSON.parse(readFileSync(join(REPO, 'scripts/repo-rules.json'), 'utf8')) as Line;
    const gpl = [...(rules.licenses?.allow ?? []), ...(rules.licenses?.dev_allow ?? []), ...(rules.licenses?.exceptions ?? []).map((e: Line) => String(e.license))].filter((l: string) => /GPL/i.test(l));
    expect(gpl, 'no GPL-family license is allowed or excepted').toEqual([]);
    const spdx = `${['SPDX', 'License', 'Identifier'].join('-')}:.*${'G'}PL`;
    const tracked = await runProgram('git', ['-C', REPO, 'grep', '-l', '-E', spdx], { cwd: REPO, env: Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_'))) });
    expect(tracked.stdout.split('\n').filter(Boolean), 'no tracked file declares a GPL-family SPDX identifier').toEqual([]);
  }, TIMEOUT);
});

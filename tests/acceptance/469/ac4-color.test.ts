import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { FAIL, FAIL_CUBE, cleanLook, roleOf } from './cad.ts';
import { AC, OCCT, REPO, TIMEOUT, binary, brief, failedOn, hubOf, installStub, isObject, ok, outputsOf, proof, runJob, show, statusOf, stored, type Line } from './helpers.ts';

const ROLE = roleOf(FAIL);
const GATE = 'verdict:01JB4690000000000000000001';

function check(bin: string, input: Line): Line {
  const ran = spawnSync(bin, ['check'], { cwd: REPO, input: `${JSON.stringify(input)}\n`, encoding: 'utf8', maxBuffer: 1 << 28, timeout: 600_000, killSignal: 'SIGKILL' });
  const lines = String(ran.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(ran.status === 0 && lines.length === 1, `deep-canvas-render check answers one line: exit ${ran.status}, ${String(ran.stderr ?? '').slice(-1500)}`).toBe(true);
  return JSON.parse(lines[0]!) as Line;
}

function statusDocument(): Line {
  return {
    format: 1, id: 'cad-color-469', profile: 'figure', title: 'Warning cap', description: 'A part in its CAD color beside a release status.', size: [320, 200],
    layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } },
    items: {
      cap: { id: 'cap', kind: 'rect@1', layer: 'main', name: 'Warning cap', order: 'a0', params: { box: [40, 60, 120, 80], paint: { fill: { role: ROLE } } } },
      gate: { id: 'gate', kind: 'rect@1', layer: 'main', name: 'Status of the release', order: 'a1', params: { box: [200, 60, 80, 24] } },
    },
    status_bindings: { 'gate-state': { target: 'items/gate/params/paint/fill', source: GATE } },
  };
}

function clashOf(out: Line): Line | null {
  if (out.code === 'status_distance') return { role: out.role, state: out.state };
  const issue = (Array.isArray(out.issues) ? (out.issues as Line[]) : []).find((i) => i.code === 'status_distance' && i.severity === 'error');
  return issue && isObject(issue.actual) ? { role: issue.actual.role, state: issue.actual.state } : null;
}

describe(`${AC[4]} A CAD color equal to the fail color becomes a data role, never a status color, and a document where status can show refuses that role, naming it and the status color it clashes with`, () => {
  it(`${AC[4]} the part colored ${FAIL}, the fail color, takes the generated look's data role ${ROLE}, and a document where status can show refuses ${ROLE}, naming it and fail`, async () => {
    const w = await hubOf('main');
    await installStub(w, { tool: OCCT, models: [FAIL_CUBE] });
    const r = await runJob(w, OCCT, FAIL_CUBE);
    expect(statusOf(r.outcome), `the cube's job is done: ${brief(r)}`).toBe('done');
    const bytes = stored(w, outputsOf(r.outcome).look ?? '');
    ok(bytes ? '' : `the evidence store holds no look under ${outputsOf(r.outcome).look}`, 'the look is kept by hash');
    const look = JSON.parse(bytes!.toString('utf8')) as Line;
    expect(String(look.palette?.[look.roles?.[ROLE]]).toLowerCase(), `the look's role ${ROLE} is ${FAIL}`).toBe(FAIL);
    expect(look.status, 'the look keeps the clean look\'s status colors').toEqual(cleanLook().status);
    const answer = check(await binary('deep-canvas-render'), { doc: statusDocument(), look, states: { [GATE]: 'fail' } });
    proof('ac4-color.json', { reply: r.outcome.value, check: answer });
    expect(answer.ok, `the document where status can show is refused: ${show(answer, 1500)}`).toBe(false);
    expect(clashOf(answer), `the refusal names ${ROLE} and fail: ${show(answer, 1500)}`).toEqual({ role: ROLE, state: 'fail' });
  }, TIMEOUT);

  it(`${AC[4]} the planted status-role@1.0.0, which gives the fail-colored part the status role fail, fails tessellate.look and keeps nothing`, async () => {
    const w = await hubOf('main');
    const stub = await installStub(w, { tool: 'status-role@1.0.0', models: [FAIL_CUBE], twist: { statusRole: true } });
    const r = await runJob(w, 'status-role@1.0.0', FAIL_CUBE);
    proof('ac4-planted.json', r.outcome.value);
    ok(failedOn(r, 'tessellate.look', new RegExp(`${FAIL.slice(1)}|${ROLE}|\\bfail\\b`, 'i'), 'the cube through status-role@1.0.0'), 'status-role@1.0.0 fails tessellate.look naming the color or the role');
    expect(stored(w, stub.answers[FAIL_CUBE.file]!.hashes.look!), 'its look isn\'t in the evidence store').toBeNull();
  }, TIMEOUT);
});

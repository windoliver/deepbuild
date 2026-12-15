import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { TIMEOUT, ask, prebuild } from '../2012/helpers.ts';
import {
  CHECKPOINT_BYTES, CLOTH_SIDE, CLOTH_STEPS, COST_REPEAT, CRITERIA, REPO, ROUNDTRIP_US, STEP_P95_MS, VBD_SOLVER, builtProbe, judged, measured, net,
  obj, parsedLine, show, verdictFailures, writtenWorld,
} from './helpers.ts';

const ID = CRITERIA[3];
prebuild();

function checkpointOnce(probe: string, world: string): { bytes: number; restoredSame: boolean; continuesSame: boolean } {
  const r = spawnSync(probe, ['cost', world, String(CLOTH_STEPS), '3'], { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 30 });
  expect(r.status, `the probe checkpoints the net: ${r.stderr.slice(-2000)}`).toBe(0);
  const o = parsedLine(r.stdout, 'the probe\'s checkpoint of the net');
  return { bytes: o['bytes'] as number, restoredSame: o['restored_same'] === true, continuesSame: o['continues_same'] === true };
}

describe(`${ID} the VBD solver steps a 32 x 32 cloth at 120 Hz within its step and checkpoint budget`, () => {
  it(`${ID} a 1,024-particle net steps under 1.5 ms p95 at 120 Hz, checkpoints and restores under 50 us, at most 64 KB a checkpoint, on the reference Mac at rest`, async () => {
    const [runtime, checked] = ask([{ call: 'runtime' }, { call: 'check', world: net() }]);
    expect(String(runtime!['soft_solver']), 'runtime: soft_solver names the VBD solver of crates/deep-physics-vbd').toMatch(VBD_SOLVER);
    expect(obj(obj(checked!['soft'], `check: soft (${show(checked)})`)['net'], 'check: soft.net')['particles'], 'the net holds 32 x 32 particles').toBe(CLOTH_SIDE * CLOTH_SIDE);

    const probe = builtProbe('change');
    const world = writtenWorld(net(), 'net');
    const once = checkpointOnce(probe, world);
    expect(once.restoredSame, 'a restored checkpoint holds the net\'s every particle and body bit for bit').toBe(true);
    expect(once.continuesSame, 'a restored checkpoint steps on to the straight run\'s next state bit for bit').toBe(true);
    expect(once.bytes, `a checkpoint of the net is at most ${CHECKPOINT_BYTES} bytes`).toBeLessThanOrEqual(CHECKPOINT_BYTES);

    const step = await judged('the net\'s 120 Hz step p95, ms', measured(['steps', probe, world, String(CLOTH_STEPS)]), STEP_P95_MS);
    const cost = await judged('the net\'s checkpoint + restore p95, us', measured(['cost', probe, world, String(CLOTH_STEPS), String(COST_REPEAT)]), ROUNDTRIP_US);
    const { failed, inconclusive } = verdictFailures([step, cost]);
    expect(failed, 'no budget is missed').toEqual([]);
    expect(inconclusive.length ? `INCONCLUSIVE: ${inconclusive.join('; ')}` : '', 'each budget is judged on the reference Mac at rest').toBe('');
  }, TIMEOUT * 3);

  it(`${ID} (twin) the merge base's cloth, on the upstream engine's soft bodies, is caught by the checkpoint judge`, () => {
    const once = checkpointOnce(builtProbe('base'), writtenWorld(net(), 'net-base'));
    console.log(`the merge base's checkpoint of the net: ${once.bytes} bytes, restored_same ${once.restoredSame}, continues_same ${once.continuesSame}`);
    expect(once.bytes > CHECKPOINT_BYTES || !once.restoredSame || !once.continuesSame, `the judge catches the merge base's checkpoint of the net (${once.bytes} bytes, restored_same ${once.restoredSame}, continues_same ${once.continuesSame})`).toBe(true);
  }, TIMEOUT * 2);
});

import { join } from 'node:path';
import { describe, it } from 'vitest';
import { none, useBuild, useFolders, type JsonObject } from '../../1938/helpers.ts';
import {
  AC, BOUNDS_CENTRE_OFFSET_M, TIMEOUT, blocked, doorDoc, doorGltf, engineProfiles, exportReply, importedThroughLane, importsFree, issueText, measuredOf, namesNumber, numberAt,
  receiptOf, stoppedBefore, type Imported, type Planted, type Profile,
} from './helpers.ts';

const show = useBuild();
const folder = useFolders();
const offsetNamed = (text: string): boolean => /pivot/i.test(text) && namesNumber(text, [BOUNDS_CENTRE_OFFSET_M, BOUNDS_CENTRE_OFFSET_M * 100]);

function freeEngines(): Profile[] {
  const engines = engineProfiles(show(), folder());
  const free = engines.filter(importsFree);
  if (!free.length) blocked(`every engine profile (${engines.map((p) => p.name).join(', ')}) imports only after a decision`);
  return free;
}
function doorImported(profiles: Profile[], comparisons: string[], planted?: Planted): { reply: JsonObject; rows: Imported[] } {
  const evidence = folder();
  const dir = folder();
  const reply = exportReply(show(), evidence, doorDoc(), join(dir, 'door.glb'), doorGltf(dir, profiles), planted);
  if (reply['outcome'] !== 'exported') return { reply, rows: [] };
  const rows = importedThroughLane(join(dir, 'lane'), profiles.map((p) => ({ profile: p.name, file: join(dir, `door-${p.name}.glb`) })), comparisons);
  const stopped = stoppedBefore(rows);
  if (stopped.length) blocked(`the door's imports didn't run: ${stopped.map((r) => `${r.profile} ${r.verdict} ${r.reason}`).join('; ')}`);
  return { reply, rows };
}

describe(`${AC[12]} the door's declared pivot imports at the node origin, and a socket imports in the profile's socket form`, () => {
  it(`${AC[12]} in every profile with a free headless import the door's declared pivot, its base centre, imports at the door node's origin within 1e-4 m`, () => {
    const profiles = freeEngines();
    const { reply, rows } = doorImported(profiles, ['pivot']);
    receiptOf(reply, 'the door');
    const failures: string[] = [];
    for (const row of rows) {
      const pivot = row.comparisons['pivot'];
      const offset = numberAt(measuredOf(pivot), 'offset_m');
      if (pivot?.['verdict'] !== 'PASS') failures.push(`${row.profile}'s pivot comparison is ${String(pivot?.['verdict'])} (${String(pivot?.['reason'] ?? row.reason)}), not PASS`);
      if (!(offset <= 1e-4)) failures.push(`${row.profile} imports the door's node origin ${offset} m from its declared pivot, past 1e-4 m`);
    }
    none(failures, `${AC[12]}: the door's pivot in ${profiles.map((p) => p.name).join(', ')}`);
  }, TIMEOUT);

  it(`${AC[12]} a planted export about the door's bounds centre fails, naming the ${BOUNDS_CENTRE_OFFSET_M.toFixed(1)} m offset`, () => {
    const profiles = freeEngines();
    const { reply, rows } = doorImported(profiles, ['pivot'], 'pivot_at_bounds_centre');
    if (reply['outcome'] !== 'exported') {
      const failures = issueText(reply).some((t) => t.includes('door') && offsetNamed(t)) ? [] : [`the failed export names no issue with the door and its offset: ${JSON.stringify(reply).slice(0, 2000)}`];
      if (reply['outcome'] !== 'failed') failures.push(`pivot_at_bounds_centre is ${String(reply['outcome'])}, not failed`);
      none(failures, `${AC[12]}: pivot_at_bounds_centre at the export`);
      return;
    }
    const failures: string[] = [];
    for (const row of rows) {
      const pivot = row.comparisons['pivot'];
      const reason = String(pivot?.['reason'] ?? row.reason);
      if (row.verdict !== 'FAIL' || pivot?.['verdict'] !== 'FAIL') failures.push(`${row.profile}'s import of pivot_at_bounds_centre is ${row.verdict}, pivot ${String(pivot?.['verdict'])}, not FAIL`);
      if (!offsetNamed(reason)) failures.push(`${row.profile}'s pivot failure doesn't name the ${BOUNDS_CENTRE_OFFSET_M.toFixed(1)} m offset: ${reason}`);
      if (!(Math.abs(numberAt(measuredOf(pivot), 'offset_m') - BOUNDS_CENTRE_OFFSET_M) <= 1e-4)) failures.push(`${row.profile} reads the offset as ${String(measuredOf(pivot)['offset_m'])} m, not ${BOUNDS_CENTRE_OFFSET_M.toFixed(1)}`);
    }
    none(failures, `${AC[12]}: pivot_at_bounds_centre after the import`);
  }, TIMEOUT);

  it(`${AC[12]} a socket at (0.4, 1.0, 0.05) m turned 90° about up imports in each profile's socket form within 1e-4 m and 0.01°`, () => {
    const profiles = freeEngines();
    const { reply, rows } = doorImported(profiles, ['sockets']);
    receiptOf(reply, 'the door');
    const failures: string[] = [];
    for (const row of rows) {
      const sockets = row.comparisons['sockets'];
      const m = measuredOf(sockets);
      const form = profiles.find((p) => p.name === row.profile)!.value['sockets'];
      if (sockets?.['verdict'] !== 'PASS') failures.push(`${row.profile}'s sockets comparison is ${String(sockets?.['verdict'])} (${String(sockets?.['reason'] ?? row.reason)}), not PASS`);
      if (m['form'] !== form) failures.push(`${row.profile} imports the socket as ${String(m['form'])}, not its profile's form ${String(form)}`);
      if (!(numberAt(m, 'offset_m') <= 1e-4)) failures.push(`${row.profile} imports the socket ${String(m['offset_m'])} m from (0.4, 1.0, 0.05) m, past 1e-4 m`);
      if (!(numberAt(m, 'angle_deg') <= 0.01)) failures.push(`${row.profile} imports the socket turned ${String(m['angle_deg'])}° off 90° about up, past 0.01°`);
    }
    none(failures, `${AC[12]}: the handle socket in ${profiles.map((p) => p.name).join(', ')}`);
  }, TIMEOUT);
});

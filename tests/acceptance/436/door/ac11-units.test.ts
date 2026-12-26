import { join } from 'node:path';
import { describe, it } from 'vitest';
import { none, useBuild, useFolders } from '../../1938/helpers.ts';
import {
  AC, TIMEOUT, blocked, doorDoc, doorGltf, engineProfiles, exportReply, importedThroughLane, importsFree, issueText, measuredOf, namesNumber, numberAt, receiptOf, relativeOff,
  stoppedBefore, type Profile,
} from './helpers.ts';

const show = useBuild();
const folder = useFolders();
const HEIGHT_IN: Record<string, number> = { m: 2.0, cm: 200 };

function unitsHeld(profiles: Profile[], unit: string): void {
  const evidence = folder();
  const dir = folder();
  const reply = exportReply(show(), evidence, doorDoc(), join(dir, 'door.glb'), doorGltf(dir, profiles));
  const receipt = receiptOf(reply, 'the door');
  const rows = importedThroughLane(join(dir, 'lane'), profiles.map((p) => ({ profile: p.name, file: join(dir, `door-${p.name}.glb`) })), ['units', 'front']);
  const stopped = stoppedBefore(rows);
  if (stopped.length) blocked(`the ${unit} imports didn't run: ${stopped.map((r) => `${r.profile} ${r.verdict} ${r.reason}`).join('; ')}`);
  const failures: string[] = [];
  if (!receipt['outputs'] || profiles.some((p) => !(p.name in (receipt['outputs'] as object)))) failures.push(`the receipt has no row for each of ${profiles.map((p) => p.name).join(', ')}: ${JSON.stringify(receipt['outputs'])}`);
  for (const row of rows) {
    if (row.verdict !== 'PASS') failures.push(`${row.profile}'s headless import is ${row.verdict} (${row.reason}), not PASS`);
    const height = numberAt(measuredOf(row.comparisons['units']), 'height');
    if (!(relativeOff(height, HEIGHT_IN[unit]!) <= 1e-4)) failures.push(`${row.profile} (${unit}) imports the door ${height} units tall, not ${HEIGHT_IN[unit]} within 1e-4 relative`);
    const angle = numberAt(measuredOf(row.comparisons['front']), 'angle_deg');
    if (!(angle <= 0.1)) failures.push(`${row.profile} imports the door's +Z front ${angle}° from its forward axis, past 0.1°`);
  }
  none(failures, `${AC[11]}: the door through the ${unit} profiles ${profiles.map((p) => p.name).join(', ')}`);
}

function judgedIn(unit: string): Profile[] {
  const ofUnit = engineProfiles(show(), folder()).filter((p) => p.value['units'] === unit);
  if (!ofUnit.length) none([`no engine profile ships with units ${unit}`], `${AC[11]}: the ${unit} profiles`);
  const free = ofUnit.filter(importsFree);
  if (!free.length) blocked(`every ${unit} profile (${ofUnit.map((p) => p.name).join(', ')}) imports only after a decision or through an install this Mac lacks`);
  return free;
}

describe(`${AC[11]} a 2.0 m door measures 2.0 units in a metre profile and 200 in a centimetre profile after each headless import`, () => {
  it(`${AC[11]} the door imports 2.0 units tall in every metre profile with a free headless import, its +Z front along the importer's forward axis within 0.1°`, () => {
    unitsHeld(judgedIn('m'), 'm');
  }, TIMEOUT);

  it(`${AC[11]} the door imports 200 units tall in every centimetre profile with a free headless import, its +Z front along the importer's forward axis within 0.1°`, () => {
    unitsHeld(judgedIn('cm'), 'cm');
  }, TIMEOUT);

  it(`${AC[11]} a planted export that skips the unit conversion fails, naming the centimetre profile and the height`, () => {
    const cm = engineProfiles(show(), folder()).filter((p) => p.value['units'] === 'cm');
    if (!cm.length) none(['no engine profile ships with units cm'], `${AC[11]}: skips_unit_conversion`);
    const evidence = folder();
    const dir = folder();
    const reply = exportReply(show(), evidence, doorDoc(), join(dir, 'door.glb'), doorGltf(dir, cm), 'skips_unit_conversion');
    const names = (text: string, profile: string): boolean => text.includes(profile) && /height/i.test(text) && namesNumber(text, [2, 200]);
    if (reply['outcome'] !== 'exported') {
      const failures = cm.filter((p) => !issueText(reply).some((t) => names(t, p.name))).map((p) => `the failed export names no issue with ${p.name} and the height: ${JSON.stringify(reply).slice(0, 2000)}`);
      if (reply['outcome'] !== 'failed') failures.push(`skips_unit_conversion is ${String(reply['outcome'])}, not failed`);
      none(failures, `${AC[11]}: skips_unit_conversion at the export`);
      return;
    }
    const free = cm.filter(importsFree);
    if (!free.length) blocked(`skips_unit_conversion exported, and every cm profile (${cm.map((p) => p.name).join(', ')}) imports only after a decision`);
    const rows = importedThroughLane(join(dir, 'lane'), free.map((p) => ({ profile: p.name, file: join(dir, `door-${p.name}.glb`) })), ['units']);
    const stopped = stoppedBefore(rows);
    if (stopped.length) blocked(`the cm imports didn't run: ${stopped.map((r) => `${r.profile} ${r.verdict} ${r.reason}`).join('; ')}`);
    const failures: string[] = [];
    for (const row of rows) {
      const units = row.comparisons['units'];
      if (row.verdict !== 'FAIL' || units?.['verdict'] !== 'FAIL') failures.push(`${row.profile}'s import of skips_unit_conversion is ${row.verdict}, units ${String(units?.['verdict'])}, not FAIL`);
      if (!names(String(units?.['reason'] ?? row.reason), row.profile)) failures.push(`${row.profile}'s units failure doesn't name the profile and the height: ${String(units?.['reason'] ?? row.reason)}`);
    }
    none(failures, `${AC[11]}: skips_unit_conversion after the import`);
  }, TIMEOUT);
});

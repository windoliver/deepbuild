import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { isObject, useBinary, useTemp } from '../499/video/helpers.ts';
import { answered, importCall, scenario, sha256, show, showRun, type JsonObject } from '../1488/helpers.ts';
import { PLANT, PROFILE_NAME, intakeOf, p3Jpeg, p3Png, probeDecodeFailures, sourceProbe, workerJobs } from './helpers.ts';

const showBin = useBinary('deep-show');
const temp = useTemp('2380-probe');
// deadline: one deep-show run of two small imports, far under an hour even on a loaded machine
const TIMEOUT = 3_600_000;

interface Probed { tags: string[]; decodes: string[]; counted: boolean; jobs: string }
function probed(planted?: string): Probed {
  const dir = temp();
  const evidence = join(dir, 'evidence');
  const pictures = [{ name: 'the Display P3 PNG', file: join(dir, 'p3.png'), bytes: p3Png() }, { name: 'the Display P3 JPEG', file: join(dir, 'p3.jpg'), bytes: p3Jpeg() }];
  for (const p of pictures) writeFileSync(p.file, p.bytes);
  const replies = answered(showRun(showBin(), scenario(evidence, [...pictures.map((p) => importCall(p.file)), { call: 'workers' }], planted)), `${planted ? `planted ${planted}: ` : ''}the intakes of the Display P3 PNG and JPEG, then workers`) as JsonObject[];
  const listed = replies[pictures.length]!;
  const out: Probed = { tags: [], decodes: [], counted: false, jobs: '' };
  pictures.forEach((p, k) => {
    const sha = sha256(p.bytes);
    const i = intakeOf(replies[k], evidence, p.file, p.name);
    const stream = sourceProbe(i, sha);
    const color = stream && isObject(stream['color']) ? stream['color'] : null;
    if (color?.['tag'] !== PROFILE_NAME) out.tags.push(`${p.name}: the probe's color.tag is ${show(color?.['tag'])}, not the profile's own name "${PROFILE_NAME}" (its probe: ${show(stream)})`);
    const pid = isObject(i.reply['worker']) ? i.reply['worker']['pid'] : undefined;
    const jobs = workerJobs(listed, pid, p.name);
    out.decodes.push(...probeDecodeFailures(jobs, sha, p.name));
    out.counted ||= jobs.some((j) => typeof j.decodes === 'number' && j.decodes >= 1);
    out.jobs = JSON.stringify(jobs).slice(0, 1500);
  });
  return out;
}

describe('AC4 #2380.f3afec70 the probe names a still\'s profile without decoding it', () => {
  it('AC4 #2380.f3afec70 the probe of the Display P3 PNG and of the Display P3 JPEG reports the tag by the profile\'s own name with a decode count of 0, by the count the worker keeps', () => {
    const r = probed();
    expect(r.tags, r.tags.join(' | ')).toEqual([]);
    expect(r.decodes, r.decodes.join(' | ')).toEqual([]);
    expect(r.counted, `the worker's count counts: the intake's conversion of the tagged pictures shows a decode count of 1 or more on a job: ${r.jobs}`).toBe(true);
    console.log(`AC4 #2380.f3afec70 the worker's jobs: ${r.jobs}`);
  }, TIMEOUT);

  it('AC4 #2380.f3afec70 planted probe_decodes_for_tag decodes the picture to read its tag and fails the decode count', () => {
    const r = probed(PLANT.probeDecodes);
    expect(r.decodes.length, `the decode count fails on the plant for both pictures: ${r.decodes.join(' | ') || 'no failure'}`).toBe(2);
    console.log(`AC4 #2380.f3afec70 planted ${PLANT.probeDecodes} fails as it should: ${r.decodes.join(' | ')}`);
  }, TIMEOUT);
});

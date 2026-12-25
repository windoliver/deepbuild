import { existsSync } from 'node:fs';
import { basename, join } from 'node:path';
import { describe, it } from 'vitest';
import { none, same, useBuild, useFolders } from '../../1938/helpers.ts';
import { convertIn, heldOrBlocked, openWorld, output, stored } from '../../1986/helpers.ts';
import {
  AC, CUBE_MM, OPEN_EDGES, SUITE_LICENSE, THREE_MF_TOOL, TIMEOUT, binaryStlTriangles, brief, calibrationCubeDoc, cubeFailures, exportReplies, isObject,
  namesValue, openPartDoc, outputRow, readGlb, readThreeMf, receiptOf, solidOf, worldTriangles, writtenOutput, type JsonValue,
} from './helpers.ts';

const show = useBuild();
const folder = useFolders();

const printOutputs = (dir: string, stem: string) => ({
  print_3mf: { profile: 'print', file: join(dir, `${stem}.3mf`), format: '3mf' },
  print_stl: { profile: 'print', file: join(dir, `${stem}.stl`), format: 'stl' },
});

describe(`${AC[17]} the print profile writes a watertight part in millimetres as 3MF and binary STL`, () => {
  it(`${AC[17]} the 20 mm calibration cube's 3MF (unit millimeter) passes the pinned 3MF reader with 0 errors, its binary STL's receipt states mm, and each reads back 20.000 mm a side and 8,000 mm³`, async () => {
    const evidence = folder();
    const outputs = printOutputs(evidence, 'cube');
    const [reply] = exportReplies(show(), evidence, calibrationCubeDoc(), [{ out: join(evidence, 'cube.glb'), outputs }]);
    const receipt = receiptOf(reply!, 'the calibration cube');
    const threeMf = writtenOutput(receipt, 'print_3mf', outputs.print_3mf.file);
    const stl = writtenOutput(receipt, 'print_stl', outputs.print_stl.file);
    const failures: string[] = [];
    try {
      const model = readThreeMf(threeMf);
      if (model.unit !== 'millimeter') failures.push(`cube.3mf declares unit ${brief(model.unit as JsonValue)}, not millimeter`);
      failures.push(...cubeFailures(solidOf(model.triangles), 'cube.3mf'));
    } catch (e) {
      failures.push(`cube.3mf can't be read as a 3MF package: ${(e as Error).message}`);
    }
    failures.push(...cubeFailures(solidOf(binaryStlTriangles(stl, 'cube.stl')), 'cube.stl'));
    const unit = outputRow(receipt, 'print_stl')['unit'];
    if (!same(unit, { file: 'not stated', assumed: 'mm' })) failures.push(`receipt.outputs.print_stl.unit is ${brief(unit)}, not the STL's unit stated as mm`);
    none(failures, `${AC[17]}: the calibration cube's print files`);

    const w = await openWorld([{ name: 'cube.3mf', bytes: threeMf, license: SUITE_LICENSE }], 'private');
    heldOrBlocked(w, THREE_MF_TOOL);
    const ran = await convertIn(w, THREE_MF_TOOL, '3mf', 'cube.3mf', {});
    const read: string[] = [];
    if (ran.value.status !== 'done') read.push(`the pinned 3MF reader ${THREE_MF_TOOL} doesn't read cube.3mf with 0 errors: ${ran.text.slice(0, 1500)}`);
    else {
      const glb = stored(w, output(ran, 'mesh').sha256);
      if (!glb) read.push(`the pinned reader's reading of cube.3mf isn't in the evidence store: ${brief(ran.value.outputs)}`);
      else solidOf(worldTriangles(readGlb(glb, 'the pinned reader\'s reading')).map((t) => t.map((p) => p.map((v) => v * 1000)))).extents.forEach((e, k) => {
        if (!(Math.abs(e - CUBE_MM) <= 0.001)) read.push(`the pinned reader reads cube.3mf as ${e} mm along ${'xyz'[k]}, not 20.000 mm within 0.001 mm`);
      });
    }
    none(read, `${AC[17]}: the pinned 3MF reader on cube.3mf`);
  }, TIMEOUT);

  it(`${AC[17]} a part with an open edge is refused for 3MF and for STL, naming its ${OPEN_EDGES} open edges, and neither file is written`, () => {
    const evidence = folder();
    const outputs = printOutputs(evidence, 'open');
    const replies = exportReplies(show(), evidence, openPartDoc(evidence), [
      { out: join(evidence, 'open-3mf.glb'), outputs: { print_3mf: outputs.print_3mf } },
      { out: join(evidence, 'open-stl.glb'), outputs: { print_stl: outputs.print_stl } },
    ]);
    const failures: string[] = [];
    [outputs.print_3mf.file, outputs.print_stl.file].forEach((file, i) => {
      const reply = replies[i]!;
      if (reply['outcome'] !== 'refused' || reply['code'] !== 'print.not_watertight') failures.push(`the export to ${basename(file)} answers ${brief(reply, 1500)}, not refused print.not_watertight`);
      if (!namesValue(reply, 'open_edges', OPEN_EDGES)) failures.push(`the refusal for ${basename(file)} doesn't name open_edges ${OPEN_EDGES}: ${brief(reply, 1500)}`);
      if (existsSync(file)) failures.push(`${basename(file)} was written for a part with open edges`);
    });
    none(failures, `${AC[17]}: the open part`);
  }, TIMEOUT);

  it(`${AC[17]} a planted print_in_metres writer writes the cube 1,000 times too small and the export fails, naming each file`, () => {
    const evidence = folder();
    const outputs = printOutputs(evidence, 'cube');
    const [reply] = exportReplies(show(), evidence, calibrationCubeDoc(), [{ out: join(evidence, 'cube.glb'), outputs }], 'print_in_metres');
    const failures: string[] = [];
    if (reply!['outcome'] !== 'failed') failures.push(`the planted export answers ${brief(reply, 2000)}, not failed`);
    const issues = (Array.isArray(reply!['issues']) ? reply!['issues'] : []).filter(isObject);
    for (const file of ['cube.3mf', 'cube.stl']) if (!issues.some((i) => JSON.stringify(i).includes(file))) failures.push(`no issue names ${file}: ${brief(issues as JsonValue, 2000)}`);
    none(failures, `${AC[17]}: print_in_metres`);
  }, TIMEOUT);
});

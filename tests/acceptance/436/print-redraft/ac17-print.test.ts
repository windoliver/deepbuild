import { existsSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { holds, none, useBuild, useFolders } from '../../1938/helpers.ts';
import {
  AC17, LIB3MF, PLANTED, TIMEOUT, TRAY_OPEN_EDGES, binaryStlTriangles, brief, calibrationCube, cubeSizeFailures, exportReplies, obj, openTray, printOutput,
  readWithPinned3mfReader, sha256, stringsIn, valuesUnder,
} from './helpers.ts';

const show = useBuild();
const folder = useFolders();

describe(`${AC17} the print profile writes a watertight part in millimetres as 3MF and binary STL, refuses an open one and fails a writer in metres`, () => {
  it(`${AC17} the 20 mm calibration cube's 3MF passes the pinned 3MF reader with 0 errors in millimeter, its binary STL's receipt states mm, and each reads back 20.000 mm on every axis and 8,000 mm³`, () => {
    const dir = folder();
    const threeMf = join(dir, 'cube.3mf');
    const stl = join(dir, 'cube.stl');
    const [reply] = exportReplies(show(), dir, calibrationCube(), [
      { out: join(dir, 'cube.glb'), outputs: { print_3mf: printOutput(threeMf, '3mf'), print_stl: printOutput(stl, 'stl') } },
    ]);
    expect(reply!['outcome'], `the calibration cube exports: ${brief(reply, 3000)}`).toBe('exported');
    const outputs = obj(obj(reply!['receipt'], 'the receipt')['outputs'], 'receipt.outputs');
    const failures: string[] = [];
    if (!existsSync(threeMf)) failures.push('the export wrote no cube.3mf');
    else {
      const reading = readWithPinned3mfReader(threeMf);
      if (reading.reader !== LIB3MF.tool) failures.push(`the 3MF reader that ran is ${reading.reader}, not the pinned ${LIB3MF.tool}`);
      const errors = [...(reading.error === null ? [] : [reading.error]), ...reading.warnings.map((w) => `${w.code}: ${w.message}`)];
      if (errors.length) failures.push(`${LIB3MF.tool} finds ${errors.length} errors in cube.3mf: ${errors.join('; ')}`);
      if (reading.unit !== 'millimeter') failures.push(`cube.3mf states its unit as ${brief(reading.unit)}, not millimeter`);
      failures.push(...cubeSizeFailures(reading.items.flatMap((i) => i.triangles), 'cube.3mf'));
    }
    if (!existsSync(stl)) failures.push('the export wrote no cube.stl');
    else {
      const bytes = readFileSync(stl);
      const read = binaryStlTriangles(bytes, 'cube.stl');
      failures.push(...read.failures, ...(read.failures.length ? [] : cubeSizeFailures(read.triangles, 'cube.stl')));
      const row = obj(outputs['print_stl'], 'receipt.outputs.print_stl');
      if (row['file'] !== sha256(bytes)) failures.push(`receipt.outputs.print_stl names ${brief(row['file'])}, not cube.stl's SHA-256 ${sha256(bytes)}`);
      if (!holds(row['unit'], 'mm')) failures.push(`the STL's receipt row states its unit as ${brief(row['unit'])}, not mm`);
    }
    none(failures, `${AC17}: the calibration cube through the print profile`);
  }, TIMEOUT);

  it(`${AC17} a 20 mm tray with its top left open is refused for the 3MF and for the STL, each refusal naming its ${TRAY_OPEN_EDGES} open edges, and neither file is written`, () => {
    const dir = folder();
    const files = { '3mf': join(dir, 'tray.3mf'), stl: join(dir, 'tray.stl') } as const;
    const replies = exportReplies(show(), dir, openTray(dir), [
      { out: join(dir, 'tray-3mf.glb'), outputs: { print_3mf: printOutput(files['3mf'], '3mf') } },
      { out: join(dir, 'tray-stl.glb'), outputs: { print_stl: printOutput(files.stl, 'stl') } },
    ]);
    const failures = (['3mf', 'stl'] as const).flatMap((format, i) => {
      const reply = replies[i]!;
      const found: string[] = [];
      if (reply['outcome'] !== 'refused') found.push(`the open tray's ${format} export is ${brief(reply['outcome'])}, not refused: ${brief(reply, 1500)}`);
      if (!valuesUnder(reply, 'open_edges').includes(TRAY_OPEN_EDGES)) found.push(`the open tray's ${format} reply names no open_edges of ${TRAY_OPEN_EDGES}: ${brief(reply, 1500)}`);
      if (existsSync(files[format])) found.push(`the refused export left ${basename(files[format])} behind`);
      return found;
    });
    none(failures, `${AC17}: the open tray through the print profile`);
  }, TIMEOUT);

  it(`${AC17} planted ${PLANTED}: the cube written in metres, 1,000 times too small, fails its 3MF export and its STL export, each naming its file, and neither file is written`, () => {
    const dir = folder();
    const files = { '3mf': join(dir, 'cube.3mf'), stl: join(dir, 'cube.stl') } as const;
    const replies = exportReplies(show(), dir, calibrationCube(), [
      { out: join(dir, 'cube-3mf.glb'), outputs: { print_3mf: printOutput(files['3mf'], '3mf') } },
      { out: join(dir, 'cube-stl.glb'), outputs: { print_stl: printOutput(files.stl, 'stl') } },
    ], PLANTED);
    const failures = (['3mf', 'stl'] as const).flatMap((format, i) => {
      const reply = replies[i]!;
      const name = basename(files[format]);
      const found: string[] = [];
      if (reply['outcome'] !== 'failed') found.push(`${PLANTED}'s ${format} export is ${brief(reply['outcome'])}, not failed: ${brief(reply, 1500)}`);
      if (!stringsIn(reply).some((s) => s.includes(name))) found.push(`${PLANTED}'s ${format} failure doesn't name ${name}: ${brief(reply, 1500)}`);
      if (existsSync(files[format])) found.push(`${PLANTED}'s failed export delivered ${name}`);
      return found;
    });
    none(failures, `${AC17}: ${PLANTED}`);
  }, TIMEOUT);
});

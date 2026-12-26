import { describe, it } from 'vitest';
import { chestGlb } from '../../1914/fixtures.ts';
import { validateGltf } from '../../1914/images.ts';
import { none, putEvidence, useBuild, useFolders, type JsonValue } from '../../1938/helpers.ts';
import { arr, brief, obj, readGlb, readingOf, storedBytes, validate, type JsonObject } from '../../434/export/helpers.ts';
import {
  AC, CRITERION, ENCODED, ERROR_LINE, FREE_IMPORTS, IMPORTER_PROFILES, TIMEOUT, VALIDATOR_TOOL, VALIDATOR_VERSION, chestGltf, chestScene, exportCall,
  importFixture, importerReading, ktx2Images, laneRow, outputRow, privateRunnerFor, profileOf, profileOutputs, profileRows, receiptOf, runImportLane,
  showRun, str, used, writtenOutput,
} from './helpers.ts';

const show = useBuild();
const folder = useFolders();

describe(AC[4], () => {
  it(`${AC[4]} the treasure chest exports a file per importer profile, each passing the pinned glTF validator with no errors before compression and KTX2 encoding, and each KTX2 image passing ktx validate --gltf-basisu`, async () => {
    const bin = show();
    const evidence = folder();
    const rows = profileRows(bin, evidence);
    for (const name of IMPORTER_PROFILES) profileOf(rows, name);
    const out = folder();
    const { outputs, paths } = profileOutputs(out, 'chest', IMPORTER_PROFILES, rows);
    const sha = putEvidence(evidence, chestGlb());
    const [reply] = showRun(bin, evidence, chestScene(sha), [exportCall(`${out}/chest.glb`, chestGltf(outputs))]);
    const receipt = receiptOf(reply, 'the chest for every importer profile');
    const failures: string[] = [];
    let images = 0;
    for (const name of IMPORTER_PROFILES) {
      const row = outputRow(receipt, name);
      if (row['profile'] !== name) failures.push(`receipt.outputs.${name}.profile is ${brief(row['profile'])}`);
      const delivered = readGlb(writtenOutput(receipt, name, paths[name]!), `${name}'s file`);
      const v = obj(row['validator'], `receipt.outputs.${name}.validator`);
      if (v['tool'] !== VALIDATOR_TOOL) failures.push(`${name}: the validator is ${brief(v['tool'])}, not ${VALIDATOR_TOOL}`);
      if (v['errors'] !== 0) failures.push(`${name}: the receipt's validator row holds ${brief(v['errors'])} errors`);
      const plain = storedBytes(evidence, v['file'], `${name}'s file before compression and KTX2 encoding`);
      const early = used(readGlb(plain, `${name}'s file before compression`)).filter((e) => ENCODED.includes(e));
      if (early.length) failures.push(`${name}: the file the validator read already uses ${early.join(', ')}`);
      const own = await validate(plain, `chest-${name}.glb`);
      if (own.errors !== 0) failures.push(`${name}: the pinned validator reads ${own.errors} errors in the file before compression: ${brief(own.messages.filter((m) => m['severity'] === 0) as JsonValue, 1500)}`);
      const stored = readingOf(JSON.parse(storedBytes(evidence, v['report'], `${name}'s validator report`).toString('utf8')) as JsonObject);
      if (stored.version !== VALIDATOR_VERSION || stored.errors !== 0) failures.push(`${name}: the stored validator report is ${stored.version}'s with ${stored.errors} errors`);
      for (const image of ktx2Images(delivered)) {
        images += 1;
        const ran = await validateGltf(image.bytes);
        if (ran.code !== 0) failures.push(`${name}: image ${image.index} fails ktx validate --gltf-basisu (exit ${ran.code}): ${ran.out.slice(0, 600)}`);
      }
    }
    if (images === 0) failures.push('no profile\'s file holds a KTX2 image, so the chest\'s baked looks never reached the files through #437\'s texture.encode');
    none(failures, 'the chest\'s file per importer profile');
  }, TIMEOUT);

  it(`${AC[4]} each free headless import of the chest's profile file finds its three levels of detail, its one material and its collision body, with no error in its log`, () => {
    const runner = privateRunnerFor(CRITERION[4]);
    const bin = show();
    const evidence = folder();
    const rows = profileRows(bin, evidence);
    for (const name of FREE_IMPORTS) profileOf(rows, name);
    const out = folder();
    const { outputs, paths } = profileOutputs(out, 'chest', FREE_IMPORTS, rows);
    const sha = putEvidence(evidence, chestGlb());
    const [reply] = showRun(bin, evidence, chestScene(sha), [exportCall(`${out}/chest.glb`, chestGltf(outputs))]);
    const receipt = receiptOf(reply, 'the chest for the free headless importers\' profiles');
    const fixtures = FREE_IMPORTS.map((name) => {
      writtenOutput(receipt, name, paths[name]!);
      return importFixture(`chest-${name}`, paths[name]!, name, ['lods', 'materials', 'physics', 'log']);
    });
    const record = runImportLane(folder(), fixtures, runner);
    const failures: string[] = [];
    for (const name of FREE_IMPORTS) {
      const row = laneRow(record, `chest-${name}`);
      if (row['verdict'] !== 'PASS') failures.push(`${name}: the import lane's row is ${brief(row['verdict'])} (${brief(row['reason'])})`);
      const reading = importerReading(row);
      const levels = new Set(arr(reading['lods'] ?? null, `${name}: the importer's lods`).map((l) => obj(l, 'a level')['level']));
      if (levels.size !== 3) failures.push(`${name}: the importer finds ${levels.size} levels of detail, not 3: ${brief(reading['lods'])}`);
      const materials = arr(reading['materials'] ?? null, `${name}: the importer's materials`);
      if (materials.length !== 1) failures.push(`${name}: the importer finds ${materials.length} materials, not the chest's one: ${brief(materials)}`);
      const bodies = arr(reading['bodies'] ?? null, `${name}: the importer's bodies`);
      if (bodies.length !== 1) failures.push(`${name}: the importer finds ${bodies.length} collision bodies, not 1: ${brief(bodies)}`);
      if (typeof reading['log'] !== 'string') failures.push(`${name}: the importer's reply holds no log`);
      for (const line of str(reading['log']).split(/\r?\n/).filter((l) => ERROR_LINE.test(l))) failures.push(`${name}: the importer's log says ${line.trim().slice(0, 300)}`);
    }
    none(failures, 'the chest\'s free headless imports');
  }, TIMEOUT);
});

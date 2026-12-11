import { writeFileSync } from 'node:fs';
import { RECORD, presentedOver, recordBase, recordOf, sha256Of, writerLayerPictures } from './pictures.mjs';

if (!process.env.DEEP_BIN_DIR) {
  process.stderr.write('Give DEEP_BIN_DIR: the folder of a deep-show built at the merge base.\n');
  process.exit(2);
}

const suites = {};
for (const suite of ['806', '3222']) {
  const { core, ran, streams, load } = await presentedOver(suite);
  const { entries } = writerLayerPictures(streams);
  if (ran.late) {
    process.stderr.write(`#${suite} ran past its time and was stopped; nothing recorded:\n${ran.tail}\n`);
    process.exit(1);
  }
  if (!entries.length) {
    process.stderr.write(`#${suite}: no answer of deep-show canvas carried a presented writer layer (exit ${ran.code}):\n${ran.tail}\n`);
    process.exit(1);
  }
  suites[suite] = { core_sha256: sha256Of(core), exit: ran.code, load, answers: streams.reduce((n, s) => n + s.length, 0), ...recordOf(entries) };
  process.stdout.write(`#${suite}: ${suites[suite].answers} presented answers, ${Object.keys(suites[suite].pictures).length} writer-layer pictures, exit ${ran.code}\n`);
}
writeFileSync(RECORD, `${JSON.stringify(recordBase(suites), null, 1)}\n`);
process.stdout.write("wrote tests/acceptance/4213-redraft-ac3a/base-pictures.json\n");

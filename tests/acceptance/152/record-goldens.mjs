import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { GOLDENS, LOOKS, blankUnderGuard, drawn, gpuBinary, judgedByGolden, named, noGolden, printPack, referenceMac, sameDrawingProblems, tempDir, underLease } from './helpers.mjs';

const say = (line) => process.stderr.write(`${line}\n`);

async function recorded() {
  const pack = printPack();
  if (pack.problems.length) return { refused: pack.problems };
  await referenceMac('a golden');
  const bin = gpuBinary();
  const dir = tempDir('record');
  try {
    const { frames, problems, verdicts } = await underLease('the goldens\' frames', async () => {
      const got = await drawn(bin, dir.dir, LOOKS, { what: 'the scene in every print@1 look' });
      return { ...got, verdicts: await judgedByGolden(bin, dir.dir, got.frames) };
    });
    const refused = [...problems, ...sameDrawingProblems(frames, LOOKS), ...verdicts.filter(blankUnderGuard).map((v) => `${named(v.look, v.dim)} reads blank under the guard`)];
    if (refused.length) return { refused };
    mkdirSync(GOLDENS, { recursive: true });
    const written = [];
    for (const v of verdicts.filter(noGolden)) {
      const file = join(GOLDENS, `${v.look}.${v.dim}.golden.json`);
      if (existsSync(file) || !/^[0-9a-f]{64}$/.test(v.pixels ?? '')) continue;
      writeFileSync(file, `${JSON.stringify({ fixture: `${v.look}.${v.dim}`, fingerprint: v.fingerprint, pixels: v.pixels }, null, 1)}\n`);
      written.push(`${v.look}.${v.dim}`);
    }
    return { written, kept: verdicts.length - written.length };
  } finally { dir.remove(); }
}

try {
  const { refused, written, kept } = await recorded();
  if (refused) {
    for (const line of refused) say(line);
    say(`BLOCKED: nothing is recorded while ${refused.length} findings stand`);
    process.exitCode = 2;
  } else {
    for (const name of written) say(`recorded tests/acceptance/152/goldens/${name}.golden.json`);
    say(`recorded ${written.length} goldens and left ${kept} as they were; a recording proves nothing, so run the suite to judge them`);
  }
} catch (error) {
  say(error.message);
  process.exitCode = 2;
}

import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isPicture, kitFixtures, kitFrames, playedFrames } from './kit.ts';

const bin = process.argv[2]!;
const commit = execFileSync('git', ['rev-parse', 'HEAD:crates'], { cwd: fileURLToPath(new URL('.', import.meta.url)), encoding: 'utf8' }).trim();
const fixtures = kitFixtures(bin);
const frames = kitFrames(bin, fixtures);
const played = playedFrames(bin, fixtures.filter((f) => isPicture(frames[f.name])));
writeFileSync(new URL('base-pixels.json', import.meta.url), `${JSON.stringify({ crates: commit, frames, played }, null, 1)}\n`);
console.log(`${fixtures.length} documents, ${Object.values(frames).filter(isPicture).length} drawn by the kit; ${Object.keys(played).length} frames asked of the canvas, ${Object.values(played).filter(isPicture).length} drawn`);

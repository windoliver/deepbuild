import { writeFileSync } from 'node:fs';
import { buildDeepShow, casesFile, errorsOf, readCases, renderBack, rgbaOf } from './render-back.mjs';

buildDeepShow();
const groups = readCases();
for (const cases of Object.values(groups)) {
  const drawn = renderBack(cases);
  cases.forEach((c, i) => {
    const { reply, png } = drawn[i];
    if (reply.outcome !== 'presented' || errorsOf(reply).length > 0 || !png) {
      throw new Error(`${c.name} was not presented cleanly at this commit: ${JSON.stringify(reply)}`);
    }
    const { width, height, rgba } = rgbaOf(png);
    const colors = new Set();
    for (let p = 0; p < rgba.length; p += 4) colors.add(rgba.readUInt32BE(p));
    if (colors.size < 3) throw new Error(`${c.name} drew ${colors.size} colors, so its images did not draw`);
    c.golden = { w: width, h: height, png: png.toString('base64') };
  });
}
const numbersOnOneLine = (text) => text.replace(/\[\s*(-?[\d.]+(?:,\s*-?[\d.]+)*)\s*\]/g, (_, list) => `[${list.split(/,\s*/).join(', ')}]`);
writeFileSync(casesFile, `${numbersOnOneLine(JSON.stringify(groups, null, 2))}\n`);
console.log(`wrote ${Object.values(groups).flat().length} goldens into cases.json`);

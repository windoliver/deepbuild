import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const request = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const reading = {
  says: 'acceptable: the subject reads as the same object under the same light',
  observations: [{ category: 'color_cast', number: 1 }],
};
writeFileSync(join(request.out, 'reading.json'), JSON.stringify(reading));

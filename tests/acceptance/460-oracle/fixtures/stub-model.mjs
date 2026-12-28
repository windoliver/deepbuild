import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const planFile = process.argv[1].replace(/\.mjs$/, '.plan.json');
const plan = JSON.parse(readFileSync(planFile, 'utf8'));
const request = JSON.parse(readFileSync(process.argv[2], 'utf8'));
appendFileSync(`${planFile}.log`, `${JSON.stringify(request)}\n`);
writeFileSync(join(request.out, 'reading.json'), JSON.stringify({ says: plan.says[request.verdict] ?? plan.says.PASS, observations: plan.observations }));

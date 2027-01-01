import { appendFileSync } from 'node:fs';
import { basename } from 'node:path';

const script = process.argv[1] ?? '';
const log = process.env.I6508_BUILDS_LOG;
if (log && script.endsWith('/scripts/build-packages.mjs')) process.env.I6508_BUILT_THROUGH = basename(script);
if (log && script.endsWith('/tools/build.mjs')) appendFileSync(log, `${JSON.stringify({ package: basename(process.cwd()), through: process.env.I6508_BUILT_THROUGH ?? null })}\n`);

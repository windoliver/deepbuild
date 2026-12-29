import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
const mod = await import(pathToFileURL(join(process.cwd(), 'scripts/lanes.mjs')).href);
process.exitCode = mod.runLanes(mod.checks.filter(({ name }) => ['unit', 'lint'].includes(name)), { cwd: process.cwd(), timedWait: 5 });

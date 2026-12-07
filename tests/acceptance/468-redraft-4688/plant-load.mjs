import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';

const planted = Number(process.env.LOAD_468_PLANTED);
if (!Number.isFinite(planted) || planted <= os.cpus().length) throw Error(`plant-load.mjs needs LOAD_468_PLANTED above the ${os.cpus().length} cores, got ${process.env.LOAD_468_PLANTED}`);
os.loadavg = () => [planted, planted, planted];
syncBuiltinESMExports();

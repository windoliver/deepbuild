#!/usr/bin/env node
import { appendFileSync } from 'node:fs';

const [, , program = 'unknown', ...args] = process.argv;
const log = process.env.FIXTURE_LOG;
if (log) appendFileSync(log, `${JSON.stringify({ program, args, call: process.env.FIXTURE_CALL ?? null, at: Date.now() })}\n`);
process.stdout.write(`${program} ran\n`);

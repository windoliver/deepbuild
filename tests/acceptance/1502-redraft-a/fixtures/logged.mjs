#!/usr/bin/env node
import { appendFileSync } from 'node:fs';

const [, , program, log, ...args] = process.argv;
appendFileSync(log, `${JSON.stringify({ program, args, at: Date.now(), cwd: process.cwd() })}\n`);
process.stdout.write(`${program} ${args.join(' ')}: done\n`);

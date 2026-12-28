#!/usr/bin/env node
import { spawnSync } from 'node:child_process';

const [rustc, ...asked] = process.argv.slice(2);
if (asked.includes('-vV') || asked.includes('___')) {
  const answer = spawnSync(rustc, asked, { stdio: 'inherit' });
  process.exit(answer.status ?? 1);
}
console.error(`proof-refuse-compile: a compile was asked for, so the tree is not built: rustc ${asked.join(' ')}`);
process.exit(1);

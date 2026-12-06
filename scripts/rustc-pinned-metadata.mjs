#!/usr/bin/env node
import { spawnSync } from 'node:child_process';

const [rustc, ...args] = process.argv.slice(2);
const at = args.indexOf('--crate-name');
const target = args.includes('--target') ? args[args.indexOf('--target') + 1] : 'host';
const pinned = at === -1 ? '' : `${args[at + 1]}-${process.env.CARGO_PKG_VERSION ?? '0'}-${target}`;
const sent = pinned ? args.map((a, i) => (args[i - 1] === '-C' && a.startsWith('metadata=') ? `metadata=${pinned}` : a.startsWith('-Cmetadata=') ? `-Cmetadata=${pinned}` : a)) : args;
const run = spawnSync(rustc, sent, { stdio: 'inherit' });
process.exit(run.status ?? 1);

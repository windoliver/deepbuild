// Builds deep-confirm (#24), the helper through which the hub asks macOS to confirm you, into dist/ beside the
// hub's code, and on Windows copies deep-hello.ps1 there, through which it asks Windows Hello (#1355). Linux builds nothing.
import { execFileSync } from 'node:child_process';
import { copyFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const at = (path) => fileURLToPath(new URL(path, import.meta.url));
if (process.platform === 'darwin') execFileSync('swiftc', ['-O', at('./deep-confirm.swift'), '-o', at('../dist/deep-confirm')], { stdio: 'inherit' });
if (process.platform === 'win32') copyFileSync(at('./deep-hello.ps1'), at('../dist/deep-hello.ps1'));

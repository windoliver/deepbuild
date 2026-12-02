// Builds the supervisor's native helper into dist/helper: native/helper.c on macOS (the Seatbelt backend's process
// scan and the seam suite's probe), native/helper-linux.c on Linux (the bubblewrap backend's confine, scan and
// probe, #70) and native/helper-windows.rs on Windows (#1355), built by rustc: no cc is on PATH there.
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const source = process.platform === 'darwin' ? 'native/helper.c' : process.platform === 'linux' ? 'native/helper-linux.c' : process.platform === 'win32' ? 'native/helper-windows.rs' : undefined;
if (process.platform === 'win32') {
  mkdirSync(fileURLToPath(new URL('dist/', import.meta.url)), { recursive: true });
  execFileSync('rustc', ['--edition', '2021', '-O', '-D', 'warnings', '-C', 'target-feature=+crt-static', '-o', fileURLToPath(new URL('dist/helper.exe', import.meta.url)), fileURLToPath(new URL(source, import.meta.url))], { stdio: 'inherit' });
} else if (source) {
  mkdirSync(fileURLToPath(new URL('dist/', import.meta.url)), { recursive: true });
  // forkpty (native/pty.c, which both include) is in libutil on Linux before glibc 2.34.
  const libs = process.platform === 'linux' ? ['-lutil'] : [];
  execFileSync('cc', ['-O2', '-Wall', '-Werror', '-o', fileURLToPath(new URL('dist/helper', import.meta.url)), fileURLToPath(new URL(source, import.meta.url)), ...libs], { stdio: 'inherit' });
}

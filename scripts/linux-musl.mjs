import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const LINUX = { x64: ['x86_64-unknown-linux-musl', 'x86_64-linux-musl'], arm64: ['aarch64-unknown-linux-musl', 'aarch64-linux-musl'] };

const zig = () => [...(process.env.PATH ?? '').split(':'), '/opt/homebrew/bin', '/usr/local/bin'].map((dir) => join(dir, 'zig')).find((path) => existsSync(path));

export function muslTarget(arch, tools) {
  const [triple, zigTarget] = LINUX[arch];
  const linkWith = zig();
  if (!linkWith) throw Error(`no zig on PATH, /opt/homebrew/bin or /usr/local/bin to link for linux-${arch}`);
  mkdirSync(tools, { recursive: true });
  const tool = (name, script) => {
    const path = join(tools, `.${name}-${triple}`);
    writeFileSync(path, `#!/bin/sh\n${script}\n`, { mode: 0o755 });
    return path;
  };
  const upper = triple.toUpperCase().replaceAll('-', '_');
  const lower = triple.replaceAll('-', '_');
  return {
    triple,
    env: {
      [`CARGO_TARGET_${upper}_LINKER`]: tool('cc', `for a in "$@"; do shift; a=$(printf '%s' "$a" | sed 's/,--fix-cortex-a53-843419//; s/^--fix-cortex-a53-843419$//'); case "$a" in ''|-Wl) ;; *) set -- "$@" "$a";; esac; done\nexec '${linkWith}' cc -target ${zigTarget} "$@"`),
      [`CARGO_TARGET_${upper}_RUSTFLAGS`]: '-C link-self-contained=no',
      [`CC_${lower}`]: tool('c', `for a in "$@"; do shift; case "$a" in --target=*) ;; -march=armv8-a+*) set -- "$@" "-mcpu=generic+\${a#*+}";; *) set -- "$@" "$a";; esac; done\nexec '${linkWith}' cc -target ${zigTarget} "$@"`),
      [`AR_${lower}`]: tool('ar', `exec '${linkWith}' ar "$@"`),
    },
  };
}

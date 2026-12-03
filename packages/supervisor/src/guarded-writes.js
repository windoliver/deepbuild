import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const SHIPPED_RULES = fileURLToPath(new URL('../../../crates/deep-hook/default-rules.json', import.meta.url));
const GLOB = /[*?[]/;
export function real(path) {
    if (existsSync(path))
        return realpathSync(path);
    const parent = dirname(path);
    return parent === path ? path : join(real(parent), basename(path));
}
let entries;
function failClosedWriteEntries() {
    if (entries)
        return entries;
    const rules = JSON.parse(readFileSync(SHIPPED_RULES, 'utf8'));
    entries = Object.values(rules.entries)
        .filter((e) => e.fail_closed === true && typeof e.match === 'string' && e.match.startsWith('write:'))
        .map((e) => e.match.slice('write:'.length).split(/\s+/).filter(Boolean))
        .map((globs) => ({ deny: globs.filter((g) => !g.startsWith('!')), except: globs.filter((g) => g.startsWith('!')).map((g) => g.slice(1)) }));
    return entries;
}
function checkoutOf(cwd) {
    for (let at = real(cwd);; at = dirname(at)) {
        const dot = join(at, '.git');
        const kind = existsSync(dot) ? statSync(dot) : undefined;
        if (kind?.isDirectory())
            return { root: at, dirs: [real(dot)] };
        const pointer = kind?.isFile() ? /^gitdir:\s*(.+)$/m.exec(readFileSync(dot, 'utf8'))?.[1]?.trim() : undefined;
        if (pointer !== undefined) {
            const gitdir = real(resolve(at, pointer));
            const common = join(gitdir, 'commondir');
            return { root: at, dirs: [gitdir, ...(existsSync(common) ? [real(resolve(gitdir, readFileSync(common, 'utf8').trim()))] : [])] };
        }
        if (dirname(at) === at)
            return undefined;
    }
}
export function globPattern(glob) {
    return `^${[...glob].map((c) => (c === '*' ? '.*' : c === '?' ? '.' : c === '"' ? '.' : /[\\^$.|+()[\]{}]/.test(c) ? `\\${c}` : c)).join('')}$`;
}
export function segmentPrefixes(glob) {
    return [...glob.matchAll(/\//g)].map((m) => glob.slice(0, m.index)).filter(Boolean);
}
export function literalFolder(glob) {
    const cut = glob.search(GLOB);
    return cut < 0 ? dirname(glob) : glob.slice(0, glob.lastIndexOf('/', cut)) || '/';
}
export function guardedWrites(cwd, kept = []) {
    const home = real(homedir());
    const checkout = checkoutOf(cwd);
    const placed = (glob, unanchored) => glob.startsWith('~/') ? [join(home, glob.slice(2))] : glob === '~' ? [home] : glob.startsWith('/') ? [glob] : unanchored(glob);
    const own = kept.map(real).flatMap((k) => [k, `${k}/*`]);
    const out = new Map();
    for (const entry of failClosedWriteEntries()) {
        const excepts = entry.except.flatMap((g) => placed(g, (u) => [`*/${u}`]));
        const denied = entry.deny.flatMap((g) => placed(g, (u) => [
            join(home, u),
            ...(checkout ? [join(checkout.root, u), ...(u.startsWith('.git/') ? checkout.dirs.map((d) => join(d, u.slice('.git/'.length))) : [])] : []),
        ]));
        const resolved = (glob) => (GLOB.test(glob) ? join(real(literalFolder(glob)), glob.slice(literalFolder(glob).length)) : real(glob));
        for (const glob of [...new Set(denied.flatMap((g) => [g, resolved(g)]))]) {
            if (excepts.some((e) => new RegExp(globPattern(e)).test(glob)))
                continue;
            const inside = (e) => e.startsWith(`${GLOB.test(glob) ? literalFolder(glob) : glob}/`);
            const write = { glob, except: [...new Set([...excepts, ...own].filter(inside))] };
            out.set(JSON.stringify(write), write);
        }
    }
    return [...out.values()];
}

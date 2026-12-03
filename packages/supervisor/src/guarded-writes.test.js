import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openAsks } from '@deepbuild/asks';
import { openRecord } from '@deepbuild/record';
import { afterEach, describe, expect, test } from 'vitest';
import { openSupervisor } from './index.js';
import { profile } from './seatbelt.js';
const rules = JSON.parse(readFileSync(fileURLToPath(new URL('../../../crates/deep-hook/default-rules.json', import.meta.url)), 'utf8'));
const dirs = [];
const home = process.env.HOME;
afterEach(() => {
    process.env.HOME = home;
    for (const dir of dirs.splice(0))
        rmSync(dir, { recursive: true, force: true });
});
function testHomeAndCheckout() {
    const dir = realpathSync(mkdtempSync('/tmp/deep-guarded-'));
    dirs.push(dir);
    const at = { dir, home: join(dir, 'home'), checkout: join(dir, 'checkout') };
    mkdirSync(join(at.checkout, '.git', 'hooks'), { recursive: true });
    mkdirSync(at.home);
    process.env.HOME = at.home;
    return at;
}
function failClosedWritePaths(home, checkout) {
    const placed = (glob) => {
        const sample = glob.replace(/\*/g, 'x').replace(/\?/g, 'x');
        return sample.startsWith('~/') ? [join(home, sample.slice(2))] : sample === '~' ? [home] : sample.startsWith('/') ? [sample] : [join(home, sample), join(checkout, sample)];
    };
    const out = [];
    for (const [entry, e] of Object.entries(rules.entries)) {
        if (!e.fail_closed || !e.match.startsWith('write:'))
            continue;
        const globs = e.match.slice('write:'.length).split(/\s+/).filter(Boolean);
        const excepted = globs.filter((g) => g.startsWith('!')).flatMap((g) => placed(g.slice(1)).map((x) => x.replace(/x$/, '')));
        for (const glob of globs.filter((g) => !g.startsWith('!'))) {
            for (const path of placed(glob))
                if (!excepted.some((x) => path.startsWith(x)))
                    out.push({ entry, path });
        }
    }
    return out.filter((p) => !out.some((q) => q.path.startsWith(`${p.path}/`)));
}
describe('the sandbox\'s last deny and the fail_closed write entries', () => {
    test('the Seatbelt profile of a run as you denies a write to every path a fail_closed write entry guards', () => {
        const at = testHomeAndCheckout();
        const denies = profile('run:1', at.checkout, { run_as_you: true }).split('\n').filter((l) => l.startsWith('(deny file-write*'))
            .flatMap((l) => [...l.matchAll(/#"((?:[^"\\]|\\.)*)"/g)].map((m) => new RegExp(m[1])));
        const missed = failClosedWritePaths(at.home, at.checkout).filter(({ path }) => !denies.some((re) => re.test(path)))
            .map(({ entry, path }) => `${entry}: ${path.replace(at.dir, '<test>')}`);
        expect(missed, 'paths a fail_closed write entry guards that the profile lets a run write').toEqual([]);
    });
    test('every write the Seatbelt profile denies by name reports under the run\'s tag, so its refusal is recorded', () => {
        const at = testHomeAndCheckout();
        const untagged = profile('run:1', at.checkout, { run_as_you: true }).split('\n').filter((l) => l.startsWith('(deny file-write') && !l.endsWith(' (with message "dev.deepbuild.run:1"))'))
            .map((l) => l.slice(0, 60));
        expect(untagged, 'deny rules whose reports carry no tag').toEqual([]);
    });
    test('the Seatbelt profile denies a guarded file at the path it links to, a link made where a guarded folder would be, and a move of a folder on a guarded path, while a file inside a worktree\'s git folder stays movable', () => {
        const at = testHomeAndCheckout();
        mkdirSync(join(at.home, 'dotfiles'));
        writeFileSync(join(at.home, 'dotfiles', 'zshrc'), 'kept\n');
        symlinkSync(join(at.home, 'dotfiles', 'zshrc'), join(at.home, '.zshrc'));
        mkdirSync(join(at.checkout, '.git', 'worktrees', 'w'), { recursive: true });
        const lines = profile('run:1', at.checkout, { run_as_you: true }).split('\n');
        const regexes = (start) => lines.filter((l) => l.startsWith(start)).flatMap((l) => [...l.matchAll(/#"((?:[^"\\]|\\.)*)"/g)].map((m) => new RegExp(m[1])));
        const hits = (start, path) => regexes(start).some((re) => re.test(path));
        expect(hits('(deny file-write* ', join(at.home, 'dotfiles', 'zshrc')), 'the file ~/.zshrc links to').toBe(true);
        expect(hits('(deny file-write-create (require-all (vnode-type SYMLINK)', join(at.home, '.cursor')), 'a link made where ~/.cursor would be').toBe(true);
        expect(hits('(deny file-write-unlink ', join(at.checkout, '.git', 'worktrees', 'w')), 'a worktree\'s git folder moved aside').toBe(true);
        expect(hits('(deny file-write-unlink ', join(at.checkout, '.git', 'worktrees', 'w', 'HEAD')), 'a file git replaces inside a worktree\'s git folder').toBe(false);
    });
    test.skipIf(process.platform !== 'linux')('a run as you on bubblewrap is refused a guarded file at the path it links to, a link made where a guarded folder would be, and a move of a worktree\'s git folder', async () => {
        const at = testHomeAndCheckout();
        mkdirSync(join(at.home, 'dotfiles'));
        writeFileSync(join(at.home, 'dotfiles', 'zshrc'), 'kept\n');
        symlinkSync(join(at.home, 'dotfiles', 'zshrc'), join(at.home, '.zshrc'));
        mkdirSync(join(at.dir, 'elsewhere'));
        mkdirSync(join(at.checkout, '.git', 'worktrees', 'w'), { recursive: true });
        writeFileSync(join(at.checkout, '.git', 'worktrees', 'w', 'HEAD'), 'kept\n');
        const record = await openRecord({ path: join(at.dir, 'ledger.db'), now: Date.now });
        const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
        const sup = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } } });
        try {
            const script = [
                `echo changed >> '${join(at.home, '.zshrc')}'`,
                `ln -s '${join(at.dir, 'elsewhere')}' '${join(at.home, '.cursor')}'`,
                `mv '${join(at.checkout, '.git', 'worktrees', 'w')}' '${join(at.checkout, '.git', 'worktrees', 'aside')}'`,
                `echo moved > '${join(at.checkout, '.git', 'worktrees', 'w', 'HEAD.new')}' && mv '${join(at.checkout, '.git', 'worktrees', 'w', 'HEAD.new')}' '${join(at.checkout, '.git', 'worktrees', 'w', 'HEAD')}'`,
            ].join('; ');
            expect((await sup.start({ run: 'run:LINKED', argv: ['/bin/sh', '-c', `${script}; true`], cwd: at.checkout, grant: { run_as_you: true } })).status).toBe('started');
            await sup.wait('run:LINKED');
            expect(readFileSync(join(at.home, 'dotfiles', 'zshrc'), 'utf8'), 'the file ~/.zshrc links to').toBe('kept\n');
            expect(lstatSync(join(at.home, '.cursor'), { throwIfNoEntry: false }), 'a link where ~/.cursor would be').toBeUndefined();
            expect(existsSync(join(at.checkout, '.git', 'worktrees', 'aside')), 'a worktree\'s git folder moved aside').toBe(false);
            expect(readFileSync(join(at.checkout, '.git', 'worktrees', 'w', 'HEAD'), 'utf8'), 'a file git replaces inside a worktree\'s git folder').toBe('moved\n');
        }
        finally {
            await sup.close();
            await record.close();
        }
    }, 60_000);
    test.skipIf(process.platform !== 'linux')('a run as you on bubblewrap is refused every path a fail_closed write entry guards, and each refusal is recorded', async () => {
        const at = testHomeAndCheckout();
        const paths = failClosedWritePaths(at.home, at.checkout).map((p) => p.path).filter((p) => p.startsWith(`${at.dir}/`));
        for (const path of paths)
            mkdirSync(dirname(path), { recursive: true });
        writeFileSync(join(at.home, '.zshrc'), 'kept\n');
        const record = await openRecord({ path: join(at.dir, 'ledger.db'), now: Date.now });
        const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
        const sup = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } } });
        try {
            const script = [...paths, join(at.home, 'notes.txt')].map((p) => `echo changed > '${p}'`).join('; ');
            expect((await sup.start({ run: 'run:GUARDED', argv: ['/bin/sh', '-c', `${script}; true`], cwd: at.checkout, grant: { run_as_you: true } })).status).toBe('started');
            await sup.wait('run:GUARDED');
            const written = paths.filter((p) => existsSync(p) && readFileSync(p, 'utf8') === 'changed\n').map((p) => p.replace(at.dir, '<test>'));
            expect(written, 'guarded paths the run wrote').toEqual([]);
            expect(readFileSync(join(at.home, 'notes.txt'), 'utf8'), 'a path no entry guards, as you').toBe('changed\n');
            const denied = new Set((await record.read({ after: 0, limit: 10_000 })).filter((e) => e.kind === 'sandbox.denied').map((e) => e.data.target));
            expect(paths.filter((p) => !denied.has(p)).map((p) => p.replace(at.dir, '<test>')), 'refusals not recorded').toEqual([]);
        }
        finally {
            await sup.close();
            await record.close();
        }
    }, 60_000);
});

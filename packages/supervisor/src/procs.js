import { execFile, execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
export const HELPER = fileURLToPath(new URL('../dist/helper', import.meta.url));
export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const WINDOWS = process.platform === 'win32';
const SHELL_LINES = fileURLToPath(new URL('./shell-lines.mjs', import.meta.url));
const WINDOWS_NEEDS = ['SystemRoot', 'SystemDrive', 'windir', 'ComSpec', 'PATHEXT', 'NUMBER_OF_PROCESSORS', 'PROCESSOR_ARCHITECTURE'];
export const readsShellLines = (argv) => WINDOWS && argv[0] === '/bin/sh';
const NODE_OPTIONS_OF_WHAT_THE_SHELL_STARTS = 'DEEP_SHELL_NODE_OPTIONS';
export function withShell(launch) {
    if (!readsShellLines(launch.argv))
        return launch;
    const { NODE_OPTIONS: options, ...env } = launch.env;
    return { ...launch, argv: [process.execPath, '--preserve-symlinks', '--preserve-symlinks-main', SHELL_LINES, ...launch.argv.slice(1)], env: options === undefined ? env : { ...env, [NODE_OPTIONS_OF_WHAT_THE_SHELL_STARTS]: options } };
}
export const whatWindowsNeeds = () => (WINDOWS ? Object.fromEntries(WINDOWS_NEEDS.flatMap((name) => (process.env[name] === undefined ? [] : [[name, process.env[name]]]))) : {});
export async function sameCommandLine(argv) {
    const listed = await run(join(process.env.SystemRoot ?? 'C:/Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'), ['-NoProfile', '-NonInteractive', '-Command', "Get-CimInstance Win32_Process | ForEach-Object { '{0} {1}' -f $_.ProcessId, $_.CommandLine }"]);
    return listed.split(/\r?\n/).filter((line) => line.slice(line.indexOf(' ') + 1).replaceAll('"', '').trim() === argv.join(' ')).map((line) => Number(line.slice(0, line.indexOf(' '))));
}
export const ownPipe = (pipe) => new Promise((done, fail) => {
    execFile(HELPER, ['own-pipe', pipe], { windowsHide: true }, (error, _stdout, stderr) => (error ? fail(Error(stderr.trim() || error.message)) : done()));
});
function run(file, args) {
    return new Promise((resolve, reject) => {
        execFile(file, args, { env: { ...process.env, LC_ALL: 'C' }, maxBuffer: 64 * 1024 * 1024 }, (error, stdout) => {
            if (error)
                reject(error);
            else
                resolve(stdout);
        });
    });
}
let helperClient;
function startHelperClient() {
    const child = spawn(HELPER, ['serve'], { stdio: ['pipe', 'pipe', 'ignore'] });
    const stdin = child.stdin;
    const stdout = child.stdout;
    child.unref();
    stdin.unref?.();
    stdout.unref?.();
    const pending = [];
    let buffer = '';
    let expectedLines = null;
    let collected = [];
    let dead;
    const updateRef = () => {
        const handle = stdout;
        if (pending.length > 0 && !dead)
            handle.ref?.();
        else
            handle.unref?.();
    };
    const failAll = (reason) => {
        if (!dead)
            dead = reason;
        if (helperClient?.child === child)
            helperClient = undefined;
        for (const item of pending.splice(0))
            item.reject(reason);
        updateRef();
    };
    const drain = () => {
        for (;;) {
            const nl = buffer.indexOf('\n');
            if (nl < 0)
                break;
            const line = buffer.slice(0, nl);
            buffer = buffer.slice(nl + 1);
            if (expectedLines === null) {
                if (line.startsWith('OK ')) {
                    const count = Number(line.slice(3));
                    if (!Number.isInteger(count) || count < 0) {
                        failAll(Error(`malformed helper response: ${line}`));
                        return;
                    }
                    if (count === 0) {
                        pending.shift()?.resolve([]);
                        updateRef();
                    }
                    else {
                        expectedLines = count;
                        collected = [];
                    }
                }
                else if (line.startsWith('ERR ')) {
                    pending.shift()?.reject(Error(line.slice(4)));
                    updateRef();
                }
                else {
                    failAll(Error(`unexpected helper line: ${line}`));
                    return;
                }
            }
            else {
                collected.push(line);
                if (collected.length === expectedLines) {
                    const result = collected;
                    expectedLines = null;
                    collected = [];
                    pending.shift()?.resolve(result);
                    updateRef();
                }
            }
        }
    };
    stdout.setEncoding('utf8').on('data', (chunk) => {
        buffer += chunk;
        drain();
    });
    stdin.on('error', (err) => failAll(err instanceof Error ? err : Error(String(err))));
    child.on('error', (err) => failAll(err instanceof Error ? err : Error(String(err))));
    child.on('close', (code, signal) => failAll(Error(`supervisor helper closed (${code ?? signal ?? 'eof'})`)));
    return {
        child,
        ask(line) {
            if (dead)
                return Promise.reject(dead);
            return new Promise((resolve, reject) => {
                pending.push({ resolve, reject });
                updateRef();
                stdin.write(`${line}\n`);
            });
        },
    };
}
function askHelper(line) {
    helperClient ??= startHelperClient();
    return helperClient.ask(line);
}
export const listening = (port) => (process.platform === 'win32' ? listeningOnWindows(port) : listeningByLsof(port));
const listeningOnWindows = (port) => new Promise((done, fail) => {
    execFile(join(process.env.SystemRoot ?? 'C:/Windows', 'System32', 'netstat.exe'), ['-ano', '-p', 'TCP'], { windowsHide: true, maxBuffer: 16 << 20 }, (error, stdout) => {
        if (error)
            return fail(Error(`netstat can't list port ${port}'s listeners: ${error.message}`));
        const pids = String(stdout).split('\n').map((line) => line.trim().split(/\s+/)).filter(([protocol, local, , state]) => protocol === 'TCP' && state === 'LISTENING' && local?.endsWith(`:${port}`)).map((words) => Number(words[4]));
        done({ pids: [...new Set(pids)], empty: pids.length === 0 });
    });
});
const listeningByLsof = (port) => new Promise((done, fail) => {
    execFile(process.platform === 'darwin' ? '/usr/sbin/lsof' : '/usr/bin/lsof', ['-nP', '-w', `-iTCP:${port}`, '-sTCP:LISTEN', '-Fp'], { env: { ...process.env, LC_ALL: 'C' } }, (error, stdout, stderr) => {
        if (error && !(error.code === 1 && stdout.trim() === '' && stderr.trim() === ''))
            return fail(Error(`lsof can't list port ${port}'s listeners: ${stderr.trim() || error.message}`));
        done({ pids: [...new Set(String(stdout ?? '').split('\n').filter((l) => l.startsWith('p')).map((l) => Number(l.slice(1))))], empty: stdout.trim() === '' });
    });
});
export function processAlive(pid) {
    try {
        process.kill(pid, 0);
        return true;
    }
    catch (error) {
        const code = error.code;
        return code === 'EPERM' ? true : code === 'ESRCH' ? false : undefined;
    }
}
export const alive = (pid) => processAlive(pid) !== false;
export async function groupMembers(pgid) {
    if (!pgid || !alive(-pgid))
        return [];
    if (WINDOWS)
        return null;
    try {
        const [line = ''] = await askHelper(`members ${pgid}`);
        return line ? line.split(' ').map(Number) : [];
    }
    catch {
        return null;
    }
}
export async function groupCpu(pgid) {
    if (WINDOWS)
        return null;
    try {
        const [line = ''] = await askHelper(`cpu ${pgid}`);
        return line;
    }
    catch {
        return null;
    }
}
export function startNow(pid) {
    try {
        if (WINDOWS)
            return execFileSync(HELPER, ['procs', String(pid)], { encoding: 'utf8', windowsHide: true }).trim().split(/\s+/)[3] ?? '';
        return execFileSync(HELPER, ['start', String(pid)], { encoding: 'utf8' }).trim();
    }
    catch {
        return '';
    }
}
export async function table(pids) {
    if (pids && !pids.length)
        return new Map();
    if (WINDOWS) {
        const out = await run(HELPER, ['procs', ...(pids ?? []).map(String)]);
        const procs = new Map();
        for (const line of out.split('\n')) {
            const m = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(.+?)\s*$/.exec(line);
            if (m)
                procs.set(Number(m[1]), { pid: Number(m[1]), ppid: Number(m[2]), pgid: Number(m[3]), start: m[4] });
        }
        return procs;
    }
    const lines = await askHelper(pids ? `table ${pids.join(' ')}` : 'table');
    const procs = new Map();
    for (const line of lines) {
        const [pidStr, ppidStr, pgidStr, start] = line.split('\t');
        if (pidStr && ppidStr && pgidStr && start !== undefined) {
            procs.set(Number(pidStr), { pid: Number(pidStr), ppid: Number(ppidStr), pgid: Number(pgidStr), start });
        }
    }
    return procs;
}
export async function tokenOf(pid) {
    if (WINDOWS)
        return null;
    try {
        const [line = 'U'] = await askHelper(`token ${pid}`);
        if (line.startsWith('P '))
            return line.slice(2);
        if (line === 'N')
            return null;
        return undefined;
    }
    catch {
        return undefined;
    }
}
export async function scan(markers, bytes, cpu) {
    const found = new Map();
    if (!markers.length)
        return found;
    for (const line of (await run(HELPER, ['scan', ...markers])).split('\n')) {
        const [marker, pid, , , memory, ns] = line.split(' ');
        if (!marker || !pid)
            continue;
        (found.get(marker) ?? found.set(marker, []).get(marker)).push(Number(pid));
        bytes?.set(Number(pid), Number(memory ?? 0));
        if (ns !== undefined)
            cpu?.set(Number(pid), Number(ns));
    }
    return found;
}
export async function openUnder(dir) {
    if (WINDOWS)
        return [];
    const hex = Buffer.from(dir, 'utf8').toString('hex');
    const lines = await askHelper(`open ${process.pid} ${hex}`);
    return lines.flatMap((line) => {
        const tab = line.indexOf('\t');
        if (tab < 0)
            return [];
        const pid = Number(line.slice(0, tab));
        return Number.isInteger(pid) && pid !== process.pid ? [{ pid, command: line.slice(tab + 1) }] : [];
    });
}
export async function memoryPressure() {
    if (WINDOWS)
        return 'normal';
    const [line = 'normal'] = await askHelper('pressure');
    return line === 'critical' || line === 'warn' ? line : 'normal';
}
export async function availableMemoryMb() {
    if (WINDOWS)
        return undefined;
    const lines = await askHelper('available');
    if (!lines.length)
        return undefined;
    const mb = Number(lines[0]);
    return Number.isFinite(mb) && mb >= 0 ? mb : undefined;
}
export function mkfifo(path, mode = 0o600) {
    execFileSync(HELPER, ['mkfifo', mode.toString(8), path]);
}
const hexOf = (value) => Buffer.from(value, 'utf8').toString('hex');
const optHexOf = (value) => (value === undefined ? '-' : hexOf(value));
export async function keychainGet(service, account, keychain) {
    const [line = 'N'] = await askHelper(`kc-get ${hexOf(service)} ${optHexOf(account)} ${optHexOf(keychain)}`);
    if (line === 'N')
        return undefined;
    if (line.startsWith('V '))
        return Buffer.from(line.slice(2), 'hex').toString('utf8');
    return undefined;
}
export async function keychainSet(service, account, value, keychain) {
    await askHelper(`kc-set ${hexOf(service)} ${hexOf(account)} ${hexOf(value)} ${optHexOf(keychain)}`);
}
export async function keychainDelete(service, account, keychain) {
    await askHelper(`kc-del ${hexOf(service)} ${hexOf(account)} ${optHexOf(keychain)}`);
}

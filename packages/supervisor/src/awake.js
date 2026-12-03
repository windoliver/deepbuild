// The machine kept from idle sleep while the supervisor's runs go (#1520): an agent holds its own assertion only for
// its turn, and a check, a runner job or a drafting job runs on past it. One assertion however many runs overlap,
// let go a little after the last one ends, so the machine sleeps as soon as the work is done. On macOS it is one
// `caffeinate -i -w <hub pid>` child, stopped by its own PID: `-w` ends it with the hub, even on a crash. No setting
// changes and nothing asks; a closed lid on battery still sleeps. Other platforms hold nothing yet.
import { spawn } from 'node:child_process';
/** How long after the last run ends the assertion is kept, so back-to-back runs share one child: under the issue's 30 s. */
const RELEASE_MS = 10_000;
export class Awake {
    runs = 0;
    child;
    release;
    /** Whether a run holds the assertion now. */
    get held() {
        return this.runs > 0;
    }
    /** A run started: the assertion is held until it ends. */
    hold() {
        this.runs++;
        clearTimeout(this.release);
        this.release = undefined;
        if (this.child || process.platform !== 'darwin')
            return;
        const child = this.child = spawn('/usr/bin/caffeinate', ['-i', '-w', String(process.pid)], { stdio: 'ignore' });
        const gone = () => { if (this.child === child)
            this.child = undefined; };
        child.on('error', gone).on('exit', gone);
    }
    /** A run ended: once none is left, the assertion goes after RELEASE_MS unless another starts. */
    end() {
        if (--this.runs > 0)
            return;
        this.runs = 0;
        clearTimeout(this.release);
        this.release = setTimeout(() => this.stop(), RELEASE_MS).unref();
    }
    /** Lets the assertion go now: its child is stopped by its own PID. */
    stop() {
        clearTimeout(this.release);
        this.release = undefined;
        const child = this.child;
        this.child = undefined;
        // By its own PID, and never once it has exited, so never a PID the system gave another process since.
        child?.kill('SIGTERM');
    }
}

import { afterAll, describe, expect, it } from 'vitest';
import { argsOf, binaries, calibrate, cpuSeconds, HOST_BIN, hostsUnder, launch, panelDirOf, poll, sameScript, stop, t26, VIEW, windowReads, world, type App } from './world.ts';

const TAG = '#358.c98ecd01';
const MINUTE = 60_000;

afterAll(() => t26.cleanup(), MINUTE);

interface Shown { appCpu: number; hostCpu: number; hosts: number[] }

async function shownBy(app: App, panelDir: string, text: string, burn: number): Promise<Shown> {
  const hosts: number[] = [];
  const found = await poll(() => hostsUnder(app.pid)[0], 3 * MINUTE);
  expect(found, `panel ${VIEW}: no ${HOST_BIN} process the app started runs it: the app mounted it in its own process, which used ${cpuSeconds(app.pid)} s of CPU; its script costs ${burn.toFixed(2)} s to load. App log: ${app.err().slice(-800)}`).toBeDefined();
  hosts.push(found!.pid);
  const args = argsOf(found!.pid);
  expect(sameScript(panelDirOf(args), panelDir), `panel ${VIEW}: the ${HOST_BIN} the app started (${found!.pid}) doesn't run its installed script: ${args}`).toBe(true);
  const hostCpu = await poll(() => { const used = cpuSeconds(found!.pid) ?? 0; return used >= burn * 0.6 ? used : undefined; }, 3 * MINUTE);
  expect(hostCpu, `panel ${VIEW}: its script costs ${burn.toFixed(2)} s to load, and the ${HOST_BIN} the app started used only ${cpuSeconds(found!.pid)} s: it didn't load the panel's script`).toBeDefined();
  const window = await windowReads(app, text, 2 * MINUTE);
  expect(window.shown, `panel ${VIEW}: its tree never reached the window: the window's pixels lack "${text}" and read ${window.saw}`).toBe(true);
  for (const extra of hostsUnder(app.pid)) if (!hosts.includes(extra.pid)) hosts.push(extra.pid);
  return { appCpu: cpuSeconds(app.pid) ?? NaN, hostCpu: cpuSeconds(found!.pid) ?? NaN, hosts };
}

describe('#358 a panel `deep install` loads from outside the signed release, in the real app', () => {
  it(`${TAG} in the real app, a panel \`deep install\` loads from a package outside DeepBuild's signed release runs in ${HOST_BIN}: the app's process loads none of its scripts, and its tree reaches the window from the host`, async () => {
    const { app: appBin, host } = binaries();
    const burn = await calibrate(host);

    const loud = await world(burn.iterations);
    const app = launch(appBin, loud.home);
    let busy: Shown | undefined;
    try {
      busy = await shownBy(app, loud.panelDir, loud.text, burn.seconds);
    } finally {
      await stop(app, busy?.hosts ?? hostsUnder(app.pid).map((each) => each.pid));
      await t26.stopHub(loud.hub);
    }

    const still = await world(0);
    const control = launch(appBin, still.home);
    let quiet: Shown | undefined;
    try {
      quiet = await shownBy(control, still.panelDir, still.text, 0);
    } finally {
      await stop(control, quiet?.hosts ?? hostsUnder(control.pid).map((each) => each.pid));
      await t26.stopHub(still.hub);
    }

    const extra = busy!.appCpu - quiet!.appCpu;
    expect(Number.isFinite(extra), `panel ${VIEW}: the app's CPU time couldn't be read (${busy!.appCpu}, ${quiet!.appCpu})`).toBe(true);
    expect(extra, `panel ${VIEW}: the app's own process used ${extra.toFixed(2)} s more CPU with the panel whose script costs ${burn.seconds.toFixed(2)} s to load than with a quiet one: the app loaded its script`).toBeLessThan(burn.seconds * 0.3);
    expect(busy!.hostCpu - quiet!.hostCpu, `panel ${VIEW}: the ${HOST_BIN} used only ${(busy!.hostCpu - quiet!.hostCpu).toFixed(2)} s more with the loading script than with a quiet one`).toBeGreaterThan(burn.seconds * 0.6);
  }, 18 * MINUTE);
});

import { copyFileSync, existsSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { figure } from '../501/helpers.ts';
import {
  AC, CASES, CASE_3D, DOC, GPU_SUITE, LONG, PLATFORMS, REPO, arr, decodePng, drawnBits, gpuIn, gpuOnMac, image, inWork, int, isFlat, isObject, layersOf,
  mentions, obj, onReferenceMac, present, sameBytes, sha256, show, showIn, snapshotsIn, str, suiteIn, suiteOf, useNativeCleanup, useWork,
  type JsonObject, type Platform, type Suite,
} from './helpers.ts';

const work = useWork();
useNativeCleanup();
const ADAPTER: JsonObject = { call: 'adapter' };
const PIPELINES = join(REPO, 'tests', 'acceptance', '140', 'gpu', 'fixtures', 'pipelines.scene');
const CPU: Record<Platform, string> = { 'linux/amd64': 'x86_64', 'linux/arm64': 'aarch64' };

interface Row { feature: string; required: boolean; fallback: string | null; fixtures: string[] }
interface Opened { name: string; type: string; seam: string; reported: string[]; granted: string[]; withheld: string[]; table: Row[] }
function opened(reply: JsonObject, what: string): Opened {
  const adapter = obj(reply['adapter'], `${what}: adapter`);
  const names = (key: string): string[] => arr(reply[key], `${what}: ${key}`).map(String);
  return {
    name: str(adapter['name'], `${what}: adapter.name`), type: str(adapter['type'], `${what}: adapter.type`),
    seam: str(obj(reply['seam'], `${what}: seam`)['name'], `${what}: seam.name`),
    reported: names('reported'), granted: names('granted'), withheld: names('withheld'),
    table: arr(reply['table'], `${what}: table`).map((r, i) => {
      const o = obj(r, `${what}: table[${i}]`);
      return { feature: str(o['feature'], 'feature'), required: o['required'] === true, fallback: typeof o['fallback'] === 'string' ? o['fallback'] : null, fixtures: arr(o['fixtures'], 'fixtures').map(String) };
    }),
  };
}
interface Gated { feature: string; granted: boolean; took: string; fixtures: { fixture: string; result: string; took: string }[] }
function gated(reply: JsonObject, what: string): Gated {
  return {
    feature: str(reply['feature'], `${what}: feature`), granted: reply['granted'] === true, took: str(reply['took'], `${what}: took`),
    fixtures: arr(reply['fixtures'], `${what}: fixtures`).map((x, i) => {
      const o = obj(x, `${what}: fixtures[${i}]`);
      return { fixture: str(o['fixture'], 'fixture'), result: str(o['result'], 'result'), took: str(o['took'], 'took') };
    }),
  };
}

const familyOf = (s: Suite): string => str(obj(s.record['gpu'], 'record.gpu')['family'], 'record.gpu.family');

interface Frame { frame: number; epoch: number; settling: boolean; hash: string | null; pipelines: { key: string; epoch: number }[] }
function framesOf(reply: JsonObject, what: string): Frame[] {
  return arr(reply['frames'], `${what}: frames`).map((v, i) => {
    const f = obj(v, `${what}: frames[${i}]`);
    return {
      frame: int(f['frame'], `${what}: frames[${i}].frame`), epoch: int(f['device_epoch'], `${what}: frames[${i}].device_epoch`), settling: f['settling'] === true,
      hash: typeof f['pixel_hash'] === 'string' ? f['pixel_hash'] : null,
      pipelines: arr(f['pipelines'], `${what}: frames[${i}].pipelines`).map((p) => { const o = obj(p, 'a pipeline'); return { key: str(o['key'], 'pipeline key'), epoch: int(o['device_epoch'], 'pipeline epoch') }; }),
    };
  });
}
const BACKGROUND = sha256(Buffer.from(new Uint8Array(128 * 64 * 4).map((_, i) => (i % 4 === 3 ? 255 : 0))));

const KEY: JsonObject = { kind: 'press', class: 'document', label: 'Wave (key)', role: 'button' };
const CAMERA: JsonObject = { kind: 'device', class: 'document', label: 'Wave at the camera', role: 'button', device: { class: 'hands@1' }, fallback: 'wave_key' };
const keyOnly = (): JsonObject => ({ ...figure(), controls: { wave_key: KEY } });
const needsCapture = (): JsonObject => ({ ...figure(), controls: { wave: CAMERA, wave_key: KEY } });

for (const platform of PLATFORMS) {
  describe(`${AC[8]} ${platform}: #140's suites for the GPU and headless seams on lavapipe, and the seam the container has no backend for`, () => {
    it(`${AC[8]} ${platform}: the GPU seam opens lavapipe through Vulkan, and each feature-gated path's fixtures pass with the feature granted and with it absent, on the fallback its table names`, () => {
      const img = image(platform, 'gpu', work);
      const a = opened(gpuIn(img, work(), [ADAPTER], 'the adapter the seam opens')[0]!, 'the adapter call');
      expect([/vulkan/i.test(a.seam), /cpu/i.test(a.type)], `the seam is wgpu on Vulkan and its adapter a CPU one: ${a.seam}, ${a.name} (${a.type})`).toEqual([true, true]);
      const rows = a.table.filter((r) => !r.required);
      expect(rows.length, 'the tier\'s table has gated features').toBeGreaterThan(0);
      const f: string[] = [];
      for (const row of rows) {
        const call: JsonObject = { call: 'gated', feature: row.feature };
        const [ga, gg] = gpuIn(img, work(), [ADAPTER, call], `${row.feature} granted`);
        const [wa, wg] = gpuIn(img, work(), [ADAPTER, call], `${row.feature} absent`, ['--withhold', row.feature]);
        const granted = opened(ga!, `${row.feature} granted: the adapter call`);
        const absent = opened(wa!, `${row.feature} absent: the adapter call`);
        const on = gated(gg!, `${row.feature} granted: the gated call`);
        const off = gated(wg!, `${row.feature} absent: the gated call`);
        if (granted.name !== absent.name) f.push(`${row.feature}: the absent run opened another adapter (${absent.name}, not ${granted.name})`);
        if (!granted.granted.includes(row.feature) || !on.granted) f.push(`${row.feature}: lavapipe's device wasn't granted it, so its granted path didn't run (granted ${granted.granted.join(', ')})`);
        if (absent.granted.includes(row.feature) || !absent.withheld.includes(row.feature) || off.granted) f.push(`${row.feature}: the absent run's device still has it (granted ${absent.granted.join(', ')}; withheld ${absent.withheld.join(', ')})`);
        if (on.took !== row.feature) f.push(`${row.feature}: granted, it took ${on.took}, not its own path`);
        if (off.took !== row.fallback) f.push(`${row.feature}: absent, it took ${off.took}, not the table's fallback ${row.fallback}`);
        for (const [name, g, path] of [['granted', on, row.feature], ['absent', off, row.fallback]] as const) {
          const ran = g.fixtures.map((x) => x.fixture).sort();
          if (!sameBytes(ran, [...row.fixtures].sort())) f.push(`${row.feature} ${name}: ran ${ran.join(', ') || 'nothing'}, not its fixtures ${row.fixtures.join(', ')}`);
          for (const x of g.fixtures) if (x.result !== 'PASS' || x.took !== path) f.push(`${row.feature} ${name}: ${x.fixture} is ${x.result} on ${x.took}`);
        }
      }
      expect(f, `each gated feature, granted and absent, on ${a.name}`).toEqual([]);
    }, LONG);

    it(`${AC[8]} ${platform}: the exact-class fixtures give the same bits twice on lavapipe, and the bits the reference Mac's GPU, of another family, gives`, async () => {
      const img = image(platform, 'gpu', work);
      const [one, two] = [1, 2].map((n) => suiteIn(img, work(), `the GPU seam's suite on lavapipe, run ${n}`)) as [Suite, Suite];
      const bits = obj(one.record['fixtures'], 'record.fixtures');
      expect([one.parts['exact_class']?.['result'], Object.keys(bits).length > 0], `the exact-class fixtures ran on lavapipe: ${show(one.parts['exact_class'] ?? null)}`).toEqual(['PASS', true]);
      expect(sameBytes(two.record['fixtures'], bits), 'a second run in a fresh container gives every fixture the same bits').toBe(true);
      expect([one.parts['cross_family']?.['result'], one.asks.length], 'alone, lavapipe\'s record is one family: the comparison is BLOCKED with one ask').toEqual(['BLOCKED', 1]);
      await onReferenceMac('the other family\'s record');
      const macOut = work();
      const mac = suiteOf(gpuOnMac(macOut.out, [GPU_SUITE], 'the GPU seam\'s suite on the reference Mac')[0]!, (path) => path, 'the suite on the reference Mac');
      expect(familyOf(mac), 'the Mac\'s GPU and lavapipe are two families').not.toBe(familyOf(one));
      const w = work();
      copyFileSync(mac.file, join(w.dir, basename(mac.file)));
      const both = suiteIn(img, w, 'the suite on lavapipe against the Mac\'s record', {}, [inWork(basename(mac.file))]);
      expect([both.parts['exact_class']?.['result'], both.parts['cross_family']?.['result'], both.result], `every exact-class fixture's bits on lavapipe equal the Mac's: ${show(both.parts['cross_family'] ?? null)}`).toEqual(['PASS', 'PASS', 'PASS']);
    }, LONG);

    it(`${AC[8]} ${platform}: with a compile job held open and the device lost on lavapipe, nothing from the lost device is drawn and the next settled frame equals a clean start's`, () => {
      const img = image(platform, 'gpu', work);
      const w = work();
      copyFileSync(PIPELINES, join(w.dir, 'pipelines.scene'));
      const scene = inWork('pipelines.scene');
      const [held, lost, released, after] = gpuIn(img, w, [{ call: 'compile', scene, hold: true }, { call: 'lose_device' }, { call: 'release_job' }, { call: 'frames', scene, count: 60 }], 'the device lost with a job held');
      const was = int(lost!['lost_epoch'], 'lose_device: lost_epoch');
      const now = int(lost!['device_epoch'], 'lose_device: device_epoch');
      expect([held!['state'], held!['device_epoch'], now > was, released!['outcome']], `the held job compiled on the lost device, and what it returns is dropped: ${show(released)}`).toEqual(['held', was, true, 'dropped']);
      const frames = framesOf(after!, 'the frames after the loss');
      const stale = frames.flatMap((x) => [...(x.epoch === now ? [] : [`frame ${x.frame} drew on epoch ${x.epoch}`]), ...x.pipelines.filter((p) => p.epoch !== now).map((p) => `frame ${x.frame} drew pipeline ${p.key} made on epoch ${p.epoch}`)]);
      expect([frames.length > 0, stale], 'every frame after the loss draws on the new device with pipelines made on it').toEqual([true, []]);
      const settled = frames.find((x) => !x.settling);
      expect(new Set(settled?.pipelines.map((p) => p.key)).size, 'a frame settles drawing the scene\'s eight pipelines').toBe(8);
      const w2 = work();
      copyFileSync(PIPELINES, join(w2.dir, 'pipelines.scene'));
      const clean = framesOf(gpuIn(img, w2, [{ call: 'frames', scene, count: 60 }], 'a clean start')[0]!, 'a clean start').find((x) => !x.settling);
      expect([clean?.hash ?? null, clean?.hash === BACKGROUND], 'a clean start settles on the cells, not the background alone').toEqual([expect.any(String), false]);
      expect(settled!.hash, 'the first settled frame after the loss equals a clean start\'s by pixel hash').toBe(clean!.hash);
    }, LONG);

    it(`${AC[8]} ${platform}: the headless snapshot suite's three cases draw with no window, the GPU layer on lavapipe and not blank, and a second container gives the same evaluated data, item table, GPU layer and writer layers`, () => {
      const img = image(platform, 'gpu', work);
      const first = snapshotsIn(img, work());
      const second = snapshotsIn(img, work());
      const f: string[] = [];
      first.forEach((s, i) => {
        const name = CASES[i]!;
        const backends = obj(s.record['backends'], `${name}: backends`);
        const seam = (key: string): string => (isObject(backends[key]) ? String((backends[key] as JsonObject)['name']) : 'none');
        if (s.record['settling'] !== false) f.push(`${name}: the snapshot reports settling`);
        if (!/vulkan/i.test(seam('gpu'))) f.push(`${name}: its GPU backend is ${seam('gpu')}, not wgpu on Vulkan`);
        if (seam('cpu') !== CPU[platform]) f.push(`${name}: its CPU backend is ${seam('cpu')}, not ${CPU[platform]}`);
        for (const key of ['headless', 'fonts']) if (seam(key) === 'none') f.push(`${name}: it names no ${key} backend`);
        for (const [key, ext] of [['evaluated', 'bin'], ['items', 'json']] as const) {
          const file = join(s.out, `${String(s.record[key])}.${ext}`);
          if (!existsSync(file) || sha256(readFileSync(file)) !== s.record[key]) f.push(`${name}: its ${key} file isn't in the out folder under its hash`);
        }
        const pictures = [...(name === CASE_3D ? [s.record['gpu']] : []), ...layersOf(s.record).map((l) => l['png'])];
        if (name === CASE_3D && typeof s.record['gpu'] !== 'string') f.push(`${name}: it has no GPU layer`);
        if (name !== CASE_3D && layersOf(s.record).length === 0) f.push(`${name}: it has no 2D writer layer`);
        for (const hash of pictures) {
          const file = join(s.out, `${String(hash)}.png`);
          if (!existsSync(file)) f.push(`${name}: the picture ${String(hash)} isn't in the out folder`);
          else if (isFlat(decodePng(readFileSync(file)).rgba)) f.push(`${name}: the picture ${String(hash)} is blank`);
        }
        if (!sameBytes(drawnBits(s), drawnBits(second[i]!))) f.push(`${name}: a second container's snapshot differs: ${show(drawnBits(second[i]!))} against ${show(drawnBits(s))}`);
      });
      expect(f, 'the three headless snapshots on lavapipe').toEqual([]);
    }, LONG);

    it(`${AC[8]} ${platform}: a document that needs capture, a figure whose control reads the camera's hands, is refused with module_missing, naming the capture seam, and the same figure with its key control alone is presented`, () => {
      const img = image(platform, 'cpu', work);
      const [plain, refused] = showIn(img, work(), [present(DOC.a, keyOnly()), present(DOC.b, needsCapture())], 'a figure with a key control, and the same figure with a control that reads the camera');
      expect(plain!['outcome'], `the figure whose one control is a key press is presented: ${show(plain)}`).toBe('presented');
      expect(refused!['outcome'], `the figure whose control reads the camera is refused: ${show(refused)}`).toBe('refused');
      const missing = arr(refused!['issues'] ?? [], 'the refusal\'s issues').map((i) => obj(i, 'an issue')).filter((i) => i['code'] === 'module_missing' && i['severity'] === 'error');
      expect(missing.length, `an error issue is module_missing: ${show(refused)}`).toBeGreaterThan(0);
      expect(missing.some((i) => mentions(i, 'capture')), `it names the seam, capture: ${show(missing)}`).toBe(true);
    }, LONG);
  });
}

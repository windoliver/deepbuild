import { homedir } from 'node:os';
import { describe, expect, it } from 'vitest';
import { LONG, blocked, gpuIn, image, useWork, type Image as LinuxImage, type Work } from '../230/helpers.ts';
import { LOOK as BLEND_LOOK, blendDoc } from '../385/helpers.ts';
import {
  DEEP_GPU, LOOK, arr, compareToGolden, gpuReplies, maskDoc, needsMac, obj, outPng, str, useBuilds, useDir,
  type Image, type JsonObject, type MaskFixture,
} from '../4368/helpers.ts';

const builds = useBuilds([DEEP_GPU]);
const dir = useDir('deep-4368-c5-');
const work = useWork();
const PLATFORM = 'linux/arm64';
const FIXTURES = ['alpha', 'luminance', 'feather', 'oklab', 'blend'] as const;
type Fixture = (typeof FIXTURES)[number];

const layersCall = (f: Fixture): JsonObject => (f === 'blend'
  ? { call: 'layers', doc: blendDoc('multiply'), look: BLEND_LOOK, by: ['gpu_layer'] }
  : { call: 'layers', doc: maskDoc(f as MaskFixture), look: LOOK, by: ['gpu_layer'] });

function picturesOf(replies: JsonObject[], out: string, fixtures: readonly Fixture[], where: string): Map<Fixture, Image> {
  const got = new Map<Fixture, Image>();
  fixtures.forEach((f, i) => {
    const layer = obj(arr(replies[i]!['layers'], `${where} ${f}: layers`)[0], `${where} ${f}: layer main`);
    const side = obj(obj(layer['drawn'], `${where} ${f}: drawn`)['gpu_layer'], `${where} ${f}: drawn.gpu_layer`);
    expect(side['ok'], `${where} ${f}: the GPU layer draws the fixture, not refusing it: ${JSON.stringify(side)}`).not.toBe(false);
    got.set(f, outPng(out, side['png'], `${where} ${f}: the GPU layer's picture`));
  });
  return got;
}

function macPictures(fixtures: readonly Fixture[]): Map<Fixture, Image> {
  needsMac();
  const out = dir();
  return picturesOf(gpuReplies(builds.bin(DEEP_GPU), out, fixtures.map(layersCall)), out, fixtures, 'Metal');
}

function linuxPictures(img: LinuxImage, fixtures: readonly Fixture[], planted: string[] = []): Map<Fixture, Image> {
  const w: Work = work();
  const replies = gpuIn(img, w, fixtures.map(layersCall), `the GPU layer's pictures ${planted.join(' ')}`, planted);
  if (replies.some((r) => r['code'] === 'not_written')) blocked(`the container can't write its out folder: the container runtime doesn't share ${w.dir.replace(homedir(), '~')} with it; run from a checkout under a folder it shares (colima shares ~)`);
  return picturesOf(replies, w.out, fixtures, 'Vulkan');
}

function rendererOf(reply: JsonObject, where: string): { name: string; version: string; shaders: string[] } {
  const r = obj(reply['renderer'], `${where}: renderer2d's renderer`);
  return { name: str(r['name'], `${where}: renderer.name`), version: str(r['version'], `${where}: renderer.version`), shaders: arr(reply['shaders'], `${where}: shaders`).map(String).sort() };
}

describe('C5 the same WGSL pipelines render the same pixels on macOS Metal and on Linux Vulkan', () => {
  it('C5 renderer2d names the same unified renderer and the same WGSL sources on Metal and in the Linux container on Vulkan', () => {
    needsMac();
    const [macRenderer, macAdapter] = gpuReplies(builds.bin(DEEP_GPU), dir(), [{ call: 'renderer2d' }, { call: 'adapter' }]);
    const mac = rendererOf(macRenderer!, 'Metal');
    expect(mac.name, 'the live 2D renderer on the Mac is the unified one').not.toMatch(/^vello_gpu/);
    expect(macAdapter!['backend'], 'the Mac draws on Metal').toBe('metal');
    const img = image(PLATFORM, 'gpu', work);
    const [linuxRenderer, linuxAdapter] = gpuIn(img, work(), [{ call: 'renderer2d' }, { call: 'adapter' }], 'the renderer and the adapter');
    expect(str(obj(linuxAdapter!['seam'], 'Linux adapter: seam')['name'], 'seam.name'), 'the container draws on Vulkan').toBe('wgpu-vulkan');
    expect(rendererOf(linuxRenderer!, 'Vulkan'), 'the same renderer, version and WGSL sources on both platforms').toEqual(mac);
  }, LONG);

  it('C5 masks, an OKLab ramp and a multiply group drawn by the GPU layer on Linux Vulkan are within 1/255 per channel of the same drawn on macOS Metal', () => {
    const mac = macPictures(FIXTURES);
    const linux = linuxPictures(image(PLATFORM, 'gpu', work), FIXTURES);
    const problems: string[] = [];
    for (const f of FIXTURES) {
      const m = compareToGolden(linux.get(f)!, mac.get(f)!);
      if (m.pixels > 0) problems.push(`${f}: ${m.pixels} pixels differ by more than 1 code; worst ${m.worst} at ${JSON.stringify(m.at)}`);
    }
    expect(problems, 'every fixture is within 1/255 per channel across platforms').toEqual([]);
  }, LONG);

  it('C5 a Linux renderer that skips the feather is caught: its feathered mask is more than 1/255 off the Metal picture', () => {
    const mac = macPictures(['feather']);
    const planted = linuxPictures(image(PLATFORM, 'gpu', work), ['feather'], ['--planted', 'mask_skips_feather']);
    const m = compareToGolden(planted.get('feather')!, mac.get('feather')!);
    expect(m.worst, `the planted feather is off the Metal picture by ${m.worst} codes at ${JSON.stringify(m.at)}`).toBeGreaterThan(1);
  }, LONG);
});

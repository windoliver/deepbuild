export interface Facts {
  dev: string[];
  commands: Record<string, string>;
  env: string[];
  files: string[];
  gplConfigured: string[];
  fetchLines: string[];
}
export interface Picture { width: number; height: number; rgba: Uint8Array }
export interface FrameReading { frames: number; pixels: number; share_over_one: number; max_difference: number; psnr_db: number | null }

const base = (path: string): string => path.slice(path.lastIndexOf('/') + 1);

const GPU_DEVICE = /^(dri|kfd|dxg|mali\d*|nvidia.*|card\d+|renderD\d+)$/;
export function deviceFindings(dev: readonly string[]): string[] {
  return dev.filter((name) => GPU_DEVICE.test(name)).map((name) => `/dev/${name} is in the container`);
}

const SOFTWARE_DRI = /^(kms_)?swrast_dri\.so/;
const HARDWARE_DRIVER: [RegExp, string][] = [
  [/^libvulkan_(?!lvp[._])[a-z0-9_]+\.so/, 'a Vulkan driver other than lavapipe'],
  [/^(libnvidia|libGLX_nvidia|libEGL_nvidia|libnvoptix|libcuda)/i, 'an NVIDIA driver library'],
  [/^nvidia_(icd|layers)\.json$/, 'an NVIDIA driver manifest'],
  [/^(amdvlk|libamdocl|libigdgmm|libmali)/i, 'a vendor GPU driver library'],
  [/_drv_video\.so$/, 'a VA-API driver'],
  [/^libvdpau_[a-z0-9]+\.so/, 'a VDPAU driver'],
];
const LOADER_MANIFEST = /^\/(etc|usr\/share|usr\/local\/share|usr\/local\/etc)\/vulkan\/icd\.d\/[^/]+\.json$/;
export function driverFindings(files: readonly string[]): string[] {
  const found: string[] = [];
  for (const path of files) {
    const name = base(path);
    if (/_dri\.so(\.\d+)*$/.test(name) && !SOFTWARE_DRI.test(name)) found.push(`${path} is a DRI driver`);
    for (const [pattern, what] of HARDWARE_DRIVER) if (pattern.test(name)) found.push(`${path} is ${what}`);
    if (LOADER_MANIFEST.test(path)) found.push(`${path} is a driver manifest the system's Vulkan loader reads`);
  }
  return found;
}

const HUB_FILE: [RegExp, string][] = [
  [/^control\.token$/, 'a hub\'s control token'],
  [/^confirm\.key$/, 'a hub\'s confirm key'],
  [/^ledger\.db(-wal|-shm)?$/, 'a hub\'s record'],
  [/^hub\.sock$/, 'a hub\'s socket'],
];
const SECRET_NAME = /(TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIAL|API_?KEY|PRIVATE_?KEY)/i;
export function secretFindings(files: readonly string[], env: readonly string[]): string[] {
  const found: string[] = [];
  for (const path of files) for (const [pattern, what] of HUB_FILE) if (pattern.test(base(path))) found.push(`${path} is ${what}`);
  for (const line of env) {
    const at = line.indexOf('=');
    const name = at < 0 ? line : line.slice(0, at);
    if (at >= 0 && line.length > at + 1 && SECRET_NAME.test(name)) found.push(`the environment variable ${name} holds a value`);
  }
  return found;
}

const GPL_ENCODER = /^(lib)?(x264|x265|xvidcore|xvid)([._-]|$)/i;
export function gplFindings(files: readonly string[], gplConfigured: readonly string[]): string[] {
  const found: string[] = [];
  for (const path of files) {
    if (GPL_ENCODER.test(base(path))) found.push(`${path} is a GPL encoder`);
    else if (/^libpostproc\./.test(base(path))) found.push(`${path} is FFmpeg's GPL-only library`);
  }
  for (const path of gplConfigured) found.push(`${path} is an FFmpeg built with a GPL or non-free option`);
  return found;
}

export const FETCH_PATTERN = '((https?|ftp|git)://[^[:space:]<>]*(x264|x265|xvid))|((apt-get|apt|apk|dnf|yum|pacman|zypper|brew|conda)[^;&|]*(install|add)[^;&|]*(x264|x265|xvid))';
export const GPL_CONFIG_PATTERN = '--enable-(gpl|nonfree|libx264|libx265|libxvid)';
export function fetchFindings(lines: readonly string[]): string[] {
  return lines.filter((line) => line.trim() !== '').map((line) => `${line.slice(0, 300)} fetches a GPL encoder`);
}

export function listingFindings(facts: Facts, commands: readonly string[]): string[] {
  const found: string[] = [];
  for (const name of commands) {
    const at = facts.commands[name];
    if (!at) found.push(`${name} is not on the image's PATH`);
    else if (!facts.files.includes(at)) found.push(`${name} is at ${at}, which the listing of the image's files doesn't hold`);
  }
  if (facts.files.length < 100) found.push(`the listing holds ${facts.files.length} files, too few to be the image's`);
  if (!facts.dev.includes('null')) found.push('the listing of /dev holds no /dev/null, so it isn\'t the container\'s');
  if (!facts.env.some((line) => line.startsWith('PATH='))) found.push('the container\'s environment holds no PATH, so it wasn\'t read');
  return found;
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (typeof value === 'object' && value !== null) {
    const o = value as Record<string, unknown>;
    return `{${Object.keys(o).sort().map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}
export const sameBytes = (a: unknown, b: unknown): boolean => canonical(a) === canonical(b);

export interface Evaluated { t: number; evaluated: unknown }
export function evaluatedDifferences(mac: readonly Evaluated[], container: readonly Evaluated[]): string[] {
  const found: string[] = [];
  if (mac.length !== container.length) found.push(`the Mac evaluated ${mac.length} times and the container ${container.length}`);
  for (let k = 0; k < Math.min(mac.length, container.length); k++) {
    const a = mac[k]!; const b = container[k]!;
    if (a.t !== b.t) found.push(`time ${k}: the Mac's is ${a.t} flicks and the container's ${b.t}`);
    else if (!sameBytes(a.evaluated, b.evaluated)) found.push(`time ${k} (${a.t} flicks): the container's evaluated data differs from the Mac's`);
  }
  return found;
}
export function emptyEvaluated(list: readonly Evaluated[]): number[] {
  return list.flatMap((e, k) => {
    const nodes = (e.evaluated as { nodes?: unknown } | null)?.nodes;
    return Array.isArray(nodes) && nodes.length > 0 ? [] : [k];
  });
}

export function isFlat(rgba: Uint8Array): boolean {
  for (let i = 4; i < rgba.length; i++) if (rgba[i] !== rgba[i % 4]) return false;
  return true;
}

export function compareFrames(a: readonly Picture[], b: readonly Picture[]): FrameReading | string {
  if (a.length !== b.length || a.length === 0) return `${a.length} frames against ${b.length}`;
  let pixels = 0; let over = 0; let max = 0; let squares = 0;
  for (let k = 0; k < a.length; k++) {
    const x = a[k]!; const y = b[k]!;
    if (x.width !== y.width || x.height !== y.height) return `frame ${k} is ${x.width} × ${x.height} against ${y.width} × ${y.height}`;
    for (let p = 0; p < x.rgba.length; p += 4) {
      let worst = 0;
      for (let c = 0; c < 4; c++) {
        const d = Math.abs(x.rgba[p + c]! - y.rgba[p + c]!);
        if (d > worst) worst = d;
        if (c < 3) squares += d * d;
      }
      if (worst > 1) over++;
      if (worst > max) max = worst;
    }
    pixels += x.width * x.height;
  }
  const mse = squares / (pixels * 3);
  return { frames: a.length, pixels, share_over_one: over / pixels, max_difference: max, psnr_db: mse === 0 ? null : 10 * Math.log10((255 * 255) / mse) };
}

function mustName(found: readonly string[], named: RegExp, what: string): void {
  if (!found.some((line) => named.test(line))) throw Error(`the suite's own judge is broken: ${what} gives ${JSON.stringify(found)}, which names nothing like ${named}`);
}
function mustBeClean(found: readonly string[], what: string): void {
  if (found.length) throw Error(`the suite's own judge is broken: ${what} gives ${JSON.stringify(found)}`);
}

export function proveJudges(): void {
  mustName(deviceFindings(['null', 'zero', 'dri']), /\/dev\/dri/, 'a container with /dev/dri');
  mustName(deviceFindings(['null', 'renderD128']), /renderD128/, 'a container with a render node');
  mustBeClean(deviceFindings(['null', 'zero', 'shm', 'pts', 'urandom']), 'a container with no GPU device');

  mustName(driverFindings(['/usr/lib/x86_64-linux-gnu/dri/iris_dri.so']), /iris_dri\.so/, 'an image with a DRI driver');
  mustName(driverFindings(['/usr/lib/aarch64-linux-gnu/libvulkan_radeon.so']), /libvulkan_radeon/, 'an image with a hardware Vulkan driver');
  mustName(driverFindings(['/usr/share/vulkan/icd.d/lvp_icd.x86_64.json']), /icd\.d/, 'an image with a manifest for the system loader');
  mustName(driverFindings(['/usr/lib/x86_64-linux-gnu/libnvidia-glcore.so.550.54']), /libnvidia/, 'an image with an NVIDIA library');
  mustName(driverFindings(['/usr/lib/x86_64-linux-gnu/dri/iHD_drv_video.so']), /iHD_drv_video/, 'an image with a VA-API driver');
  mustBeClean(driverFindings(['/opt/deepbuild/lib/libvulkan_lvp.so', '/usr/lib/x86_64-linux-gnu/dri/swrast_dri.so', '/opt/deepbuild/bin/deep-show']), 'an image with lavapipe alone');

  mustName(secretFindings(['/root/.deepbuild/control.token'], []), /control\.token/, 'an image with a control token');
  mustName(secretFindings(['/srv/hub/.deepbuild/ledger.db-wal'], []), /hub's record/, 'an image with a hub\'s record');
  mustName(secretFindings([], ['PATH=/usr/bin', 'DEEP_CONTROL_TOKEN=planted']), /DEEP_CONTROL_TOKEN/, 'an image whose environment holds a token');
  mustBeClean(secretFindings(['/opt/deepbuild/bin/deep', '/usr/lib/ssl/openssl.cnf'], ['PATH=/usr/bin', 'HOME=/work/home', 'EMPTY_TOKEN=']), 'an image with no hub secret');

  mustName(gplFindings(['/usr/lib/x86_64-linux-gnu/libx264.so.164'], []), /libx264/, 'an image with libx264');
  mustName(gplFindings(['/usr/bin/x265'], []), /x265/, 'an image with x265');
  mustName(gplFindings(['/usr/lib/x86_64-linux-gnu/libpostproc.so.57'], []), /libpostproc/, 'an image with libpostproc');
  mustName(gplFindings([], ['/usr/bin/ffmpeg']), /\/usr\/bin\/ffmpeg/, 'an image whose FFmpeg was configured with a GPL option');
  mustBeClean(gplFindings(['/opt/deepbuild/lib/libavcodec.so.61', '/opt/deepbuild/bin/deep-show', '/usr/lib/x86_64-linux-gnu/libxcb.so.1'], []), 'an image with an LGPL FFmpeg alone');

  mustName(fetchFindings([['/usr/local/bin/get-codecs:3:curl -L https://example.org/x', '264.tar.bz2'].join('')]), /get-codecs/, 'an image with a script that fetches x264');
  mustBeClean(fetchFindings(['', '  ']), 'an image where nothing fetches one');

  const facts: Facts = { dev: ['null'], commands: { deep: '/opt/deepbuild/bin/deep' }, env: ['PATH=/usr/bin'], files: Array.from({ length: 200 }, (_, i) => `/usr/lib/f${i}`), gplConfigured: [], fetchLines: [] };
  mustName(listingFindings(facts, ['deep']), /doesn't hold/, 'a listing without the command it found');
  mustName(listingFindings({ ...facts, files: ['/opt/deepbuild/bin/deep'] }, ['deep']), /too few/, 'a listing of one file');
  mustBeClean(listingFindings({ ...facts, files: [...facts.files, '/opt/deepbuild/bin/deep'] }, ['deep']), 'a whole listing');

  const node = (result: string): Evaluated => ({ t: 0, evaluated: { nodes: [{ operator: 'core.transform', item: 'block', result }] } });
  mustName(evaluatedDifferences([node('aa')], [node('ab')]), /time 0/, 'evaluated data with one result changed');
  mustBeClean(evaluatedDifferences([node('aa')], [{ t: 0, evaluated: { nodes: [{ result: 'aa', item: 'block', operator: 'core.transform' }] } }]), 'evaluated data equal but for key order');
  if (emptyEvaluated([{ t: 0, evaluated: { nodes: [] } }]).length !== 1 || emptyEvaluated([node('aa')]).length !== 0) throw Error('the suite\'s own judge is broken: emptyEvaluated');

  const flat = new Uint8Array(16).fill(7);
  const drawn = Uint8Array.from([7, 7, 7, 7, 7, 7, 7, 7, 9, 7, 7, 7, 7, 7, 7, 7]);
  if (!isFlat(flat) || isFlat(drawn)) throw Error('the suite\'s own judge is broken: isFlat');
  const reading = compareFrames([{ width: 2, height: 2, rgba: flat }], [{ width: 2, height: 2, rgba: drawn }]);
  if (typeof reading === 'string' || reading.share_over_one !== 0.25 || reading.max_difference !== 2) throw Error(`the suite's own judge is broken: compareFrames gives ${JSON.stringify(reading)}`);
}

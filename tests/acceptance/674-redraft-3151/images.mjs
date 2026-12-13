import { encodeRgbaPng, sha256Hex } from './png.mjs';

const checker = encodeRgbaPng(4, 4, (x, y) => ((x + y) % 2 ? [255, 255, 255, 255] : [0, 0, 0, 255]));
const ramp = encodeRgbaPng(6, 5, (x, y) => [x * 51, y * 63, (x * y * 37) % 256, 255]);
const halfSeen = encodeRgbaPng(8, 8, (x, y) => [x * 36, 255 - y * 36, 128, [0, 64, 128, 255][(x + 2 * y) % 4]]);
const rings = encodeRgbaPng(64, 48, (x, y) => {
  const ring = Math.floor(Math.hypot(x - 32, y - 24)) % 4 < 2 ? 255 : 0;
  return [ring, (x * 4) % 256, (y * 5) % 256, 255];
});

export const assets = [checker, ramp, halfSeen, rings];

const image = (id, order, params) => ({
  id,
  kind: 'image@1',
  name: id,
  order,
  params: { alt: `the ${id} image`, ...params },
});

const items = [
  image('checker_fill', 'a0', { asset: sha256Hex(checker), box: [4, 4, 16, 16], fit: 'fill' }),
  image('checker_off_grid', 'a1', { asset: sha256Hex(checker), box: [24.5, 4.25, 13, 21], fit: 'fill' }),
  image('ramp_contain', 'a2', { asset: sha256Hex(ramp), box: [42, 4, 40, 20], fit: 'contain' }),
  image('ramp_cover', 'a3', { asset: sha256Hex(ramp), box: [86, 4, 20, 30], fit: 'cover' }),
  image('ramp_none', 'a4', { asset: sha256Hex(ramp), box: [110, 4, 12, 12], fit: 'none', anchors: { mid: [0.5, 0.5] } }),
  image('half_seen_crop', 'a5', { asset: sha256Hex(halfSeen), box: [126, 4, 25, 30], fit: 'fill', crop: [2, 1, 5, 6] }),
  image('ramp_under', 'a6', { asset: sha256Hex(ramp), box: [14, 50, 30, 30], fit: 'fill' }),
  image('half_seen_faded', 'a7', { asset: sha256Hex(halfSeen), box: [4, 40, 24, 24], opacity: 0.5 }),
  image('rings_quarter', 'a8', { asset: sha256Hex(rings), box: [50, 40, 16, 12], fit: 'fill' }),
  image('rings_contain', 'a9', { asset: sha256Hex(rings), box: [70, 40, 40, 30], fit: 'contain' }),
];

export const document = {
  format: 1,
  profile: 'board',
  title: 'Images without sampling',
  description: 'Each fit, a crop, an opacity, an off-grid box, an upscale and a downscale, none naming sampling.',
  size: [160, 96],
  items: Object.fromEntries(items.map((item) => [item.id, item])),
};

export const boxOf = (id) => document.items[id].params.box;

export const renders = [
  { golden: 'board-at-1x.png', size: [160, 96] },
  { golden: 'board-at-2.5x.png', size: [400, 240] },
];

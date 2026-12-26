import { rigGlb, type Joint, type Track } from '../5416/reference.ts';

export const ITEM = 'figure';
export const CLIP = 'hold';
export const SPAN_S = 2;
export const RATE = 120;

export const CHARACTER: Joint[] = [
  { name: 'root', parent: null, t: [0, 0, 0] },
  { name: 'upper', parent: 'root', t: [0, 0, 0] },
  { name: 'lower', parent: 'upper', t: [0.3, 0, 0] },
  { name: 'wrist', parent: 'lower', t: [0.25, 0, 0] },
  { name: 'head', parent: 'root', t: [0, 1.5, 0] },
];
export const TWIST: Track = { bone: 'upper', axis: 'X', times: [0, 0.7, 1.3, 2], deg: [0, 20, -10, 5] };

export const characterGlb = (): Buffer =>
  rigGlb({ joints: CHARACTER, table: CHARACTER.map((j) => j.name), clip: CLIP, tracks: [TWIST], generator: 'deepbuild acceptance 1933 redraft b: an arm and a head' });

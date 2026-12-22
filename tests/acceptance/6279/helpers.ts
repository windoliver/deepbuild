export const AC = {
  1: 'AC1 #6279.995f6d12',
  2: 'AC2 #6279.d667ef7f',
  3: 'AC3 #6279.91b7b6f0',
} as const;
export const PLANT = 'published_bare_lobes';
export const MATERIALS = ['plastic', 'metal'] as const;
export type Material = (typeof MATERIALS)[number];
export const METALLIC = { plastic: 0, metal: 1 } as const;

const WITHIN = 0.01;
export const apart = (value: number, reference: number): boolean => !(Math.abs(value / reference - 1) <= WITHIN);

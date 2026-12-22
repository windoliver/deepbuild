export const AC = {
  1: 'AC1 #6303.4ab9cb54',
  2: 'AC2 #6303.d478da7a',
  3: 'AC3 #6303.945df8b3',
} as const;

export const WITHIN = 0.01;
export const apart = (value: number, reference: number): boolean => !(Math.abs(value / reference - 1) <= WITHIN);

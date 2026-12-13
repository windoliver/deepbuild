import { OVAL_GATES, WIDTH, type Box3 } from '../923/fixtures.ts';

export const NEAR_G1: Box3 = { min: [-WIDTH / 2, -1, 3], max: [WIDTH / 2, 3, 7] };
export const NEAR_GATES: Record<string, Box3> = { ...OVAL_GATES, g1: NEAR_G1 };

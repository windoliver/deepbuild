import { COLUMNS, FUEL_BUDGET, MEMORY_MIB, grayScottText, logicWrites } from '../214-redraft-5376/gray-scott.ts';
import { BANNER } from './banner.ts';
import { TERRAIN } from './terrain.ts';

export interface LogicProgram {
  id: string;
  text: string;
  writes: Record<string, { type: string; count: number }>;
  budget: { fuel: number; memory: number };
}

export const GRAY_SCOTT: LogicProgram = { id: 'reaction', text: grayScottText(), writes: logicWrites(), budget: { fuel: FUEL_BUDGET, memory: MEMORY_MIB } };
export const PATTERN_CENTRE_DEG = (360 * 112) / COLUMNS;
export const PROGRAMS = [TERRAIN, BANNER, GRAY_SCOTT] as const;

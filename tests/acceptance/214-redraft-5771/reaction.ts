import { GRAY_SCOTT as AT_SIX_MILLION } from '../214-redraft-5773/gray-scott.ts';

export const FUEL_BUDGET = 10_000_000;
export const GRAY_SCOTT = { ...AT_SIX_MILLION, budget: { ...AT_SIX_MILLION.budget, fuel: FUEL_BUDGET } };

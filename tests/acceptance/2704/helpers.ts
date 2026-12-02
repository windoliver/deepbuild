import { vi } from 'vitest';

export * from './frames.ts';

vi.setConfig({ testTimeout: 3_600_000, hookTimeout: 3_600_000 });
export const TIMEOUT = 3_600_000;

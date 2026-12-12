import type { Box } from './png.js';

export interface ScreenElement { role: string; name: string; testId: string | null; label: string | null; explicitRole: string | null; tag: string; box: Box }

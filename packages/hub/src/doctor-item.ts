import type { DoctorItem } from '@deepbuild/contracts';

export interface Item { item: string; agent: string; code: DoctorItem['code']; level: 'ok' | 'warn' | 'fail' | 'skip'; evidence: string; fix: string }

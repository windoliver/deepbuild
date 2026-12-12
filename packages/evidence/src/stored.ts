import type { DigestState } from './digest.js';
import type { MediaType } from './intake.js';

export type Origin = 'deepbuild' | 'you' | 'agent';
export type Redaction = 'complete' | 'incomplete' | 'unknown';
export type ShareVia = 'export' | 'report' | 'post';
export interface License { name: string; allows: readonly ShareVia[] }
export interface LayerKey { id: string; parent: string | null; level: number }
export interface Step { step: string; startMs: number; endMs: number }

export interface Evidence {
  sha256: string;
  size: number;
  type: MediaType | 'text' | 'binary';
  kind: string;
  source: string;
  origin: Origin;
  redaction: Redaction;
  license: License;
  derivedFrom: readonly string[];
  parts?: readonly string[];
  intake: 'captured' | 'truncated';
  missing?: string;
  layer?: LayerKey;
  steps?: readonly Step[];
  sealed?: true;
}

export interface Stored extends Evidence { storedAt: number; continuation?: DigestState }

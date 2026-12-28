/*
 * SPDX-License-Identifier: Apache-2.0 WITH LLVM-exception
 * Copyright (c) the Wasmtime project authors
 * Ported from wasmtime tests/misc_testsuite/simd/edge-of-memory.wast at commit 3c8a3e79aa3188a1a12b3aebbaa097abccceac92
 */
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { EDGE, LATER_LOWER_WRITE, OUT3_END, edgeWat, flipByteAt, inBlockAtStep } from '../3976/programs.ts';

export const HERE = dirname(fileURLToPath(import.meta.url));

export type Width = 'i32.store8' | 'i32.store16' | 'i32.store' | 'f32.store' | 'i64.store' | 'f64.store' | 'memory.fill' | 'memory.copy';
export const WIDTHS: Record<Width, number> = { 'i32.store8': 1, 'i32.store16': 2, 'i32.store': 4, 'f32.store': 4, 'i64.store': 8, 'f64.store': 8, 'memory.fill': 8, 'memory.copy': 8 };
export const WIDTH_NAMES = Object.keys(WIDTHS) as Width[];
export const edgeOfSliceName = (width: Width): string => `edge_of_slice_${width.replace('.', '_')}`;

const minusOneAt = (width: Width, at: number): string => {
  const n = WIDTHS[width];
  if (width === 'memory.fill') return `(memory.fill (i32.const ${at}) (i32.const 0xFF) (i32.const ${n}))`;
  if (width === 'memory.copy') return `(memory.copy (i32.const ${at}) (i32.const ${EDGE.ones}) (i32.const ${n}))`;
  const value = width.startsWith('f32') ? '(f32.const -1)' : width.startsWith('f64') ? '(f64.const -1)' : width.startsWith('i64') ? '(i64.const -1)' : '(i32.const -1)';
  return `(${width} (i32.const ${at}) ${value})`;
};
function edgeOfSliceCase(width: Width): string {
  const n = WIDTHS[width];
  return `${inBlockAtStep(EDGE.edgeStep, EDGE.block, `${minusOneAt(width, OUT3_END - n)} (drop (i64.load (i32.const ${OUT3_END})))`)}
    ${inBlockAtStep(EDGE.strayStep, EDGE.block, `${minusOneAt(width, OUT3_END - n + 1)} ${flipByteAt(LATER_LOWER_WRITE)}`)}`;
}

export const SOURCES: Record<string, () => string> = Object.fromEntries(WIDTH_NAMES.map((width) => [edgeOfSliceName(width), () => edgeWat(edgeOfSliceCase(width))]));

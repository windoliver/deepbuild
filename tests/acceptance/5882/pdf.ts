import { inflateSync, deflateSync } from 'node:zlib';
import { M_PER_PX, planDoc, planSheet, sha256, type DrawnSheet } from '../1260/sheets.ts';
import type { JsonObject } from '../1219/judges.ts';

export const DRAWN_DPI = 300;
export const PT_PER_DRAWN_PX = 72 / DRAWN_DPI;
export const PAGES = 1;

export function greyOf(png: Buffer): { width: number; height: number; grey: Uint8Array } {
  let at = 8;
  let width = 0;
  let height = 0;
  const data: Buffer[] = [];
  while (at < png.length) {
    const len = png.readUInt32BE(at);
    const type = png.toString('latin1', at + 4, at + 8);
    const body = png.subarray(at + 8, at + 8 + len);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); }
    if (type === 'IDAT') data.push(body);
    at += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(data));
  const grey = new Uint8Array(width * height);
  for (let j = 0; j < height; j++) {
    if (raw[j * (width + 1)] !== 0) throw Error(`the #1260 sheet's row ${j} is filtered; this drawing reads only unfiltered rows`);
    grey.set(raw.subarray(j * (width + 1) + 1, (j + 1) * (width + 1)), j * width);
  }
  return { width, height, grey };
}

const pt = (px: number): string => ((px * 24) / 100).toFixed(2);

export function pdfOf(sheet: DrawnSheet): Buffer {
  const { width, height, grey } = greyOf(sheet.png);
  const ops: string[] = ['0 g'];
  for (let j = 0; j < height; j++) {
    let i = 0;
    while (i < width) {
      if (grey[j * width + i]! >= 128) { i++; continue; }
      const start = i;
      while (i < width && grey[j * width + i]! < 128) i++;
      ops.push(`${pt(start)} ${pt(height - j - 1)} ${pt(i - start)} ${pt(1)} re`);
    }
  }
  ops.push('f');
  const content = deflateSync(Buffer.from(`${ops.join('\n')}\n`, 'latin1'));
  const objects: Buffer[] = [
    Buffer.from('<< /Type /Catalog /Pages 2 0 R >>', 'latin1'),
    Buffer.from(`<< /Type /Pages /Kids [3 0 R] /Count ${PAGES} >>`, 'latin1'),
    Buffer.from(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pt(width)} ${pt(height)}] /Resources << >> /Contents 4 0 R >>`, 'latin1'),
    Buffer.concat([Buffer.from(`<< /Length ${content.length} /Filter /FlateDecode >>\nstream\n`, 'latin1'), content, Buffer.from('\nendstream', 'latin1')]),
  ];
  const parts: Buffer[] = [Buffer.from('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n', 'latin1')];
  const offsets: number[] = [];
  let length = parts[0]!.length;
  objects.forEach((body, k) => {
    offsets.push(length);
    const obj = Buffer.concat([Buffer.from(`${k + 1} 0 obj\n`, 'latin1'), body, Buffer.from('\nendobj\n', 'latin1')]);
    parts.push(obj);
    length += obj.length;
  });
  const xref = [`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`, ...offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`)].join('');
  parts.push(Buffer.from(`${xref}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${length}\n%%EOF\n`, 'latin1'));
  return Buffer.concat(parts);
}

let drawn: { pdf: Buffer; sha: string } | undefined;
export function planPdf(): { pdf: Buffer; sha: string } {
  if (drawn) return drawn;
  const pdf = pdfOf(planSheet());
  drawn = { pdf, sha: sha256(pdf) };
  return drawn;
}

type P = [number, number];
const atDpi = (p: P, dpi: number): P => [Math.round(((p[0] * dpi) / DRAWN_DPI) * 1000) / 1000, Math.round(((p[1] * dpi) / DRAWN_DPI) * 1000) / 1000];
export const mPerPxAt = (dpi: number): number => (M_PER_PX * DRAWN_DPI) / dpi;

export function pdfDoc(page: number, dpi: number): JsonObject {
  const doc = planDoc();
  const sheet = planSheet();
  const { sha } = planPdf();
  const cal = sheet.calibrate as { a: P; b: P; length: number };
  const items = doc['items'] as Record<string, JsonObject>;
  const item = items['sheet']!;
  const params = item['params'] as JsonObject;
  const title = `A two-room house built from page ${page} of its plan sheet's PDF at ${dpi} dpi`;
  return {
    ...doc,
    title,
    description: `${title}: a #5882 acceptance fixture.`,
    assets: { 'plan-sheet-pdf': { sha256: sha, license: params['license']! } },
    items: {
      ...items,
      sheet: {
        ...item,
        params: {
          ...params,
          image: sha,
          page,
          dpi,
          calibrate: { a: atDpi(cal.a, dpi), b: atDpi(cal.b, dpi), length: cal.length },
          origin: atDpi(sheet.origin, dpi),
        },
      },
    },
  };
}

const ulid = (prefix: string, n: number): string => `${prefix}${String(n).padStart(26 - prefix.length, '0')}`;
export const docId = (n: number): string => ulid('01JB5882D', n);

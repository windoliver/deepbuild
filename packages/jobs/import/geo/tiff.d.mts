export interface Tiff { width: number; height: number; dtype: 'i16' | 'i32' | 'f32'; values: Float64Array; nodata: number | undefined }
export function readTiff(bytes: Buffer): Tiff;
export function georeferenced(t: Tiff): { geographic: boolean; projected: boolean; toModel: (col: number, row: number) => [number, number]; toCell: (x: number, y: number) => [number, number] };

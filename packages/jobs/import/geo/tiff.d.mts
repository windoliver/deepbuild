export interface Tiff { width: number; height: number; dtype: 'u8' | 'u16' | 'u32' | 'i16' | 'i32' | 'f32' | 'f64'; values: Float64Array; nodata: number | undefined }
export function readTiff(bytes: Buffer, role?: 'height' | 'data'): Tiff;
export function georeferenced(t: Tiff): { geographic: boolean; projected: boolean; toModel: (col: number, row: number) => [number, number]; toCell: (x: number, y: number) => [number, number] };

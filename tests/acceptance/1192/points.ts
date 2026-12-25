export type LonLat = [number, number];
export type Xy = [number, number];
export interface GeoRow { key: string; lon: number; lat: number }

export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const normal = (next: () => number): number => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());
export const keyOf = (prefix: string, i: number): string => `${prefix}${String(i).padStart(6, '0')}`;

export const H3_RESOLUTION = 4;
export function h3Rows(): GeoRow[] {
  const next = seeded(11920);
  const anywhere = (): LonLat => [360 * next() - 180, (Math.asin(2 * next() - 1) * 180) / Math.PI];
  const towns = Array.from({ length: 10 }, (): LonLat => { const [lon, lat] = anywhere(); return [lon * 0.9, lat * 0.6]; });
  return Array.from({ length: 1000 }, (_, i) => {
    const [lon, lat] = i % 2 === 0 ? anywhere() : [towns[(i >> 1) % 10]![0] + 0.3 * normal(next), towns[(i >> 1) % 10]![1] + 0.3 * normal(next)];
    return { key: keyOf('h', i), lon, lat };
  });
}

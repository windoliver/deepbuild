export interface Source { Intensity: number; IntensityUnits: string; InnerConeAngle: number; OuterConeAngle: number }
export interface Spot { inner: number; outer: number; power: number }

export const MIN_GAP_RAD = 0.001;

export const toRad = (deg: number): number => (deg * Math.PI) / 180;
export const toDeg = (rad: number): number => (rad * 180) / Math.PI;

export const coneSolidAngle = (halfAngleDeg: number): number => 2 * Math.PI * (1 - Math.cos(toRad(halfAngleDeg)));

export function wholeSphereLumens(s: Source, outerDeg: number): number {
  const candela = s.IntensityUnits === 'Candelas' ? s.Intensity : s.Intensity / coneSolidAngle(outerDeg);
  return 4 * Math.PI * candela;
}

export const effectiveOuter = (s: Source): number => Math.max(s.OuterConeAngle, toDeg(toRad(s.InnerConeAngle) + MIN_GAP_RAD));

export const oneConeSpot = (s: Source): Spot =>
  ({ inner: s.InnerConeAngle, outer: effectiveOuter(s), power: wholeSphereLumens(s, effectiveOuter(s)) });

export const pinnedSpot = (s: Source): Spot =>
  ({ inner: Math.min(s.InnerConeAngle, s.OuterConeAngle), outer: s.OuterConeAngle, power: wholeSphereLumens(s, s.OuterConeAngle) });

export const rawOuterPowerSpot = (s: Source): Spot =>
  ({ inner: s.InnerConeAngle, outer: effectiveOuter(s), power: wholeSphereLumens(s, s.OuterConeAngle) });

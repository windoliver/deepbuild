export type Rgb = [number, number, number];
export interface BarePart { color: Rgb; metallic: 0 | 1; roughness: number }

const HALF_VECTOR_HEIGHTS = 384;
const HALF_VECTOR_TURNS = 192;
const VIEW_COSINES = 64;
const DIELECTRIC_F0 = 0.04;
const MEAN_SCHLICK_WEIGHT = 1 / 21;

interface SplitAlbedo { ofF0: number; ofF90: number }

function singleScatter(cosView: number, roughness: number): SplitAlbedo {
  const alphaSquared = roughness ** 4;
  const sinView = Math.sqrt(1 - cosView ** 2);
  const smithRoot = (cosine: number): number => Math.sqrt(alphaSquared + (1 - alphaSquared) * cosine ** 2);
  let [ofF0, ofF90] = [0, 0];
  for (let i = 0; i < HALF_VECTOR_HEIGHTS; i++) {
    const s = (i + 0.5) / HALF_VECTOR_HEIGHTS;
    const [cosHalf, sinHalf] = [s / smithRoot(s), (roughness ** 2 * Math.sqrt(1 - s ** 2)) / smithRoot(s)];
    for (let j = 0; j < HALF_VECTOR_TURNS; j++) {
      const viewDotHalf = sinView * sinHalf * Math.cos((Math.PI * (j + 0.5)) / HALF_VECTOR_TURNS) + cosView * cosHalf;
      const cosLight = 2 * viewDotHalf * cosHalf - cosView;
      if (viewDotHalf <= 0 || cosLight <= 0) continue;
      const visibility = 0.5 / (cosLight * smithRoot(cosView) + cosView * smithRoot(cosLight));
      const share = (2 * s * 4 * visibility * cosLight * viewDotHalf) / cosHalf;
      const schlick = (1 - viewDotHalf) ** 5;
      ofF0 += share * (1 - schlick);
      ofF90 += share * schlick;
    }
  }
  const samples = HALF_VECTOR_HEIGHTS * HALF_VECTOR_TURNS;
  return { ofF0: ofF0 / samples, ofF90: ofF90 / samples };
}

function cosineMeanOfWhiteLobe(roughness: number): number {
  let sum = 0;
  for (let i = 0; i < VIEW_COSINES; i++) {
    const cosine = (i + 0.5) / VIEW_COSINES;
    const { ofF0, ofF90 } = singleScatter(cosine, roughness);
    sum += 2 * cosine * (ofF0 + ofF90);
  }
  return sum / VIEW_COSINES;
}

export function bareAlbedo({ color, metallic, roughness }: BarePart, viewDegrees: number): Rgb {
  const { ofF0, ofF90 } = singleScatter(Math.cos((viewDegrees * Math.PI) / 180), roughness);
  if (metallic === 0) {
    const specular = DIELECTRIC_F0 * ofF0 + ofF90;
    return color.map((base) => specular + base * (1 - specular)) as Rgb;
  }
  const whiteMean = cosineMeanOfWhiteLobe(roughness);
  return color.map((f0) => {
    const fresnelMean = f0 + (1 - f0) * MEAN_SCHLICK_WEIGHT;
    const tint = (fresnelMean ** 2 * whiteMean) / (1 - fresnelMean * (1 - whiteMean));
    return f0 * ofF0 + ofF90 + tint * (1 - ofF0 - ofF90);
  }) as Rgb;
}

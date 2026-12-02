export function hubPlantEnv(): Record<string, string | undefined> {
  return { DEEP_HUB_PLANT: process.env.DEEP_HUB_PLANT };
}

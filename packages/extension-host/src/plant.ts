export function toolPlantEnv(plant: string | undefined, jobPlant?: string, trainPlant?: string, worldPlant?: string): Record<string, string> {
  return { ...(plant ? { DEEP_5329_PLANT: plant } : {}), ...(jobPlant ? { DEEP_517_PLANT: jobPlant } : {}), ...(trainPlant ? { DEEP_4285_PLANT: trainPlant } : {}), ...(worldPlant ? { DEEP_5923_PLANT: worldPlant } : {}) };
}

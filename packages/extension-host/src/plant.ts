export function toolPlantEnv(plant: string | undefined, jobPlant?: string): Record<string, string> {
  return { ...(plant ? { DEEP_5329_PLANT: plant } : {}), ...(jobPlant ? { DEEP_517_PLANT: jobPlant } : {}) };
}

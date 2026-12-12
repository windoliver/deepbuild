export function toolPlantEnv(plant: string | undefined): Record<string, string> {
  return plant ? { DEEP_5329_PLANT: plant } : {};
}

const JOB = ['DEEP_517_PLANT', 'DEEP_4285_PLANT', 'DEEP_5923_PLANT', 'DEEP_4241_PLANT', 'DEEP_4241_TRIALS'];

export function toolPlantEnv(job: boolean): Record<string, string> {
  return Object.fromEntries(['DEEP_5329_PLANT', ...(job ? JOB : [])].flatMap((name) => {
    const value = process.env[name];
    return value ? [[name, value]] : [];
  }));
}

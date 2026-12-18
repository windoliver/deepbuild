async function gate(needs) {
  if (!navigator.gpu) return { lacks: 'WebGPU' };
  const adapter = await navigator.gpu.requestAdapter().catch(() => null);
  if (!adapter) return { lacks: 'a WebGPU adapter' };
  const features = [];
  for (const f of needs.features) {
    if (!adapter.features.has(f)) return { lacks: f };
    features.push(f);
  }
  for (const set of needs.any_of) {
    const f = set.find((x) => adapter.features.has(x));
    if (!f) return { lacks: set.join(' or ') };
    features.push(f);
  }
  for (const [k, v] of Object.entries(needs.limits)) {
    const has = adapter.limits[k];
    if (has === undefined || (k.startsWith('min') ? v < has : v > has)) return { lacks: k };
  }
  return { request: { features, any_of: [], limits: needs.limits } };
}

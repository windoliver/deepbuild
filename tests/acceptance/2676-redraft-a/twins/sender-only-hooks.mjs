const KEPT_FILTERS = /const FILTERS = \[REPORTS_BY_SUBSYSTEM, REPORTS_BY_KERNEL, REPORTS\];/;

export async function load(url, context, nextLoad) {
  const loaded = await nextLoad(url, context);
  if (!url.endsWith('/packages/supervisor/dist/supervisor.js')) return loaded;
  const source = String(loaded.source);
  if (!KEPT_FILTERS.test(source)) throw Error('twin sender-only-filter: the supervisor no longer lists its filters as the base did');
  return { ...loaded, source: source.replace(KEPT_FILTERS, 'const FILTERS = [REPORTS];') };
}

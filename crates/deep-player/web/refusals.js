function refusal(e) {
  let r;
  try { r = JSON.parse(String(e)); } catch { return String(e); }
  if (typeof r !== 'object' || !r) return String(r);
  const save = r.save ?? r.damaged?.[0]?.hash;
  if (r.code === 'save_damaged') return `The save ${save} fails its hash, so it isn't opened.`;
  const differs = (r.differs ?? []).map((d) => (d.what === 'play' ? `the state this piece's recorded play holds at step ${d.step}` : `this piece's ${d.what}`));
  return `The save ${save} isn't opened: it doesn't match ${differs.join(', ') || 'this piece'}.`;
}
function recordRefusal(e, hash) {
  let r;
  try { r = JSON.parse(String(e)); } catch { r = {}; }
  const said = (r?.differs ?? []).map((d) => (d.what === 'hash' ? 'its bytes fail the SHA-256 that names it'
    : d.what === 'array' ? `its ${d.array} isn't the ${d.piece ? `${d.piece.count} ${d.piece.type}` : 'nothing'} this piece takes`
    : d.what === 'layout' ? `its layout ${d.record} isn't one this piece takes (${(d.accepts ?? []).join(', ')})`
    : `it doesn't fit this piece's ${d.what}`));
  return `The record ${hash} isn't taken: ${said.join('; ') || String(e)}.`;
}
function profileRefusal(e, hash) {
  let r;
  try { r = JSON.parse(String(e)); } catch { r = {}; }
  return r?.notice ?? (r?.code === 'profile_damaged' ? `The profile record ${hash} fails the SHA-256 that names it, so it isn't opened.`
    : `The profile record ${hash} isn't opened: ${r?.what ?? String(e)}.`);
}

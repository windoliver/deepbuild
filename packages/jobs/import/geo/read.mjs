import { Refused } from './rings.mjs';

function featureOf(raw, index, file) {
  const g = raw?.type === 'Feature' ? raw.geometry : raw;
  if (!g || typeof g.type !== 'string') throw new Refused('geo.geometry', `feature ${index} of ${file} has no geometry`);
  return { index, file, type: g.type, coordinates: g.coordinates, properties: { ...(raw?.properties ?? {}) }, id: raw?.id };
}

export function geojsonFeatures(text, file) {
  let doc;
  try { doc = JSON.parse(text); } catch (e) { throw new Refused('geo.json', `${file} isn't JSON: ${e.message}`); }
  const list = doc?.type === 'FeatureCollection' ? doc.features : doc?.type === 'Feature' ? [doc] : null;
  if (!Array.isArray(list)) throw new Refused('geo.json', `${file} is no GeoJSON FeatureCollection or Feature`);
  return list.map((f, i) => featureOf(f, i, file));
}

export function topojsonFeatures(text, file) {
  let topo;
  try { topo = JSON.parse(text); } catch (e) { throw new Refused('geo.json', `${file} isn't JSON: ${e.message}`); }
  if (topo?.type !== 'Topology' || !Array.isArray(topo.arcs) || typeof topo.objects !== 'object') throw new Refused('geo.json', `${file} is no TopoJSON Topology`);
  const t = topo.transform;
  const position = t ? (p) => [p[0] * t.scale[0] + t.translate[0], p[1] * t.scale[1] + t.translate[1]] : (p) => [p[0], p[1]];
  const arcs = topo.arcs.map((arc) => {
    if (!t) return arc.map((p) => [p[0], p[1]]);
    let x = 0, y = 0;
    return arc.map((p) => { x += p[0]; y += p[1]; return position([x, y]); });
  });
  const ring = (refs) => {
    const out = [];
    for (const r of refs) {
      const arc = arcs[r < 0 ? ~r : r];
      if (!arc) throw new Refused('geo.json', `${file} names arc ${r < 0 ? ~r : r}, which it lacks`);
      const run = r < 0 ? [...arc].reverse() : arc;
      out.push(...(out.length ? run.slice(1) : run));
    }
    return out;
  };
  const geometries = [];
  const walk = (g) => (g?.type === 'GeometryCollection' ? g.geometries.forEach(walk) : geometries.push(g));
  for (const name of Object.keys(topo.objects)) walk(topo.objects[name]);
  return geometries.map((g, index) => {
    const base = { index, file, type: g?.type, properties: { ...(g?.properties ?? {}) }, id: g?.id };
    switch (g?.type) {
      case 'Polygon': return { ...base, coordinates: g.arcs.map(ring) };
      case 'MultiPolygon': return { ...base, coordinates: g.arcs.map((p) => p.map(ring)) };
      case 'LineString': return { ...base, coordinates: ring(g.arcs) };
      case 'MultiLineString': return { ...base, coordinates: g.arcs.map(ring) };
      case 'Point': return { ...base, coordinates: position(g.coordinates) };
      case 'MultiPoint': return { ...base, coordinates: g.coordinates.map(position) };
      default: throw new Refused('geo.geometry', `feature ${index} of ${file} is a ${g?.type}; a layer takes polygons, lines and points`);
    }
  });
}

import type { Mat4, Vec3 } from './judge.ts';

export interface Part { name: string; min: Vec3; max: Vec3 }
export interface Placement { at: Vec3; turnDeg: number }

export const BRACKET: Part = { name: 'bracket', min: [0, 0, 0], max: [60, 40, 5] };
export const BOLT: Part = { name: 'bolt', min: [-2, -2, 0], max: [2, 2, 12] };
export const BOLT_PLACES: Placement[] = [
  { at: [10, 10, 5], turnDeg: 0 }, { at: [50, 10, 5], turnDeg: 0 }, { at: [10, 30, 5], turnDeg: 0 }, { at: [50, 30, 5], turnDeg: 90 },
];
export const BRACKET_PLACE: Placement = { at: [0, 0, 0], turnDeg: 0 };

export function matrixOf(p: Placement): Mat4 {
  const a = (p.turnDeg * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, p.at[0], p.at[1], p.at[2], 1];
}

const CORNERS = (min: Vec3, max: Vec3): Vec3[] => [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [i & 1 ? max[0] : min[0], i & 2 ? max[1] : min[1], i & 4 ? max[2] : min[2]]);
const FACES = [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]];
const NORMALS: Vec3[] = [[0, 0, -1], [0, 0, 1], [0, -1, 0], [0, 1, 0], [-1, 0, 0], [1, 0, 0]];
const real = (n: number): string => { const r = Math.abs(n) < 1e-15 ? 0 : n; return Number.isInteger(r) ? `${r}.` : String(r); };

export function assemblyStep(): Buffer {
  const lines: string[] = [];
  let n = 0;
  const e = (text: string): string => { n += 1; lines.push(`#${n} = ${text};`); return `#${n}`; };
  const mm = e('( LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.) )');
  const angle = e('( NAMED_UNIT(*) PLANE_ANGLE_UNIT() SI_UNIT($,.RADIAN.) )');
  const solidAngle = e('( NAMED_UNIT(*) SI_UNIT($,.STERADIAN.) SOLID_ANGLE_UNIT() )');
  const uncertainty = e(`UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-07),${mm},'distance_accuracy_value','confusion accuracy')`);
  const context = e(`( GEOMETRIC_REPRESENTATION_CONTEXT(3) GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((${uncertainty})) GLOBAL_UNIT_ASSIGNED_CONTEXT((${mm},${angle},${solidAngle})) REPRESENTATION_CONTEXT('Context #1','3D Context with UNIT and UNCERTAINTY') )`);
  const app = e("APPLICATION_CONTEXT('core data for automotive mechanical design processes')");
  e(`APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,${app})`);
  const productContext = e(`PRODUCT_CONTEXT('',${app},'mechanical')`);
  const definitionContext = e(`PRODUCT_DEFINITION_CONTEXT('part definition',${app},'design')`);
  const point = (p: Vec3): string => e(`CARTESIAN_POINT('',(${p.map(real).join(',')}))`);
  const direction = (d: Vec3): string => e(`DIRECTION('',(${d.map(real).join(',')}))`);
  const axis = (p: Placement): string => {
    const a = (p.turnDeg * Math.PI) / 180;
    return e(`AXIS2_PLACEMENT_3D('',${point(p.at)},${direction([0, 0, 1])},${direction([Math.cos(a), Math.sin(a), 0])})`);
  };
  const product = (name: string): { definition: string; shape: string } => {
    const p = e(`PRODUCT('${name}','${name}','',(${productContext}))`);
    const formation = e(`PRODUCT_DEFINITION_FORMATION('','',${p})`);
    const definition = e(`PRODUCT_DEFINITION('design','',${formation},${definitionContext})`);
    return { definition, shape: e(`PRODUCT_DEFINITION_SHAPE('','',${definition})`) };
  };
  const partRep = (part: Part): { definition: string; rep: string; origin: string } => {
    const { definition, shape } = product(part.name);
    const origin = axis({ at: [0, 0, 0], turnDeg: 0 });
    const corners = CORNERS(part.min, part.max);
    const vertices = corners.map((c) => e(`VERTEX_POINT('',${point(c)})`));
    const edges = new Map<string, string>();
    const edge = (a: number, b: number): string => {
      const [lo, hi] = a < b ? [a, b] : [b, a];
      const id = `${lo}-${hi}`;
      if (!edges.has(id)) {
        const d = corners[hi]!.map((v, k) => v - corners[lo]![k]!) as Vec3;
        const len = Math.hypot(...d);
        const line = e(`LINE('',${point(corners[lo]!)},${e(`VECTOR('',${direction(d.map((v) => v / len) as Vec3)},${real(len)})`)})`);
        edges.set(id, e(`EDGE_CURVE('',${vertices[lo]},${vertices[hi]},${line},.T.)`));
      }
      return e(`ORIENTED_EDGE('',*,*,${edges.get(id)},${a < b ? '.T.' : '.F.'})`);
    };
    const faces = FACES.map((f, i) => {
      const loop = e(`EDGE_LOOP('',(${f.map((v, k) => edge(v, f[(k + 1) % 4]!)).join(',')}))`);
      const bound = e(`FACE_OUTER_BOUND('',${loop},.T.)`);
      const normal = NORMALS[i]!;
      const ref: Vec3 = normal[0] !== 0 ? [0, 0, 1] : [1, 0, 0];
      const plane = e(`PLANE('',${e(`AXIS2_PLACEMENT_3D('',${point(corners[f[0]!]!)},${direction(normal)},${direction(ref)})`)})`);
      return e(`ADVANCED_FACE('',(${bound}),${plane},.T.)`);
    });
    const solid = e(`MANIFOLD_SOLID_BREP('${part.name}',${e(`CLOSED_SHELL('',(${faces.join(',')}))`)})`);
    const rep = e(`ADVANCED_BREP_SHAPE_REPRESENTATION('${part.name}',(${origin},${solid}),${context})`);
    e(`SHAPE_DEFINITION_REPRESENTATION(${shape},${rep})`);
    return { definition, rep, origin };
  };
  const bracket = partRep(BRACKET);
  const bolt = partRep(BOLT);
  const top = product('bracket_assembly');
  const occurrences: { part: typeof bracket; place: Placement; name: string }[] = [
    { part: bracket, place: BRACKET_PLACE, name: 'bracket' },
    ...BOLT_PLACES.map((place, i) => ({ part: bolt, place, name: `bolt:${i + 1}` })),
  ];
  const axes = occurrences.map((o) => axis(o.place));
  const topRep = e(`SHAPE_REPRESENTATION('bracket_assembly',(${axis({ at: [0, 0, 0], turnDeg: 0 })},${axes.join(',')}),${context})`);
  e(`SHAPE_DEFINITION_REPRESENTATION(${top.shape},${topRep})`);
  occurrences.forEach((o, i) => {
    const nauo = e(`NEXT_ASSEMBLY_USAGE_OCCURRENCE('${i + 1}','${o.name}','',${top.definition},${o.part.definition},$)`);
    const occShape = e(`PRODUCT_DEFINITION_SHAPE('','',${nauo})`);
    const transform = e(`ITEM_DEFINED_TRANSFORMATION('','',${o.part.origin},${axes[i]})`);
    const rel = e(`( REPRESENTATION_RELATIONSHIP('','',${o.part.rep},${topRep}) REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION(${transform}) SHAPE_REPRESENTATION_RELATIONSHIP() )`);
    e(`CONTEXT_DEPENDENT_SHAPE_REPRESENTATION(${rel},${occShape})`);
  });
  return Buffer.from([
    'ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('An oracle fixture of issue 470: a bracket and four bolts'),'2;1');",
    "FILE_NAME('bracket-bolts.stp','2027-01-01T00:00:00',(''),(''),'','','');", "FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));", 'ENDSEC;',
    'DATA;', ...lines, 'ENDSEC;', 'END-ISO-10303-21;', '',
  ].join('\n'));
}

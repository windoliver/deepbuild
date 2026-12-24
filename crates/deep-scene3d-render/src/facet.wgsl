override ONE_SAMPLE: bool = false;

const FACET_GRAZES: f32 = 0.2;
const NEIGHBOUR_TURNS: f32 = 2.0;
const OFF_UNITS_PER_M: f32 = 512.0;
const OTHER_HALF_COUNTS: f32 = 4.0;
const SHARE_OF_A_PIXEL: f32 = 0.5;
const SAMPLES_ACROSS: vec4<f32> = vec4<f32>(-0.125, 0.375, -0.375, 0.125);
const SAMPLES_DOWN: vec4<f32> = vec4<f32>(-0.375, -0.125, 0.125, 0.375);

var<private> covered_samples: u32;
var<private> facet_place: vec3<f32>;
var<private> facet_start: vec3<f32>;
var<private> facet_plane: vec3<f32>;
var<private> facet_gap: f32;
var<private> facet_off_the_finest: f32;
var<private> facet_crease: f32;
var<private> facet_under_its_other_half: f32;
var<private> cast_slope: vec2<f32>;

fn from_eye_along(n: vec3<f32>, world: vec3<f32>) -> f32 {
    return dot(world - frame.eye.xyz, n);
}

fn inside_itself(p: vec3<f32>, n: vec3<f32>, e: Element) -> vec3<f32> {
    if (e.flags & INSET) == 0u || dot(n, n) == 0.0 {
        return p;
    }
    return p - normalize(n) * e.surface.w;
}

fn middle_of_the_covered_samples() -> vec2<f32> {
    let covered = vec4<f32>((vec4<u32>(covered_samples) >> vec4<u32>(0u, 1u, 2u, 3u)) & vec4<u32>(1u));
    let middle = vec2<f32>(dot(covered, SAMPLES_ACROSS), dot(covered, SAMPLES_DOWN)) / max(dot(covered, vec4<f32>(1.0)), 1.0);
    return select(middle, vec2<f32>(0.0), ONE_SAMPLE);
}

fn corners_lean(in: MeshOut, normal: vec3<f32>, sag: f32) -> f32 {
    let across = dpdx(in.world);
    let down = dpdy(in.world);
    let turned_across = dpdx(in.normal);
    let turned_down = dpdy(in.normal);
    let skew = dot(across, down);
    let area = dot(across, across) * dot(down, down) - skew * skew;
    let bent = dot(turned_across, turned_across) * dot(down, down)
        + dot(turned_down, turned_down) * dot(across, across)
        - 2.0 * dot(turned_across, turned_down) * skew;
    let opened = dot(turned_across, across) * dot(down, down)
        + dot(turned_down, down) * dot(across, across)
        - (dot(turned_across, down) + dot(turned_down, across)) * skew;
    let bend = min(bent / max(abs(opened), 1e-30), sqrt(max(bent, 0.0) / max(area, 1e-30)));
    let leans = cross(facet_plane, normal);
    return dot(leans, leans) + abs(sag) * bend;
}

fn read_facet(in: MeshOut, n: vec3<f32>) {
    let off = middle_of_the_covered_samples();
    let nearness = in.pos.w;
    let place = vec4<f32>(in.world, in.object_n.w) * nearness;
    let turned = in.normal * nearness;
    let there = nearness + dpdx(nearness) * off.x + dpdy(nearness) * off.y;
    let start = (place + dpdx(place) * off.x + dpdy(place) * off.y) / there;
    let normal = (turned + dpdx(turned) * off.x + dpdy(turned) * off.y) / there;
    let plane = cross(dpdx(in.world), dpdy(in.world));
    let area = length(plane);
    let sag = start.w - from_eye_along(normal, start.xyz);
    let terrain = (maps.has.w & 1u) != 0u;
    facet_place = in.world;
    facet_start = start.xyz;
    facet_plane = select(n, plane / area * select(-1.0, 1.0, dot(plane, n) >= 0.0), area > 0.0);
    let above = select(-sag, sag, dot(in.normal, n) >= 0.0) / (1.0 + length(normal));
    let roundness = as_round_as_its_normals_say(corners_lean(in, normal, sag));
    facet_gap = select(max(above, 0.0) * roundness, 0.0, terrain);
    facet_crease = roundness * length(cross(facet_plane, normalize(normal)));
    facet_off_the_finest = unpack2x16float((in.op.w >> 17u) & 0x7ff0u).x / OFF_UNITS_PER_M;
    let less_detailed = f32((in.mask.x >> 23u) & 127u) / 64.0;
    let other_half = select(less_detailed, 1.0 - less_detailed, (in.mask.x & LESS_DETAILED) != 0u);
    let pixel = frame.px.x / px_per_m(frame.clip * vec4<f32>(in.world, 1.0));
    facet_under_its_other_half = saturate(OTHER_HALF_COUNTS * other_half) * min(facet_off_the_finest, SHARE_OF_A_PIXEL * pixel);
}

fn off_facet(place: vec3<f32>, toward: vec3<f32>, curved: bool, texel: f32) -> vec3<f32> {
    if !curved || any(place != facet_place) {
        return place;
    }
    let turned_away = saturate(1.0 - dot(facet_plane, toward) / FACET_GRAZES);
    let farthest = max(facet_off_the_finest, texel);
    let gap = select(facet_gap, min(facet_gap, farthest), facet_off_the_finest > 0.0);
    let lift = max(gap * turned_away, min(gap, texel));
    return facet_start + facet_plane * (lift + NEIGHBOUR_TURNS * facet_crease * texel)
        + toward * facet_under_its_other_half;
}

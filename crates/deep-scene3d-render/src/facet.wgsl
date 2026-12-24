const FACET_GRAZES: f32 = 0.1;
const NEIGHBOUR_TURNS: f32 = 2.0;

var<private> facet_place: vec3<f32>;
var<private> facet_covered: vec3<f32>;
var<private> facet_plane: vec3<f32>;
var<private> facet_gap: f32;
var<private> facet_crease: f32;
var<private> cast_slope: vec2<f32>;

fn from_eye_along(n: vec3<f32>, world: vec3<f32>) -> f32 {
    return dot(world - frame.eye.xyz, n);
}

fn away_from_the_light(at: vec4<f32>) -> vec3<f32> {
    let clip = transpose(frame.clip);
    let ray = cross(clip[0].xyz * at.w - clip[3].xyz * at.x, clip[1].xyz * at.w - clip[3].xyz * at.y);
    return ray * sign(dot(ray, clip[2].xyz)) / max(length(ray), 1e-20);
}

fn read_facet(in: MeshOut, n: vec3<f32>) {
    let across = dpdx(in.world);
    let down = dpdy(in.world);
    let plane = cross(across, down);
    let area = length(plane);
    let off = in.covered - in.world;
    let step = vec2<f32>(dot(cross(off, down), plane), dot(cross(across, off), plane)) / max(area * area, 1e-36);
    let normal = in.normal + dpdx(in.normal) * step.x + dpdy(in.normal) * step.y;
    let height = in.object_n.w + dpdx(in.object_n.w) * step.x + dpdy(in.object_n.w) * step.y;
    let sag = select(-1.0, 1.0, dot(in.normal, n) >= 0.0) * (height - from_eye_along(normal, in.covered));
    let terrain = (maps.has.w & 1u) != 0u;
    facet_place = in.world;
    facet_covered = in.covered;
    facet_plane = select(n, plane / area * select(-1.0, 1.0, dot(plane, n) >= 0.0), area > 0.0);
    facet_gap = select(max(sag / (1.0 + length(normal)), 0.0), 0.0, terrain);
    facet_crease = length(cross(facet_plane, normalize(normal)));
}

fn off_facet(place: vec3<f32>, toward: vec3<f32>, curved: bool, texel: f32) -> vec3<f32> {
    if !curved || any(place != facet_place) {
        return place;
    }
    let turned_away = saturate(1.0 - dot(facet_plane, toward) / FACET_GRAZES);
    let lift = max(facet_gap * turned_away, min(facet_gap, texel));
    return facet_covered + facet_plane * (lift + NEIGHBOUR_TURNS * facet_crease * texel);
}

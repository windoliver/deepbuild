struct Node {
    lo: vec4<f32>,
    hi: vec4<f32>,
    kids: vec4<u32>,
};

const LEAF: u32 = 0xffffffffu;
const LEAST_FACING: f32 = 0.1;
const LARGEST_BELOW_ONE: f32 = 0.99999994;

fn reaches(nd: Node, p: vec3<f32>) -> bool {
    let out = p - clamp(p, nd.lo.xyz, nd.hi.xyz);
    return dot(out, out) < nd.lo.w * nd.lo.w;
}

fn lamp_facing(n: vec3<f32>, d: vec3<f32>, d2: f32) -> f32 {
    return max(dot(n, d) * inverseSqrt(max(d2, 1e-12)), LEAST_FACING);
}

fn cluster_weight(nd: Node, p: vec3<f32>, n: vec3<f32>) -> f32 {
    if !reaches(nd, p) {
        return 0.0;
    }
    let mid = 0.5 * (nd.lo.xyz + nd.hi.xyz) - p;
    let half = 0.5 * (nd.hi.xyz - nd.lo.xyz);
    let d2 = dot(mid, mid);
    return nd.hi.w * lamp_facing(n, mid, d2) / max(d2, max(dot(half, half), 1e-4));
}

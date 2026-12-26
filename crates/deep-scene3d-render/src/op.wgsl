// Issue #429: a solid whose material names a material operator draws through this entry, which
// runs the operator's steps over the fragment (the core's WGSL, its globals prefixed `op_`) and
// lays each output it sets over the material's own value before the lights shade it; its
// emission adds after, as a material's does.

const ALPHA_CUTS_NOTHING: u32 = 512u;

var<private> op_frame: OpFrame;
var<private> op_lift: f32;

// What the operator reads at a fragment or a vertex: this target's camera and size, and the solid's own time
// and seed, over its normal in its mesh's space, the world's, and the view's (x right, y up, z to
// the eye), and its tangent frame `tangent`.
fn op_geom(in: MeshOut, tangent: vec4<f32>) -> MatGeom {
    let size = frame.viewport.xy;
    op_frame = OpFrame(
        frame.clip,
        frame.inverse_clip,
        frame.eye,
        vec4<f32>(size, 1.0 / size),
        vec4<f32>(bitcast<f32>(in.op.x), 0.0, 0.0, 0.0),
        vec4<u32>(in.op.y, 0u, 0u, 0u),
    );
    let world = normalize(in.normal);
    let toward = cross(frame.right.xyz, frame.up.xyz);
    let view = vec3<f32>(dot(world, frame.right.xyz), dot(world, frame.up.xyz), dot(world, toward));
    return MatGeom(in.pos, normalize(in.object_n.xyz), world, view, in.uv.xy, in.world, tangent, 0.0, 0.5, in.local.xyz, normalize(in.object_n.xyz));
}

fn run_op_with(in: MeshOut, tangent: vec4<f32>) -> MatOut {
    return op_material(op_geom(in, tangent));
}

// The operator's outputs over the mesh's tangent, or under the planted bump_ignores_handedness
// (#486) every tangent's frame read as right-handed. The planted bits live in the light group,
// which a shadow pass doesn't bind, so op_shadow_fs calls run_op_with instead (#3025).
fn run_op(in: MeshOut) -> MatOut {
    let tangent = select(in.tangent, vec4<f32>(in.tangent.xyz, 1.0), planted(P_BUMP_HAND));
    let o = run_op_with(in, tangent);
    op_lift = clamp(o.aniso.w, -OP_DEPTH_MAX, OP_DEPTH_MAX);
    return o;
}

// A shadow pass's fragment under a material operator (#446): the operator's alpha below the mask's
// cutoff lets the light through, as shadow_fs lets a cut or a band's mask.
fn op_lets_light_through(in: MeshOut, o: MatOut) -> bool {
    if (in.op.w & ALPHA_CUTS_NOTHING) != 0u {
        return false;
    }
    let wrote = (o.wrote.x & 2u) != 0u;
    let faded = clamp(o.base.w, 0.0, 1.0) * bitcast<f32>(in.op.z);
    let masked = ((in.flags >> 7u) & 3u) == MASK;
    return cut_out(in, select(in.emission.w, faded, wrote)) || (!masked && wrote && o.base.w < ALPHA_CUTOFF);
}

@fragment
fn op_shadow_fs(in: MeshOut) {
    if ((in.flags & CUT) != 0u && cut_hides(in.world))
        || !band_keeps(vec2<u32>(in.pos.xy), in.mask.x) {
        discard;
    }
    if op_lets_light_through(in, run_op_with(in, in.tangent)) {
        discard;
    }
}

@fragment
fn op_colored_fs(in: MeshOut, @builtin(front_facing) front: bool) -> @location(0) vec4<f32> {
    let o = run_op_with(in, in.tangent);
    if op_lets_light_through(in, o) {
        discard;
    }
    return colored_out(in, front, select(vec3<f32>(1.0), o.light_filter.rgb, (o.wrote.x & 2097152u) != 0u));
}

@fragment
fn op_local_shadow_fs(in: MeshOut) -> @builtin(frag_depth) f32 {
    if ((in.flags & CUT) != 0u && cut_hides(in.world))
        || !band_keeps(vec2<u32>(in.pos.xy), in.mask.x) {
        discard;
    }
    if op_lets_light_through(in, run_op_with(in, in.tangent)) {
        discard;
    }
    return local_depth(in);
}

fn op_mesh(in: MeshOut, front: bool) -> Targets {
    // The texture coordinates' derivatives, while every pixel of the quad still runs (#423).
    let g = array<vec4<f32>, 2>(dpdx(in.uv), dpdy(in.uv));
    let local_n = normalize(cross(dpdx(in.local.xyz), dpdy(in.local.xyz)) + vec3<f32>(0.0, 1e-9, 0.0));
    let o = run_op(in);
    var m = op_overlay(in, o);
    if colored_planted(FILTER_IN_COLOR_PASS) && (o.wrote.x & 2097152u) != 0u {
        m.base = vec4<f32>(m.base.rgb * o.light_filter.rgb, m.base.w);
    }
    op_note_clamped(in);
    // With no light, no sky and no environment it takes the view's key light.
    return shade(m, front, local_n, g, true);
}

@fragment
fn op_aov_fs(in: MeshOut, @builtin(front_facing) front: bool) -> Aov {
    op_mesh(in, front);
    return aov;
}

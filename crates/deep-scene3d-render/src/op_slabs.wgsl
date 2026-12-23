const SLAB_PART: u32 = 8191u;
const WROTE_SLAB_MASK: u32 = 33554432u;

fn slab_part(x: f32) -> u32 {
    return u32(round(clamp(x, 0.0, 1.0) * f32(SLAB_PART)));
}

fn slabs_over(held: array<vec4<f32>, 8>, o: MatOut, rough: f32) -> array<vec4<f32>, 8> {
    var rows = held;
    if (o.wrote.x & 1u) != 0u {
        rows[0] = vec4<f32>(max(o.base.rgb, vec3<f32>(0.0)), rows[0].w);
    }
    if (o.wrote.x & 16u) != 0u {
        let kept = bitcast<u32>(rows[1].w) & ~SLAB_PART;
        rows[1].w = bitcast<f32>(kept | slab_part(rough));
    }
    if (o.wrote.x & WROTE_SLAB_MASK) != 0u {
        for (var i = 0u; i < 4u; i++) {
            let kept = bitcast<u32>(rows[2u * i + 1u].w) & ~(SLAB_PART << 13u);
            rows[2u * i + 1u].w = bitcast<f32>(kept | (slab_part(o.slab_mask[i]) << 13u));
        }
    }
    return rows;
}


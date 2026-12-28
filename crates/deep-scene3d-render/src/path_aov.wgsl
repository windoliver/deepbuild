@compute @workgroup_size(8, 8)
fn aov_cs(@builtin(global_invocation_id) id: vec3<u32>) {
    if !in_tile(id.xy) {
        return;
    }
    let px = batch.zw + id.xy;
    let slot = tile_index(id.xy) * 3u;
    path_slot = params.size.w + 1u;
    hit_starts(vec2<f32>(px) + 0.5);
    let ray = camera_ray(px, vec2<f32>(0.5), vec2<f32>(0.5));
    let seen = id_hit(ray.o, ray.d, I_CLEAR | I_LEFT_OUT);
    if !seen.hit.found {
        for (var k = 0u; k < 3u; k++) {
            aux[slot + k] = vec4<f32>(0.0);
        }
        return;
    }
    let row = insts[seen.hit.inst];
    let toward = -ray.d;
    var g = geometry(seen.hit, ray);
    var m = mats[row.mat];
    hit_surface(row, seen.hit, first_arrival(ray), toward, &m, &g);
    var base = vec4<f32>(select(m.base.rgb, g.tint.rgb, g.tint.w > 0.5), m.surf.y);
    var mask = vec4<f32>(0.0);
    if USES_STACKS && m.info.y > 0u {
        base = vec4<f32>(m.slabs[0].rgb, m.hair.y);
        for (var i = 0u; i < m.info.y; i++) {
            mask[i] = slab_from(m.slabs[2u * i], m.slabs[2u * i + 1u]).coverage;
        }
    }
    aux[slot] = base;
    aux[slot + 1u] = vec4<f32>(select(-g.ns, g.ns, dot(g.ng, toward) >= 0.0), 1.0);
    aux[slot + 2u] = mask;
}

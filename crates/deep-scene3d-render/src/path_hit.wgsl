fn hit_camera() -> HitCamera {
    return HitCamera(params.view, params.inv, vec2<f32>(params.size.xy), params.eye.w, first_viewer());
}

fn hit_corners(row: Inst, prim: u32) -> vec3<u32> {
    return vec3<u32>(vertex_at(row, prim, 0u), vertex_at(row, prim, 1u), vertex_at(row, prim, 2u));
}

fn hit_kept(beside: u32) -> u32 {
    let pixels = params.tile.x * params.tile.y;
    let pixel = min(tile_index(vec2<u32>(hit_pixel) - batch.zw), pixels - 1u);
    return split_base() + slots() * 2u + min(pixel ^ beside, pixels - 1u);
}

fn hit_batch() -> u32 {
    return (batch.x / max(batch.y, 1u)) & 1u;
}

fn hit_starts(pixel: vec2<f32>) {
    hit_pixel = pixel;
}

fn hit_mapped(row: Inst) -> bool {
    return (hit_rows[row.mat].op.w & 31u) != 0u;
}

fn hit_foot(arrived: Arrived, t: f32) -> f32 {
    let own = footprint(arrived, t);
    if !hit_planted(PLANT_NEIGHBOR_FOOT) {
        return own;
    }
    aux[hit_kept(0u)][hit_batch()] = own;
    return aux[hit_kept(1u)][1u - hit_batch()];
}

fn hit_candidate(row: Inst, c: RayIntersection, arrived: Arrived) -> HitPoint {
    return hit_point(row.mat, hit_corners(row, c.primitive_index), c.barycentrics, c.object_to_world, footprint(arrived, c.t));
}

fn hit_alpha(row: Inst, c: RayIntersection, arrived: Arrived, alpha: f32) -> f32 {
    if !HIT_THROUGH {
        return alpha;
    }
    return hit_coverage(hit_candidate(row, c, arrived), arrived, alpha);
}

fn hit_through(row: Inst, c: RayIntersection, arrived: Arrived, base: vec4<f32>, through: f32, blends: bool) -> vec3<f32> {
    if !HIT_THROUGH {
        return transmits(base, through, blends);
    }
    let at = hit_candidate(row, c, arrived);
    let filtered = hit_light_filter(at, arrived);
    if filtered.w == 0.0 {
        return vec3<f32>(1.0);
    }
    return transmits(hit_painted(at, base), through, blends) * filtered.rgb;
}

fn hit_overlay(m: ptr<function, Mat>, o: MatOut, sheen: vec4<f32>) {
    let wrote = o.wrote.x;
    if USES_STACKS && (*m).info.y > 0u {
        var rough = clamp(o.mr.y, 0.0, 1.0);
        (*m).hair.y = select((*m).hair.y, rough, (wrote & 16u) != 0u);
        if (*m).hair.x > 0.0 {
            rough = sqrt(sqrt(min(rough * rough * rough * rough + (*m).hair.x, 1.0)));
        }
        (*m).slabs = slabs_over((*m).slabs, o, rough);
        return;
    }
    if (wrote & 1u) != 0u {
        (*m).base = vec4<f32>(max(o.base.rgb, vec3<f32>(0.0)), (*m).base.a);
    }
    if (wrote & 4u) != 0u {
        (*m).emit = vec4<f32>(o.emission.rgb, (*m).emit.w);
    }
    if (wrote & 8u) != 0u {
        (*m).surf.x = clamp(o.mr.x, 0.0, 1.0);
    }
    if (wrote & 16u) != 0u {
        (*m).surf.y = clamp(o.mr.y, 0.0, 1.0);
    }
    if (wrote & 32u) != 0u {
        (*m).surf.z = max(o.mr.z, 0.0);
    }
    if (wrote & 512u) != 0u {
        (*m).spec.w = clamp(o.coat.x, 0.0, 1.0);
    }
    if (wrote & 1024u) != 0u {
        (*m).coat.x = clamp(o.coat.y, 0.0, 1.0);
    }
    if (wrote & 8192u) != 0u {
        (*m).spec = vec4<f32>(max(o.specular.rgb, vec3<f32>(0.0)), (*m).spec.w);
    }
    if (wrote & 16384u) != 0u {
        (*m).surf.w = clamp(o.specular.w, 0.0, 1.0);
    }
    if (wrote & (2048u | 32768u)) != 0u {
        let color = select(sheen.rgb, max(o.sheen.rgb, vec3<f32>(0.0)), (wrote & 32768u) != 0u);
        let weight = select(sheen.w, clamp(o.coat.z, 0.0, 1.0), (wrote & 2048u) != 0u);
        (*m).sheen = vec4<f32>(color * weight, (*m).sheen.w);
    }
    if (wrote & 4096u) != 0u {
        (*m).coat.y = clamp(o.coat.w, 0.0, 1.0);
    }
    if (wrote & 65536u) != 0u {
        (*m).film.y = max(o.sheen.w, 0.0);
    }
    if (wrote & 262144u) != 0u {
        (*m).coat.z = clamp(o.lobes.y, 0.0, 1.0);
    }
    if (wrote & 524288u) != 0u && (*m).film.z > 0.0 {
        (*m).film.z = clamp(o.lobes.z, 0.0, 1.0);
    }
    if (wrote & 8388608u) != 0u {
        (*m).atten.w = clamp(o.aniso.z, 0.0, 1.0);
    }
    if (wrote & 1048576u) != 0u {
        (*m).film.w = clamp(o.aniso.x, -1.0, 1.0);
        (*m).sss.w = radians(o.aniso.y);
    }
}

fn hit_faced(m: Mat, g: Geo, wo: vec3<f32>) -> vec3<f32> {
    let n = select(g.ns, g.ng, m.coat.z > 0.0 && g.creased);
    return select(-n, n, dot(g.ng, wo) >= 0.0);
}

fn hit_surface(row: Inst, hit: Hit, arrived: Arrived, wo: vec3<f32>, m: ptr<function, Mat>, g: ptr<function, Geo>) {
    let at = hit_point(row.mat, hit_corners(row, hit.prim), hit.bary, hit.o2w, hit_foot(arrived, hit.t));
    var bend = vec4<f32>(0.0);
    if HIT_OPERATORS && hit_rows[at.row].op.x != 0u {
        let o = hit_outputs(at, arrived, false);
        hit_overlay(m, o, hit_rows[at.row].sheen);
        if (o.wrote.x & 128u) != 0u {
            bend = vec4<f32>(o.normal.xyz, 1.0);
        }
        if USES_COAT_NORMAL && (o.wrote.x & 256u) != 0u {
            (*g).coat_n = hit_bent(at, hit_faced(*m, *g, wo), o.coat_normal.xyz);
        }
    }
    if (*g).tint.w > 0.5 {
        (*m).base = vec4<f32>((*g).tint.rgb, (*m).base.a);
        (*g).tint.w = 0.0;
    }
    if USES_PATTERN {
        draw_pattern(hit, footprint(arrived, hit.t), m, g);
    }
    (*m).base = hit_painted(at, (*m).base);
    if (HIT_MAPS & 30u) != 0u {
        let t = hit_texels(at);
        (*m).surf.x = (*m).surf.x * t.metallic;
        (*m).surf.y = (*m).surf.y * t.rough;
        (*m).emit = vec4<f32>((*m).emit.rgb * t.emission, (*m).emit.w);
        if t.spread < 0.9999 {
            let l = t.spread;
            let a = (*m).surf.y * (*m).surf.y;
            let wider = min(2.0 * (1.0 - l * l) / max(3.0 * l - l * l * l, 1e-4), 1.0);
            (*m).surf.y = sqrt(sqrt(min(a * a + wider, 1.0)));
        }
        if bend.w == 0.0 && t.bent {
            bend = vec4<f32>(t.normal, 1.0);
        }
    }
    if bend.w > 0.0 {
        let b = hit_bent(at, hit_faced(*m, *g, wo), bend.xyz);
        (*g).ns = select(-b, b, dot((*g).ng, wo) >= 0.0);
        (*g).creased = false;
    }
}

fn hit_starts(pixel: vec2<f32>) {}

fn hit_hidden(row: Hit, c: RayIntersection, at: vec3<f32>, dir: vec3<f32>, arrived: Arrived) -> bool {
    return (row.flags & DISCARDS) != 0u
        && discarded(row, surface_at(row, c.primitive_index, c.barycentrics), at, -dir);
}

fn hit_drawn(in: ptr<function, MeshOut>, n: vec3<f32>, c: Closest, arrived: Arrived) -> Mapped {
    return Mapped(surface_of(*in, normalize((*in).object_n.xyz)), (*in).emission.w, n, 1.0, (*in).emission.rgb, 1.0);
}

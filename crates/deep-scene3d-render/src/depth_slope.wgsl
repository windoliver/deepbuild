fn depth_slope(normal: vec3<f32>, perspective: bool) -> f32 {
    let cos_t = max(abs(dot(normal, normalize(cross(frame.up.xyz, frame.right.xyz)))), 1.0 / 64.0);
    let depth_a_meter = length(vec3<f32>(frame.clip[0].z, frame.clip[1].z, frame.clip[2].z));
    let pixels = select(frame.viewport.z / depth_a_meter, max(frame.viewport.z, 1.0), perspective);
    return sqrt(1.0 - cos_t * cos_t) / cos_t / pixels;
}

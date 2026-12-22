alias Kept = u32;

fn viewer_kept(v: Viewer) -> Kept {
    return 0u;
}

fn viewer_of(k: Kept, first: Viewer) -> Viewer {
    return first;
}

fn viewer_moved(k: Kept, by: vec3<f32>) -> Kept {
    return k;
}

fn viewer_turned(k: Kept, p: vec3<f32>, from_d: vec3<f32>, to_d: vec3<f32>, through: bool) -> Kept {
    return k;
}

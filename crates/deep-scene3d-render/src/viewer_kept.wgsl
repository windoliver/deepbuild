alias Kept = Viewer;

fn viewer_kept(v: Viewer) -> Kept {
    return v;
}

fn viewer_of(k: Kept, first: Viewer) -> Viewer {
    return k;
}

fn viewer_moved(k: Kept, by: vec3<f32>) -> Kept {
    return Viewer(k.eye + by, k.right, k.up, k.forward);
}

fn turned(v: vec3<f32>, from_d: vec3<f32>, to_d: vec3<f32>, through: bool) -> vec3<f32> {
    if through {
        let s = from_d + to_d;
        return v - s * (dot(s, v) / max(dot(s, s) * 0.5, 1e-6)) + to_d * (2.0 * dot(from_d, v));
    }
    let h = to_d - from_d;
    return v - h * (2.0 * dot(h, v) / max(dot(h, h), 1e-12));
}

fn viewer_turned(k: Kept, p: vec3<f32>, from_d: vec3<f32>, to_d: vec3<f32>, through: bool) -> Kept {
    return Viewer(
        p + turned(k.eye - p, from_d, to_d, through),
        turned(k.right, from_d, to_d, through),
        turned(k.up, from_d, to_d, through),
        turned(k.forward, from_d, to_d, through),
    );
}

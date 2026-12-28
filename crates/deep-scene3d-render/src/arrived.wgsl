struct Viewer {
    eye: vec3<f32>,
    right: vec3<f32>,
    up: vec3<f32>,
    forward: vec3<f32>,
};

struct Arrived {
    width: f32,
    spread: f32,
    viewer: Kept,
};

const PLANT_RESTART: u32 = 0x40000u;

fn footprint(a: Arrived, t: f32) -> f32 {
    return a.width + t * a.spread;
}

fn bounced(a: Arrived, p: vec3<f32>, from_d: vec3<f32>, to_d: vec3<f32>, through: bool, foot: f32, roughness: f32) -> Arrived {
    let width = select(foot, 0.0, planted_on(PLANT_RESTART));
    return Arrived(width, a.spread + roughness, viewer_turned(a.viewer, p, from_d, to_d, through));
}

fn catch_shadow(px: vec2<u32>, pseed: u32, sample: u32, global_sample: u32, pixel: u32, seen: PathOut) {}

fn over_white(slot: u32, light: f32, samples: f32) -> f32 {
    return light;
}

fn catcher_item(ray: Ray, nearest: Hit, item: u32) -> u32 {
    return item;
}

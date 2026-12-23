const EVEN_POWER: f32 = 1.7;

fn even_width(along: f32, across: f32) -> f32 {
    return pow(0.5 * (pow(along, EVEN_POWER) + pow(across, EVEN_POWER)), 1.0 / EVEN_POWER);
}

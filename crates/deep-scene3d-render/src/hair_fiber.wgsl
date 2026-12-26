fn hair_fresnel(cos_in: f32, eta0: f32) -> f32 {
    var c = clamp(cos_in, -1.0, 1.0);
    var eta = eta0;
    if c < 0.0 {
        eta = 1.0 / eta;
        c = -c;
    }
    let sin2_t = (1.0 - c * c) / (eta * eta);
    if sin2_t >= 1.0 {
        return 1.0;
    }
    let cos_t = sqrt(1.0 - sin2_t);
    let par = (eta * c - cos_t) / (eta * c + cos_t);
    let perp = (c - eta * cos_t) / (c + eta * cos_t);
    return (par * par + perp * perp) / 2.0;
}

struct HairPaths {
    gamma_t: f32,
    reflected: f32,
    through: vec3<f32>,
    inside: vec3<f32>,
};

fn hair_paths(sigma: vec3<f32>, eta: f32, sin_o: f32, gamma_o: f32) -> HairPaths {
    let cos_o = sqrt(max(0.0, 1.0 - sin_o * sin_o));
    let cos_t = sqrt(max(1e-12, 1.0 - sin_o * sin_o / (eta * eta)));
    let bent = sqrt(max(0.0, eta * eta - sin_o * sin_o)) / max(cos_o, 1e-6);
    let sin_t = clamp(sin(gamma_o) / bent, -1.0, 1.0);
    let f = hair_fresnel(cos_o * cos(gamma_o), eta);
    let kept = exp(-sigma * (2.0 * sqrt(1.0 - sin_t * sin_t) / cos_t));
    let through = (1.0 - f) * (1.0 - f) * kept;
    return HairPaths(asin(sin_t), f, through, through * kept * f);
}

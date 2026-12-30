use deep_scene3d_render::path::manifold::{path_hash, Body, Caustics, Event, Light, Walk};

type V3 = [f64; 3];

const IOR: f64 = 1.5;
const THICKNESS: f64 = 0.05;
const DOWN: Light = Light {
    at: [0.3, 0.1, 0.4],
    normal: [0.0, 0.0, -1.0],
};

fn slab() -> Body {
    let square = |z: f64| {
        [
            [-1.0, -1.0, z],
            [1.0, -1.0, z],
            [1.0, 1.0, z],
            [-1.0, 1.0, z],
        ]
    };
    let (low, high) = (square(-THICKNESS), square(0.0));
    let corners = vec![
        [low[0], low[2], low[1]],
        [low[0], low[3], low[2]],
        [high[0], high[1], high[2]],
        [high[0], high[2], high[3]],
    ];
    let normals = [-1.0, -1.0, 1.0, 1.0].map(|z| [[0.0, 0.0, z]; 3]).to_vec();
    Body::new(corners, normals, IOR)
}

fn converged(receiver: V3, light: Light, chain: &[Event]) -> Vec<Walk> {
    let caustics = Caustics {
        max_iterations: 8,
        max_chain: 4,
    };
    let body = slab();
    let walks: Vec<Walk> = (0..64)
        .map(|i| {
            body.walk(
                receiver,
                light,
                chain,
                caustics,
                path_hash(4004, 0, [i, 0], 0),
            )
        })
        .filter(|w| w.converged)
        .collect();
    assert!(walks.len() >= 16, "{} of 64 walks converged", walks.len());
    walks
}

fn near(found: V3, exact: V3) {
    let off = (0..3)
        .map(|k| (found[k] - exact[k]).powi(2))
        .sum::<f64>()
        .sqrt();
    assert!(off <= 1e-4, "{found:?} is {off:e} m off {exact:?}");
}

#[test]
fn a_mirrored_light_is_met_where_its_image_is_seen_and_weighs_as_its_image() {
    let receiver = [-0.2, 0.0, 0.6];
    let total = receiver[2] + DOWN.at[2];
    let share = receiver[2] / total;
    let exact = [
        receiver[0] + (DOWN.at[0] - receiver[0]) * share,
        DOWN.at[1] * share,
        0.0,
    ];
    let level_squared = (DOWN.at[0] - receiver[0]).powi(2) + DOWN.at[1].powi(2);
    let distance_squared = level_squared + total * total;
    let weight = total / distance_squared.powf(1.5);
    for walk in converged(receiver, DOWN, &[Event::Reflect]) {
        near(walk.vertices[0], exact);
        assert!((walk.weight / weight - 1.0).abs() < 1e-3, "{}", walk.weight);
    }
}

#[test]
fn light_through_a_slab_s_top_mirrored_in_its_bottom_leaves_as_it_came() {
    let receiver = [-0.3, 0.1, 0.4];
    let chain = [Event::Refract, Event::Reflect, Event::Refract];
    for walk in converged(receiver, DOWN, &chain) {
        let [enters, turns, leaves, _] = walk.vertices;
        near(turns, [0.0, 0.1, -THICKNESS]);
        near(leaves, [-enters[0], 0.1, 0.0]);
        let sine = |a: V3, b: V3| {
            let (level, drop) = ((b[0] - a[0]).hypot(b[1] - a[1]), b[2] - a[2]);
            level / level.hypot(drop)
        };
        let bent = sine(receiver, enters) / sine(enters, turns);
        assert!((bent - IOR).abs() < 1e-3, "bent by {bent}");
    }
}

#[test]
fn a_walk_keeps_to_max_iterations_and_max_chain() {
    let chain = [Event::Refract, Event::Reflect, Event::Refract];
    let solved = |max_chain: u8| {
        let caustics = Caustics {
            max_iterations: 5,
            max_chain,
        };
        (0..64)
            .map(|hash| slab().walk([-0.3, 0.1, 0.4], DOWN, &chain, caustics, hash))
            .inspect(|w| assert!(w.iterations <= 5, "{} iterations", w.iterations))
            .filter(|w| w.converged)
            .count()
    };
    assert!(solved(3) > 0);
    assert_eq!(solved(2), 0);
}

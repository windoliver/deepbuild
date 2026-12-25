use super::super::Given;
use super::*;

const KM: f64 = 0.01;

fn seeded(n: usize) -> Vec<[f64; 2]> {
    let mut s = 0x1192_u64;
    let mut next = || {
        s = s.wrapping_mul(6_364_136_223_846_793_005).wrapping_add(1);
        (s >> 33) as f64 / (1_u64 << 31) as f64
    };
    (0..n).map(|_| [next(), next()]).collect()
}

fn field(ground: Ground, given: &[([f64; 2], f64)]) -> Arc<Field> {
    let given = given.iter().enumerate().map(|(i, (at, weight))| Given {
        row: i as u32,
        key: format!("{i:06}"),
        weight: *weight,
        at: *at,
    });
    Arc::new(Field::new(ground, given.collect(), true))
}

fn map() -> Ground {
    let map = Projection::named("equirectangular", [0.0; 2], [0.0; 2], KM);
    Ground::Map(Box::new(map.expect("an entry").expect("a map")))
}

fn heat(field: Arc<Field>, sigma: f64) -> Heat {
    Heat {
        field,
        sigma,
        cell_px: 2.0,
        scaled: 1.0,
        domain: [0.0, 1.0],
        ramp: vec![[0; 4], [255; 4]],
        by: [0.0; 2],
        key: String::new(),
    }
}

fn gauss(sigma: f64, apart: f64) -> f64 {
    ops::exp(-apart * apart / (2.0 * sigma * sigma)) / (2.0 * ops::PI * sigma * sigma)
}

#[test]
fn a_page_reads_the_sum_of_its_rows_kernels() {
    let given: Vec<([f64; 2], f64)> = (seeded(300).iter())
        .enumerate()
        .map(|(i, p)| ([p[0] * 200.0, p[1] * 120.0], 1.0 + (i % 3) as f64))
        .collect();
    let sigma = 9.0;
    let heat = heat(field(Ground::Page, &given), sigma);
    let cells = Cells::covering([-30.0, -30.0, 260.0, 180.0], 5.0);
    let density = heat.density(&cells);
    let peak = heat.field.most(sigma);
    for (k, read) in density.iter().enumerate() {
        let at = cells.at((k % cells.size[0]) as f64, (k / cells.size[0]) as f64);
        let near = |p: &[f64; 2]| ops::hypot(p[0] - at[0], p[1] - at[1]);
        let want: f64 = given.iter().map(|(p, w)| w * gauss(sigma, near(p))).sum();
        let off = (f64::from(*read) - want).abs();
        assert!(
            off < 0.004 * peak,
            "{at:?} reads {read}, want {want} of {peak}"
        );
        assert!(
            want <= peak * 1.004,
            "{at:?} is {want}, over the most, {peak}"
        );
    }
}

#[test]
fn a_lone_row_peaks_at_one_over_two_pi_sigma_squared_at_any_latitude() {
    for lat in [0.0, 45.0, -72.0] {
        for lon in [0.0, 180.0, -179.99, 0.022] {
            let heat = heat(
                field(map(), &[([lon, lat], 3.0)]),
                ops::deg(10.0 / RADIUS_KM),
            );
            let read = heat.field.most(heat.sigma);
            let want = 3.0 * gauss(10.0, 0.0);
            assert!(
                (read / want - 1.0).abs() < 0.005,
                "{lon} {lat}: {read}, want {want}"
            );
        }
    }
}

#[test]
fn heat_beside_the_antimeridian_shows_on_both_edges_and_keeps_its_mass() {
    let given: Vec<([f64; 2], f64)> = (seeded(400).iter())
        .map(|p| {
            (
                [
                    if p[0] < 0.5 {
                        180.0 - p[0]
                    } else {
                        -181.0 + p[0]
                    },
                    120.0 * p[1] - 60.0,
                ],
                1.0,
            )
        })
        .collect();
    let field = field(map(), &given);
    let sigma = ops::deg(60.0 / RADIUS_KM);
    let mass = field.mass(sigma);
    assert!((mass / 400.0 - 1.0).abs() < 0.01, "{mass}");
    let heat = heat(field, sigma);
    let edge = heat.field.ground.clone();
    let Ground::Map(map) = &edge else {
        panic!("a map")
    };
    let sides = [-179.999_99, 179.999_99].map(|lon| map.plane(lon, 0.0));
    let read = sides.map(|at| {
        let cells = Cells {
            from: at,
            side: [1e-9; 2],
            size: [1, 1],
        };
        f64::from(heat.density(&cells)[0])
    });
    assert!(
        read[0] > 0.0 && (read[0] / read[1] - 1.0).abs() < 1e-3,
        "{read:?}"
    );
}

#[test]
fn a_ramp_fades_out_below_an_eighth_of_its_domain() {
    let ramp = faded(&[[9, 9, 9]; 17]);
    assert_eq!(
        [ramp[0][3], ramp[1][3], ramp[2][3], ramp[16][3]],
        [0, 128, 255, 255]
    );
}

#[test]
fn a_wide_kernel_keeps_its_mass_until_it_reaches_over_a_pole() {
    let kept =
        |lat: f64, km: f64| field(map(), &[([10.0, lat], 1.0)]).mass(ops::deg(km / RADIUS_KM));
    for (lat, km) in [(0.0, 1_000.0), (60.0, 500.0), (80.0, 150.0), (-85.0, 100.0)] {
        assert!(
            (kept(lat, km) - 1.0).abs() < 1e-3,
            "{lat} {km}: {}",
            kept(lat, km)
        );
    }
    assert!(kept(89.0, 500.0) < 0.9);
}

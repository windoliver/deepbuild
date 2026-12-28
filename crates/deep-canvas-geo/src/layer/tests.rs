use super::*;

const SCALE: f64 = 0.1;
const KM: f64 = deep_canvas::sphere::RADIUS_KM;

type Ring<'a> = &'a [i32];

fn padded(out: &mut Vec<u8>, bytes: impl IntoIterator<Item = u8>) {
    out.resize(out.len().next_multiple_of(8), 0);
    out.extend(bytes);
}

fn words(v: &[usize]) -> Vec<u8> {
    v.iter().flat_map(|w| (*w as u32).to_le_bytes()).collect()
}

fn bytes(arcs: &[Vec<[f64; 2]>], regions: &[(&str, &[Ring])]) -> Vec<u8> {
    let starts = |lens: Vec<usize>| {
        let mut at = vec![0];
        at.extend(lens.iter().scan(0, |sum, n| {
            *sum += n;
            Some(*sum)
        }));
        at
    };
    let rings: Vec<Ring> = regions
        .iter()
        .flat_map(|(_, r)| r.iter().copied())
        .collect();
    let points: Vec<[f64; 2]> = arcs.iter().flatten().copied().collect();
    let text: String = regions.iter().map(|(key, _)| *key).collect();
    let each = (0..=regions.len()).collect::<Vec<_>>();
    let refs: Vec<i32> = rings.iter().flat_map(|r| r.iter().copied()).collect();
    let counts = [
        1,
        arcs.len(),
        points.len(),
        regions.len(),
        regions.len(),
        rings.len(),
        refs.len(),
        0,
        0,
        text.len(),
    ];
    let mut out = crate::shapes::MAGIC.to_vec();
    out.extend(words(&counts));
    out.resize(64, 0);
    padded(
        &mut out,
        words(&starts(arcs.iter().map(Vec::len).collect())),
    );
    padded(
        &mut out,
        points.iter().flatten().flat_map(|v| v.to_le_bytes()),
    );
    padded(&mut out, words(&each));
    padded(
        &mut out,
        words(&starts(regions.iter().map(|(_, r)| r.len()).collect())),
    );
    padded(
        &mut out,
        words(&starts(rings.iter().map(|r| r.len()).collect())),
    );
    padded(&mut out, refs.iter().flat_map(|v| v.to_le_bytes()));
    padded(
        &mut out,
        words(&starts(regions.iter().map(|(k, _)| k.len()).collect())),
    );
    padded(&mut out, words(&vec![0; regions.len() + 1]));
    padded(&mut out, text.bytes());
    out
}

fn layer(center: [f64; 2], arcs: &[Vec<[f64; 2]>], regions: &[(&str, &[Ring])]) -> Layer {
    let shapes = Shapes::decode(&bytes(arcs, regions)).unwrap();
    let projection = Projection::named("equirectangular", center, [25.0, 47.0], SCALE);
    let projection = projection.unwrap().unwrap();
    Layer::new(Arc::new(shapes), projection)
}

#[test]
fn a_region_over_the_antimeridian_fills_both_edges_of_the_map_and_nothing_between() {
    let ring = vec![
        [170.0, -10.0],
        [-170.0, -10.0],
        [-170.0, 10.0],
        [170.0, 10.0],
        [170.0, -10.0],
    ];
    let sheet = layer([0.0, 0.0], &[ring], &[("fiji", &[&[1]])]).sheet(0);
    let area = &sheet.regions[0];
    assert_eq!(area.contours.len(), 2);
    let edge = SCALE * KM * ops::PI;
    for contour in &area.contours {
        let [x, _, w, _] = bounds(contour.iter());
        assert!((w - edge / 18.0).abs() < 1e-6, "{x} {w}");
        assert!(
            (x + edge).abs() < 1e-6 || (x + w - edge).abs() < 1e-6,
            "{x} {w}"
        );
    }
    assert!(!inside(&area.contours, [0.0, 0.0]));
}

#[test]
fn a_region_around_the_pole_fills_to_the_top_of_the_map() {
    let ring: Vec<[f64; 2]> = (0..=12)
        .map(|k| [wrapped(30.0 * f64::from(k)), -70.0])
        .collect();
    let sheet = layer([0.0, 0.0], &[ring], &[("ice", &[&[1]])]).sheet(0);
    let at = |lon: f64, lat: f64| [ops::rad(lon), -ops::rad(lat)].map(|v| SCALE * KM * v);
    for lon in [-175.0, -60.0, 45.0, 170.0] {
        assert!(inside(&sheet.regions[0].contours, at(lon, -80.0)), "{lon}");
        assert!(!inside(&sheet.regions[0].contours, at(lon, -60.0)), "{lon}");
    }
}

#[test]
fn a_shared_border_is_simplified_once_within_half_a_pixel_and_keeps_its_ends() {
    let wave = |k: i32| [0.5 * ops::sin(f64::from(k) * 0.7), f64::from(k) * 0.05];
    let shared: Vec<[f64; 2]> = (0..=400).map(wave).collect();
    let (south, north) = (shared[0], shared[400]);
    let west = vec![north, [-20.0, 20.0], [-20.0, 0.0], south];
    let east = vec![north, [20.0, 20.0], [20.0, 0.0], south];
    let made = layer(
        [0.0, 10.0],
        &[shared, west, east],
        &[("w", &[&[1, 2]]), ("e", &[&[1, 3]])],
    );
    for bucket in -3..6 {
        let sheet = made.sheet(bucket);
        let drawn = &sheet.arcs[0][0];
        let full = &made.placed[made.shapes.arcs[0].clone()];
        assert_eq!((drawn[0], drawn[drawn.len() - 1]), (full[0], full[400]));
        for p in full {
            let off = drawn
                .windows(2)
                .map(|w| strays(*p, w[0], w[1]))
                .fold(f64::INFINITY, f64::min);
            assert!(
                off <= SIMPLIFIED_PX * crate::px_in_u(bucket),
                "{bucket} {off}"
            );
        }
        for area in &sheet.regions {
            assert!(
                drawn.iter().all(|p| area.contours[0].contains(p)),
                "{bucket}"
            );
        }
    }
    assert!(made.sheet(-3).arcs[0][0].len() < made.sheet(5).arcs[0][0].len());
}

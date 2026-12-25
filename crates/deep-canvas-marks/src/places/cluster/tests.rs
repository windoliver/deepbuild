use super::super::Given;
use super::*;

fn seeded(n: usize, wide: f64) -> Vec<[f64; 2]> {
    let mut s = 0x1192_u64;
    let mut next = || {
        s = s.wrapping_mul(6_364_136_223_846_793_005).wrapping_add(1);
        (s >> 33) as f64 / (1_u64 << 31) as f64
    };
    (0..n).map(|_| [next() * wide, next() * wide]).collect()
}

fn field(ground: Ground, at: &[[f64; 2]]) -> Field {
    let given = at.iter().enumerate().map(|(i, at)| Given {
        row: i as u32,
        key: format!("{i:06}"),
        weight: 1.0,
        at: *at,
    });
    Field::new(ground, given.collect(), false)
}

fn by_hand(at: &[[f64; 3]], order: &[u32], reach: f64, least: usize) -> Vec<u32> {
    let mut leads = vec![LEFT_OUT; at.len()];
    for &lead in order {
        if leads[lead as usize] != LEFT_OUT {
            continue;
        }
        let near =
            |i: &usize| leads[*i] == LEFT_OUT && apart(at[*i], at[lead as usize]) <= reach * reach;
        let taken: Vec<usize> = (0..at.len()).filter(near).collect();
        for i in &taken {
            leads[*i] = if taken.len() < least { *i as u32 } else { lead };
        }
    }
    leads
}

#[test]
fn each_row_is_claimed_once_by_the_first_row_in_reach() {
    for (reach, least) in [(0.5, 2), (4.0, 2), (30.0, 5), (400.0, 2)] {
        let at: Vec<[f64; 3]> = (seeded(700, 300.0).iter())
            .map(|p| [p[0], p[1], 0.0])
            .collect();
        let order: Vec<u32> = (0..700).rev().collect();
        let sites = Sites {
            at: &at,
            also: &[],
            flat: true,
        };
        let claims = claimed(&sites, &order, reach, least);
        assert_eq!(claims.leads, by_hand(&at, &order, reach, least), "{reach}");
    }
}

#[test]
fn a_cluster_over_the_antimeridian_stands_on_the_side_of_its_mean() {
    let map = Projection::named("equirectangular", [0.0; 2], [0.0; 2], 0.01);
    let map = map.unwrap().unwrap();
    let at = [[179.9, 0.0], [-179.6, 0.0], [-179.7, 0.0], [0.0, 0.0]];
    let field = field(Ground::Map(Box::new(map.clone())), &at);
    let rule = Rule {
        radius: 40.0,
        least: 2,
        max: 12,
    };
    let level = Level::of(&field, &rule, 2);
    assert_eq!(level.clusters.len(), 2);
    let [lon, _] = map
        .inverse([level.clusters[0].at[0], level.clusters[0].at[1]])
        .unwrap();
    assert!((lon + 179.8).abs() < 1e-9, "{lon}");
}

#[test]
fn every_part_glides_between_its_two_clusters_and_every_row_is_in_one_part() {
    let field = field(Ground::Page, &seeded(3000, 900.0));
    let rule = Rule {
        radius: 40.0,
        least: 2,
        max: 9,
    };
    for bucket in -2..=9 {
        let (level, above) = (field.level(&rule, bucket), field.level(&rule, bucket - 1));
        let mut seen = level.members.clone();
        seen.sort_unstable();
        assert_eq!(seen, (0..3000).collect::<Vec<u32>>());
        let edge = View::seen(ops::powi(2.0, bucket));
        for part in &level.parts {
            for i in &level.members[part.members.start as usize..part.members.end as usize] {
                let from = &above.clusters[above.cluster_of(*i).unwrap()];
                assert_eq!(part.from, from.at);
                assert_eq!(level.cluster_of(*i), Some(part.cluster as usize));
            }
            assert_eq!(level.place(&field.ground, part, &edge, 14.0), part.from);
        }
    }
    assert!(field.level(&rule, 9).clusters.len() == 3000);
}

#[test]
fn twelve_rows_at_one_spot_fan_out_apart() {
    let at: Vec<[f64; 2]> = (0..12).map(turned).collect();
    for (i, a) in at.iter().enumerate() {
        for b in &at[..i] {
            assert!(ops::hypot(a[0] - b[0], a[1] - b[1]) > 1.2);
        }
    }
}

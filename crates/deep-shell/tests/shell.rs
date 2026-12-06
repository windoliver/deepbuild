use deep_shell::access::{element_id, node_id, tree};
use deep_shell::{Layer, Rect, Row, Shell, ViewId, ROW_HEIGHT};

fn sessions(n: u64) -> Vec<Row> {
    (0..n)
        .map(|i| Row {
            id: i,
            title: format!("Session {i}"),
            state: "running".into(),
        })
        .collect()
}

fn settled(rows: u64) -> Shell {
    let mut shell = Shell::new(sessions(rows), [1100., 720.]);
    shell.take_frame().expect("the first frame");
    shell
}

#[test]
fn pointer_across_a_thousand_row_list_repaints_only_the_two_changed_rows() {
    let mut shell = settled(1000);
    let list = shell.regions().list;
    let x = list.x + list.w / 2.;
    let mut moves = 0;
    let mut y = list.y + ROW_HEIGHT / 2.;
    let mut before: Option<usize> = None;
    while y < list.bottom() {
        shell.pointer_moved(x, y);
        let frame = shell.take_frame().expect("a hover change draws a frame");
        let now = shell.hovered().expect("a row under the pointer");
        let mut expected = vec![ViewId::Row(now as u64)];
        let mut damage = vec![shell.row_rect(now).clipped(&list).unwrap()];
        if let Some(b) = before {
            expected.insert(0, ViewId::Row(b as u64));
            damage.insert(0, shell.row_rect(b).clipped(&list).unwrap());
        }
        assert_eq!(frame.views(), expected);
        assert_eq!(frame.damage(), damage);
        before = Some(now);
        moves += 1;
        y += ROW_HEIGHT;
    }
    let counters = shell.counters();
    assert!(moves > 20);
    assert_eq!(counters.frames, 1 + moves);
    let first_frame = shell.layers().len() as u64;
    assert_eq!(counters.views_repainted, first_frame + 2 * moves - 1);
    assert_eq!(counters.whole_window_frames, 1);
}

#[test]
fn a_pointer_resting_inside_one_row_draws_no_frame() {
    let mut shell = settled(1000);
    let list = shell.regions().list;
    shell.pointer_moved(list.x + 10., list.y + 3.);
    shell.take_frame().expect("entering a row draws");
    for dx in 0..50 {
        shell.pointer_moved(list.x + 10. + dx as f32, list.y + 3. + (dx % 20) as f32);
        assert!(shell.take_frame().is_none());
    }
}

#[test]
fn a_still_window_draws_no_frames() {
    let mut shell = settled(1000);
    for _ in 0..100 {
        assert!(!shell.needs_frame());
        assert!(shell.take_frame().is_none());
    }
    assert_eq!(shell.counters().frames, 1);
}

#[test]
fn a_panel_or_overlay_over_the_card_neither_paints_above_it_nor_takes_its_input() {
    let shell = settled(10);
    let card = shell.regions().card;
    let mut layers = shell.layers();
    layers.push(Layer::panel(ViewId::Page, card));
    layers.push(Layer::overlay(ViewId::Input, card));
    deep_shell::paint_order(&mut layers);
    assert_eq!(layers.last().map(|l| l.view), Some(ViewId::Card));
    for (dx, dy) in [
        (1., 1.),
        (card.w / 2., card.h / 2.),
        (card.w - 1., card.h - 1.),
    ] {
        assert_eq!(
            deep_shell::topmost_at(&layers, card.x + dx, card.y + dy),
            Some(ViewId::Card)
        );
    }
}

#[test]
fn every_row_reaches_accessibility_with_its_stable_id_and_index() {
    let shell = settled(1000);
    let update = tree(&shell, 2.);
    for row in shell.rows() {
        let view = ViewId::Row(row.id);
        let (_, node) = update
            .nodes
            .iter()
            .find(|(id, _)| *id == node_id(view))
            .expect("a row's node");
        assert_eq!(node.author_id(), Some(element_id(view).as_str()));
        assert_eq!(node.position_in_set(), Some(row.id as usize + 1));
        assert_eq!(node.row_index(), Some(row.id as usize));
        assert_eq!(node.size_of_set(), Some(1000));
    }
    let ids: std::collections::HashSet<_> = update.nodes.iter().map(|(id, _)| *id).collect();
    assert_eq!(ids.len(), update.nodes.len());
    for view in [
        ViewId::Card,
        ViewId::Input,
        ViewId::List,
        ViewId::Page,
        ViewId::Root,
    ] {
        let (_, node) = update
            .nodes
            .iter()
            .find(|(id, _)| *id == node_id(view))
            .expect("a region's node");
        assert_eq!(node.author_id(), Some(element_id(view).as_str()));
    }
}

#[test]
fn the_card_and_box_sit_in_the_page_lane_beside_the_list() {
    let shell = settled(10);
    let r = shell.regions();
    assert_eq!(r.list, Rect::new(0., 0., 300., 720.));
    assert!(r.page.x >= r.list.right());
    assert!(r.page.covers(&r.card) && r.page.covers(&r.input));
    assert!(r.card.bottom() <= r.input.y);
    assert_eq!(r.input.bottom(), r.page.bottom() - 24.);
}

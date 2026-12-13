//! The scheduler's own tests: a panic freezes only its session, and a revision stamps each dirty
//! class its change falls in.

use std::cell::Cell;
use std::collections::BTreeMap;

use serde_json::{json, Value};

use super::{
    classes_changed, default_view, Cache, CacheOp, Class, Key, Options, Pool, Scheduler, Session,
    Val,
};
use crate::grammar::Seeded;
use crate::registry::{BuildSet, Manifest, Module, Range, Registrar, Registry, Semver};

fn register_boom(r: &mut Registrar) {
    r.array("boom.out", "f64", "item", "geometry", "items");
    r.operator("out", "items", &["self"], &["boom.out"])
        .run(|v| {
            if v.item()?.pointer("/params/boom") == Some(&json!(true)) {
                panic!("an operator's bug");
            }
            v.write("boom.out", Val::typed(1.0f64))
        });
}

fn module(name: &str, register: fn(&mut Registrar)) -> Module {
    Module {
        manifest: Manifest {
            name: name.into(),
            version: Semver {
                major: 1,
                minor: 0,
                patch: 0,
            },
            core: Range::parse("*").expect("a range"),
            depends_on: BTreeMap::new(),
            feature: name.into(),
            license: "Apache-2.0".into(),
            implements: format!("{name}@1"),
            implementation: crate::registry::Implementation::reference(
                name,
                crate::registry::Semver::parse("1.0.0").expect("a version"),
            ),
        },
        register,
    }
}

fn boom() -> Module {
    module("boom", register_boom)
}

fn board(boom: bool) -> Value {
    json!({"format": 1, "size": [100, 100], "items": {
        "a": {"id": "a", "kind": "rect@1", "params": {"box": [0, 0, 10, 10], "boom": boom}},
        "b": {"id": "b", "kind": "rect@1", "params": {"box": [20, 0, 10, 10]}},
    }})
}

#[test]
fn a_panic_freezes_its_session_alone_until_a_new_revision() {
    let sealed = Registry::new(BuildSet::Core)
        .with(boom())
        .seal()
        .expect("seals");
    let mut s = Scheduler::new(&sealed, Options::default());
    let (bad, good) = (board(true), board(false));
    let mut a = Session::new(0, BTreeMap::new());
    let mut b = Session::new(0, BTreeMap::new());
    a.load(&mut s, &bad);
    b.load(&mut s, &good);

    a.frame(&mut s, 0, &default_view(&bad));
    let frozen = a.frozen().expect("the panic froze its session");
    assert_eq!(
        (
            frozen.code,
            frozen.module.as_str(),
            frozen.operator.as_str()
        ),
        ("operator_panic", "boom", "boom.out")
    );
    assert_eq!(frozen.item.as_deref(), Some("a"));
    // Frozen, it runs nothing, and says why on every frame.
    assert_eq!(a.frame(&mut s, 1, &default_view(&bad)), 0);
    assert_eq!(
        a.report.issues.first().map(|i| i.code),
        Some("operator_panic")
    );

    // The other session goes on.
    assert!(b.frame(&mut s, 0, &default_view(&good)) > 0);
    assert!(b.frozen().is_none());

    // A new revision is the way out (one of its own, so nothing comes from b's results).
    let mut fixed = good.clone();
    fixed["items"]["a"]["params"]["box"] = json!([1, 0, 10, 10]);
    a.load(&mut s, &fixed);
    assert!(a.frozen().is_none());
    assert!(a.frame(&mut s, 2, &default_view(&fixed)) > 0);
    assert!(a.report.issues.is_empty(), "{:?}", a.report.issues);
}

#[test]
fn a_change_falls_in_the_classes_of_the_fields_it_touches() {
    let item = json!({"id": "t", "kind": "text@1", "at": {"pos": [0, 0, 0]},
        "params": {"text": "Hi", "box": {"w": 10}, "paint": {"fill": {"role": "ink"}}, "gap": 1}});
    let with = |path: &str, value: Value| {
        let mut out = item.clone();
        *out.pointer_mut(path).expect("a field") = value;
        out
    };
    let cases = [
        (with("/at/pos/0", json!(5)), vec![Class::Transform]),
        (with("/params/text", json!("Bye")), vec![Class::Text]),
        (
            with("/params/paint/fill/role", json!("muted")),
            vec![Class::Shading],
        ),
        (with("/params/gap", json!(2)), vec![Class::Geometry]),
    ];
    for (changed, classes) in cases {
        assert_eq!(classes_changed(&item, &changed), classes, "{changed}");
    }
    let mut hidden = item.clone();
    hidden["visible"] = json!(false);
    assert_eq!(classes_changed(&item, &hidden), vec![Class::Presence]);
    assert!(classes_changed(&item, &item).is_empty());
}

#[test]
fn a_revision_stamps_only_the_classes_its_change_falls_in() {
    let sealed = Registry::new(BuildSet::Core).seal().expect("seals");
    let mut s = Scheduler::new(&sealed, Options::default());
    let mut session = Session::new(0, BTreeMap::new());
    let first = board(false);
    session.load(&mut s, &first);
    let before = |session: &Session, class| session.changed_at("a", class).expect("an item");
    let (transform, geometry) = (
        before(&session, Class::Transform),
        before(&session, Class::Geometry),
    );

    let mut moved = first.clone();
    moved["items"]["a"]["at"] = json!({"pos": [3, 0, 0]});
    session.load(&mut s, &moved);
    assert!(
        before(&session, Class::Transform) > transform,
        "the move stamps transform"
    );
    assert_eq!(
        before(&session, Class::Geometry),
        geometry,
        "and leaves geometry"
    );
    assert_eq!(
        session.changed_at("b", Class::Transform),
        Some(transform),
        "an untouched item keeps its epochs"
    );
}

#[test]
fn a_revision_of_item_values_alone_leaves_what_a_whole_load_leaves() {
    let sealed = Registry::new(BuildSet::Core).seal().expect("seals");
    // A scheduler each, so neither session reads the other's results from the cache.
    let (mut s, mut s2) = (
        Scheduler::new(&sealed, Options::default()),
        Scheduler::new(&sealed, Options::default()),
    );
    let first = board(false);
    let (mut whole, mut items) = (
        Session::new(0, BTreeMap::new()),
        Session::new(0, BTreeMap::new()),
    );
    whole.load(&mut s, &first);
    items.load(&mut s2, &first);
    whole.frame(&mut s, 0, &default_view(&first));
    items.frame(&mut s2, 0, &default_view(&first));

    let mut moved = first.clone();
    moved["items"]["a"]["at"] = json!({"pos": [3, 0, 0]});
    moved["items"]["a"]["params"]["box"] = json!([0, 0, 12, 10]);
    whole.load(&mut s, &moved);
    let issues = items.revise_items(&mut s2, &moved, &["a"], &[]);
    assert_eq!(issues, Some(Vec::new()));
    let ran = (
        whole.frame(&mut s, 0, &default_view(&moved)),
        items.frame(&mut s2, 0, &default_view(&moved)),
    );
    assert_eq!(ran.0, ran.1);
    assert!(ran.0 > 0, "the change ran the item's nodes");
    let seen = |session: &Session,
                s: &Scheduler<'_>|
     -> Vec<(String, Option<String>, String, String, &'static str)> {
        session
            .nodes(s)
            .into_iter()
            .map(|n| (n.operator, n.item, n.key, n.result, n.run.name()))
            .collect()
    };
    assert_eq!(seen(&whole, &s), seen(&items, &s2));
    for class in [Class::Transform, Class::Geometry, Class::Shading] {
        assert_eq!(whole.changed_at("a", class), items.changed_at("a", class));
    }
    assert_eq!(whole.document(), items.document());

    // A change that moves an item in the plan is the whole load's.
    let mut reordered = moved.clone();
    reordered["items"]["a"]["order"] = json!("z9");
    assert_eq!(items.revise_items(&mut s2, &reordered, &["a"], &[]), None);
    let mut grown = moved.clone();
    grown["items"]["c"] = json!({"id": "c", "kind": "rect@1", "params": {"box": [0, 0, 1, 1]}});
    assert_eq!(items.revise_items(&mut s2, &grown, &["c"], &[]), None);
    // So is a change to a member the patch reached; a member it reached and left alone is not.
    let mut seeded = moved.clone();
    seeded["seed"] = json!(7);
    assert_eq!(
        items.revise_items(&mut s2, &seeded, &["a"], &["seed"]),
        None
    );
    assert!(items
        .revise_items(&mut s2, &moved, &["a"], &["seed"])
        .is_some());
}

/// Real threads, each taking the next job, so shards apply in whatever order they finish.
#[derive(Debug)]
struct Threads;

impl Pool for Threads {
    fn performance_cores(&self) -> usize {
        4
    }
    fn run(&self, threads: usize, count: usize, job: &(dyn Fn(usize, usize) + Sync)) {
        let next = std::sync::atomic::AtomicUsize::new(0);
        std::thread::scope(|scope| {
            for thread in 0..threads {
                let next = &next;
                scope.spawn(move || loop {
                    let k = next.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
                    if k >= count {
                        break;
                    }
                    job(k, thread);
                });
            }
        });
    }
}

/// Each cached key with its shard, its holds and the insert that made it, in key order.
fn cached(cache: &Cache) -> Vec<(Key, usize, u32, String)> {
    let mut out: Vec<_> = (0..16)
        .flat_map(|k| {
            cache.0[k]
                .iter()
                .map(move |(key, e)| (*key, k, e.2, format!("{:?}", e.0)))
        })
        .collect();
    out.sort_by_key(|e| e.0);
    out
}

/// A wave's deferred cache changes, applied shard by shard on real threads, leave the cache and
/// each node's hold as applying them one by one in node order does: changes to different keys
/// commute. A node holds at most once in a wave, as each settles once.
#[test]
fn deferred_cache_changes_apply_as_in_node_order() {
    let sealed = Registry::new(BuildSet::Core).seal().expect("seals");
    // Six keys: three share a shard, so ops on one shard's keys interleave.
    let keys: Vec<Key> = [0u8, 16, 32, 1, 2, 3]
        .iter()
        .map(|&b| Key([b, b ^ 0x5a, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]))
        .collect();
    for seed in 0..2_000u64 {
        let mut r = Seeded::new(seed);
        let pick = |r: &mut Seeded| keys[r.below(keys.len() as u64) as usize];
        let initial: Vec<(Key, u32)> = (0..r.below(4))
            .map(|_| (pick(&mut r), r.range(1, 2) as u32))
            .collect();
        let mut ops = Vec::new();
        let mut node = 0;
        for i in 0..r.range(1, 24) {
            let key = pick(&mut r);
            match r.below(3) {
                0 => {
                    ops.push(CacheOp::Insert(key, vec![Val::json(json!(i))], None));
                    // A node that ran holds its result next, as `settle` does.
                    if r.below(2) == 0 {
                        ops.push(CacheOp::Hold(node, key));
                        node += 1;
                    }
                }
                1 => {
                    ops.push(CacheOp::Hold(node, key));
                    node += 1;
                }
                _ => ops.push(CacheOp::Release(key)),
            }
        }

        let mut serial = Cache::default();
        let mut s = Scheduler::new(
            &sealed,
            Options {
                pool: Some(std::sync::Arc::new(Threads)),
                ..Options::default()
            },
        );
        for &(key, holds) in &initial {
            serial.insert(key, (vec![Val::json(json!("before"))], None, holds));
            s.cache
                .insert(key, (vec![Val::json(json!("before"))], None, holds));
        }
        let mut held = BTreeMap::new();
        for op in &ops {
            match op {
                CacheOp::Insert(key, out, err) => {
                    serial.insert(*key, (out.clone(), err.clone(), 0))
                }
                CacheOp::Hold(n, key) => {
                    held.insert(*n, serial.hold(*key).then_some(*key));
                }
                CacheOp::Release(key) => serial.release(*key),
            }
        }

        s.deferred = Some(ops);
        let sharded: BTreeMap<_, _> = s.apply_deferred(4).into_iter().collect();
        assert_eq!(cached(&s.cache), cached(&serial), "seed {seed}: the cache");
        assert_eq!(sharded, held, "seed {seed}: each node's hold");
    }
}

/// A board of `n` rects, every third one a child of the item before it, so a move reaches the
/// children through their `parent` reads.
fn family(n: usize) -> Value {
    let mut items = serde_json::Map::new();
    for i in 0..n {
        let id = format!("i{i:03}");
        let mut item = json!({"id": id, "kind": "rect@1", "order": format!("a{i:03}"),
                              "params": {"box": [0, 0, 4, 4]}, "at": {"pos": [i, 0, 0]}});
        if i % 3 == 2 {
            item["parent"] = json!(format!("i{:03}", i - 1));
        }
        items.insert(id, item);
    }
    json!({"format": 1, "size": [400, 400], "items": items})
}

/// A frame after revisions of item values, which visits only the nodes their changes reach
/// (#896), leaves every node's key, result and run as a frame after loading each revision whole
/// does, over many revisions in a row, two of them before one frame, and moves of parents, on
/// one thread and on a pool's.
#[test]
fn frames_that_visit_what_changes_reach_leave_what_whole_loads_leave() {
    for pooled in [false, true] {
        reached_as_whole(pooled);
    }
}

fn reached_as_whole(pooled: bool) {
    let sealed = Registry::new(BuildSet::Core).seal().expect("seals");
    let options = Options {
        pool: pooled.then(|| std::sync::Arc::new(Threads) as std::sync::Arc<dyn Pool>),
        threads: pooled.then_some(4),
        ..Options::default()
    };
    let (mut s, mut s2) = (
        Scheduler::new(&sealed, Options::default()),
        Scheduler::new(&sealed, options),
    );
    let mut doc = family(60);
    let (mut whole, mut items) = (
        Session::new(0, BTreeMap::new()),
        Session::new(0, BTreeMap::new()),
    );
    whole.load(&mut s, &doc);
    items.load(&mut s2, &doc);
    whole.frame(&mut s, 0, &default_view(&doc));
    items.frame(&mut s2, 0, &default_view(&doc));
    let seen =
        |session: &Session, s: &Scheduler<'_>| -> Vec<(String, Option<String>, String, String)> {
            session
                .nodes(s)
                .into_iter()
                .map(|n| (n.operator, n.item, n.key, n.result))
                .collect()
        };
    for k in 0..40usize {
        let id = format!("i{:03}", (k * 17) % 60);
        doc["items"][&id]["at"]["pos"] = json!([k, k % 7, 0]);
        if k % 5 == 0 {
            doc["items"][&id]["params"]["box"] = json!([0, 0, 4 + k % 3, 4]);
        }
        whole.load(&mut s, &doc);
        assert!(items.revise_items(&mut s2, &doc, &[&id], &[]).is_some());
        if k % 4 == 3 {
            // A second revision before the frame.
            let other = format!("i{:03}", (k * 29 + 1) % 60);
            doc["items"][&other]["at"]["pos"] = json!([k, 9, 0]);
            whole.load(&mut s, &doc);
            assert!(items.revise_items(&mut s2, &doc, &[&other], &[]).is_some());
        }
        let ran = (
            whole.frame(&mut s, 0, &default_view(&doc)),
            items.frame(&mut s2, 0, &default_view(&doc)),
        );
        assert_eq!(ran.0, ran.1, "revision {k} runs as many nodes");
        assert_eq!(seen(&whole, &s), seen(&items, &s2), "revision {k}");
    }
}

static PARENTS_FOUND: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);

fn is_a_parent(doc: &Value, id: &str, _: &Value) -> bool {
    parents(doc).contains(id)
}

fn parents(doc: &Value) -> std::collections::BTreeSet<String> {
    PARENTS_FOUND.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
    parent_ids(doc)
}

fn parent_ids(doc: &Value) -> std::collections::BTreeSet<String> {
    doc["items"]
        .as_object()
        .into_iter()
        .flat_map(|items| items.values())
        .filter_map(|item| item.get("parent").and_then(Value::as_str))
        .map(str::to_string)
        .collect()
}

fn register_parent_marks(r: &mut Registrar) {
    r.array("parents.mark", "f64", "item", "geometry", "items");
    r.operator("mark", "items", &["self"], &["parents.mark"])
        .applies(is_a_parent)
        .applies_ids(parents)
        .run(|v| v.write("parents.mark", Val::typed(1.0f64)));
}

#[test]
fn a_compile_finds_the_items_an_operator_applies_to_in_one_pass_not_one_per_item() {
    let sealed = Registry::new(BuildSet::Core)
        .with(module("parents", register_parent_marks))
        .seal()
        .expect("seals");
    let doc = family(300);
    for pool in [false, true] {
        let options = Options {
            pool: pool.then(|| std::sync::Arc::new(Threads) as std::sync::Arc<dyn Pool>),
            threads: pool.then_some(4),
            ..Options::default()
        };
        let mut s = Scheduler::new(&sealed, options);
        let mut session = Session::new(0, BTreeMap::new());
        PARENTS_FOUND.store(0, std::sync::atomic::Ordering::SeqCst);
        session.load(&mut s, &doc);
        session.frame(&mut s, 0, &default_view(&doc));
        let passes = PARENTS_FOUND.load(std::sync::atomic::Ordering::SeqCst);
        assert!(passes <= 4, "{passes} passes over 300 items");
        let mut marked: Vec<String> = session
            .nodes(&s)
            .into_iter()
            .filter(|n| n.operator == "parents.mark")
            .filter_map(|n| n.item)
            .collect();
        marked.sort();
        let expected: Vec<String> = (0..300)
            .filter(|i| i % 3 == 1)
            .map(|i| format!("i{i:03}"))
            .collect();
        assert_eq!(marked, expected);
    }
}

thread_local! {
    static PARENTS_COSTED: Cell<usize> = const { Cell::new(0) };
}

fn parents_costed(doc: &Value) -> std::collections::BTreeSet<String> {
    PARENTS_COSTED.with(|n| n.set(n.get() + 1));
    parent_ids(doc)
}

fn is_a_costed_parent(doc: &Value, id: &str, _: &Value) -> bool {
    parents_costed(doc).contains(id)
}

fn register_costed_parent_marks(r: &mut Registrar) {
    r.array("costed.mark", "f64", "item", "geometry", "items");
    r.operator("mark", "items", &["self"], &["costed.mark"])
        .applies(is_a_costed_parent)
        .applies_ids(parents_costed)
        .run(|v| v.write("costed.mark", Val::typed(1.0f64)));
}

#[test]
fn a_cost_estimate_finds_the_items_an_operator_applies_to_in_one_pass_not_one_per_item() {
    let sealed = Registry::new(BuildSet::Core)
        .with(module("costed", register_costed_parent_marks))
        .seal()
        .expect("seals");
    PARENTS_COSTED.with(|n| n.set(0));
    crate::cost::estimate(&family(300), &sealed, &sealed.costs);
    let passes = PARENTS_COSTED.with(Cell::get);
    assert!(passes <= 1, "{passes} passes over 300 items");
}

fn register_id_only_marks(r: &mut Registrar) {
    r.array("ids.mark", "f64", "item", "geometry", "items");
    r.operator("mark", "items", &["self"], &["ids.mark"])
        .applies_ids(parent_ids)
        .run(|v| v.write("ids.mark", Val::typed(1.0f64)));
}

#[test]
fn an_operator_with_only_applies_ids_has_nodes_on_those_items_alone() {
    let sealed = Registry::new(BuildSet::Core)
        .with(module("ids", register_id_only_marks))
        .seal()
        .expect("seals");
    let doc = family(300);
    let mut s = Scheduler::new(&sealed, Options::default());
    let mut session = Session::new(0, BTreeMap::new());
    session.load(&mut s, &doc);
    session.frame(&mut s, 0, &default_view(&doc));
    let mut marked: Vec<String> = session
        .nodes(&s)
        .into_iter()
        .filter(|n| n.operator == "ids.mark")
        .filter_map(|n| n.item)
        .collect();
    marked.sort();
    let expected: Vec<String> = (0..300)
        .filter(|i| i % 3 == 1)
        .map(|i| format!("i{i:03}"))
        .collect();
    assert_eq!(marked, expected);
}

thread_local! {
    static PLACES_READ: Cell<usize> = const { Cell::new(0) };
}

fn holds_a_child(doc: &Value, id: &str, _: &Value) -> bool {
    doc["items"]
        .as_object()
        .into_iter()
        .flatten()
        .any(|(_, item)| {
            PLACES_READ.with(|read| read.set(read.get() + 1));
            item["parent"] == id
        })
}

fn register_parents(r: &mut Registrar) {
    r.array("parents.out", "f64", "item", "geometry", "items");
    r.operator("out", "items", &["self"], &["parents.out"])
        .applies_by_place(holds_a_child)
        .run(|v| v.write("parents.out", Val::typed(1.0f64)));
}

fn places_read_revising_one_item(items: usize) -> usize {
    let sealed = Registry::new(BuildSet::Core)
        .with(module("parents", register_parents))
        .seal()
        .expect("seals");
    let mut s = Scheduler::new(&sealed, Options::default());
    let mut doc = family(items);
    let mut session = Session::new(0, BTreeMap::new());
    session.load(&mut s, &doc);
    session.frame(&mut s, 0, &default_view(&doc));
    doc["items"]["i000"]["at"]["pos"] = json!([9, 9, 0]);
    PLACES_READ.with(|read| read.set(0));
    assert!(session.revise_items(&mut s, &doc, &["i000"], &[]).is_some());
    PLACES_READ.with(Cell::get)
}

#[test]
fn a_revision_of_one_item_reads_no_more_places_on_a_board_ten_times_larger() {
    assert_eq!(
        places_read_revising_one_item(100),
        places_read_revising_one_item(1_000)
    );
}

fn register_timed(r: &mut Registrar) {
    r.array("timed.base", "f64", "item", "geometry", "items");
    r.array("timed.drawn", "f64", "item", "geometry", "items");
    r.operator("base", "items", &["self", "t"], &["timed.base"])
        .run(|v| {
            let t = v.t()? as f64;
            v.write("timed.base", Val::typed(t))
        });
    r.operator("drawn", "items", &["timed.base", "t"], &["timed.drawn"])
        .run(|v| {
            let base = v.array("timed.base")?.and_then(|b| b.as_typed::<f64>());
            let t = v.t()? as f64;
            v.write("timed.drawn", Val::typed(base.map_or(0.0, |b| *b) + t))
        });
}

#[test]
fn a_frame_for_an_array_runs_only_what_it_is_made_from_and_reads_it_as_a_whole_frame_does() {
    let sealed = Registry::new(BuildSet::Core)
        .with(module("timed", register_timed))
        .seal()
        .expect("seals");
    let doc = family(12);
    let view = default_view(&doc);
    let (mut s, mut s2) = (
        Scheduler::new(&sealed, Options::default()),
        Scheduler::new(&sealed, Options::default()),
    );
    let (mut whole, mut only) = (
        Session::new(0, BTreeMap::new()),
        Session::new(0, BTreeMap::new()),
    );
    whole.load(&mut s, &doc);
    only.load(&mut s2, &doc);
    let read = |session: &Session, s: &Scheduler<'_>, id: &str| {
        session
            .read(s, "timed.base", Some(id))
            .map(|(v, keys)| (v.as_typed::<f64>().map(|x| *x), keys))
    };
    for t in [0, 7, 9] {
        whole.frame(&mut s, t, &view);
        only.frame_for(&mut s2, t, &view, &["timed.base"]);
        let ran = only.ran_by_operator(&s2);
        assert_eq!(ran.get("timed.base"), Some(&12), "at {t}");
        assert_eq!(ran.get("timed.drawn"), None, "at {t}");
        for i in 0..12 {
            let id = format!("i{i:03}");
            let base = read(&whole, &s, &id);
            assert!(base.as_ref().is_some_and(|b| b.0 == Some(t as f64)));
            assert_eq!(base, read(&only, &s2, &id), "{id} at {t}");
        }
    }
    only.frame(&mut s2, 9, &view);
    let seen =
        |session: &Session, s: &Scheduler<'_>| -> Vec<(String, Option<String>, String, String)> {
            session
                .nodes(s)
                .into_iter()
                .map(|n| (n.operator, n.item, n.key, n.result))
                .collect()
        };
    assert_eq!(seen(&whole, &s), seen(&only, &s2));
}

use std::alloc::{GlobalAlloc, Layout, System};
use std::cell::Cell;
use std::collections::BTreeMap;
use std::process::Command;
use std::sync::{Mutex, MutexGuard};
use std::time::Instant;

use deep_canvas_marks::dirty::{class_of, Class, Dirty};
use deep_canvas_marks::layout::{solve_items, Kept, Rect4};
use deep_text::Shaper;
use serde_json::{json, Map, Value};

const ID: &str = "#4426.4a61bf8e";
const ITEMS: usize = 10_000;
const COLUMNS: usize = 20;
const CHILDREN: usize = 99;
const LAID_OUT: usize = COLUMNS * (CHILDREN + 1);
const VISITED_LIMIT: u64 = 4;
const BUILT_LIMIT: u64 = 8;
const WARM_STEPS: usize = 40;
const SAMPLES: usize = 400;
const BASE_SAMPLES: usize = 12;
const P95_LIMIT_NS: f64 = 100_000.0;
const SPEEDUP: f64 = 50.0;

struct Counting;

thread_local! {
    static COUNTING: Cell<bool> = const { Cell::new(false) };
    static ALLOCATIONS: Cell<u64> = const { Cell::new(0) };
}

fn note_allocation() {
    if COUNTING.try_with(Cell::get).unwrap_or(false) {
        let _ = ALLOCATIONS.try_with(|c| c.set(c.get() + 1));
    }
}

unsafe impl GlobalAlloc for Counting {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        note_allocation();
        unsafe { System.alloc(layout) }
    }
    unsafe fn alloc_zeroed(&self, layout: Layout) -> *mut u8 {
        note_allocation();
        unsafe { System.alloc_zeroed(layout) }
    }
    unsafe fn dealloc(&self, ptr: *mut u8, layout: Layout) {
        unsafe { System.dealloc(ptr, layout) }
    }
    unsafe fn realloc(&self, ptr: *mut u8, layout: Layout, new_size: usize) -> *mut u8 {
        note_allocation();
        unsafe { System.realloc(ptr, layout, new_size) }
    }
}

#[global_allocator]
static ALLOCATOR: Counting = Counting;

fn allocations_of<T>(f: impl FnOnce() -> T) -> (T, u64) {
    ALLOCATIONS.with(|c| c.set(0));
    COUNTING.with(|c| c.set(true));
    let out = f();
    COUNTING.with(|c| c.set(false));
    (out, ALLOCATIONS.with(Cell::get))
}

static ONE_AT_A_TIME: Mutex<()> = Mutex::new(());

fn one_at_a_time() -> MutexGuard<'static, ()> {
    ONE_AT_A_TIME.lock().unwrap_or_else(|e| e.into_inner())
}

fn board() -> Map<String, Value> {
    let mut items = Map::new();
    for c in 0..COLUMNS {
        let column = format!("col{c:02}");
        items.insert(
            column.clone(),
            json!({"id": column, "kind": "frame@1", "layer": "main", "order": format!("a{c:02}"),
                   "params": {"layout": "column", "gap": 4, "padding": 8},
                   "at": {"pos": [c as f64 * 240.0, 0.0, 0.0]}}),
        );
        for k in 0..CHILDREN {
            let id = format!("col{c:02}.k{k:02}");
            let item = if k % 2 == 0 {
                json!({"id": id, "kind": "text@1", "layer": "main", "parent": column, "order": format!("b{k:02}"),
                       "params": {"text": format!("Card {c}.{k}"), "size": 13, "box": {"w": 200}}})
            } else {
                json!({"id": id, "kind": "rect@1", "layer": "main", "parent": column, "order": format!("b{k:02}"),
                       "params": {"box": [0, 0, 180, 24], "width": "fixed", "height": "fixed",
                                  "paint": {"fill": {"role": "ink"}}}})
            };
            items.insert(id, item);
        }
    }
    for f in 0..ITEMS - LAID_OUT {
        let id = format!("free{f:04}");
        items.insert(
            id.clone(),
            json!({"id": id, "kind": "rect@1", "layer": "main", "order": format!("c{f:04}"),
                   "params": {"box": [0, 0, 10, 10], "paint": {"fill": {"role": "ink"}}},
                   "at": {"pos": [(f % 100) as f64 * 14.0, 5_000.0 + (f / 100) as f64 * 14.0, 0.0]}}),
        );
    }
    assert_eq!(items.len(), ITEMS, "{ID}: the board holds {ITEMS} items");
    items
}

struct Edit {
    name: &'static str,
    item: &'static str,
    path: [&'static str; 2],
    class: Class,
    spare: Value,
}

fn edits(items: &Map<String, Value>) -> Vec<Edit> {
    let edit = |name, item: &'static str, path: [&'static str; 2], spare: Value| {
        let kind = items[item]["kind"].as_str().unwrap_or("");
        Edit {
            name,
            item,
            path,
            class: class_of(kind, &path),
            spare,
        }
    };
    vec![
        edit("a free rect moved", "free4321", ["at", "pos"], json!([501.5, 77.0, 0.0])),
        edit("a column moved", "col07", ["at", "pos"], json!([1700.25, 40.0, 0.0])),
        edit("a rect in a column resized", "col11.k33", ["params", "box"], json!([0, 0, 180, 31.5])),
        edit("a text in a column retexted", "col03.k10", ["params", "text"], json!("Blocked on review")),
    ]
}

fn swap_in(items: &mut Map<String, Value>, edit: &mut Edit) {
    let item = items.get_mut(edit.item).expect("the edited item is on the board");
    let slot = edit
        .path
        .iter()
        .fold(item, |at, key| at.get_mut(*key).expect("the edited field is on the item"));
    std::mem::swap(slot, &mut edit.spare);
}

struct Board {
    items: Map<String, Value>,
    dirty: Dirty,
    kept: Kept,
    shaper: Shaper,
}

#[derive(Clone, Copy, Debug)]
struct Cost {
    visited: u64,
    built: u64,
}

struct Step {
    name: &'static str,
    cost: Cost,
    allocations: u64,
    ns: f64,
}

fn cold_board() -> (Board, Cost) {
    let mut board = Board {
        items: board(),
        dirty: Dirty::default(),
        kept: Kept::default(),
        shaper: Shaper::new(),
    };
    let built = board.kept.built();
    if let Err(r) = board
        .kept
        .solve(&board.items, None, &board.dirty, &mut board.shaper)
    {
        panic!("{ID}: the cold solve of the board refused {} at {}", r.code, r.item);
    }
    let cold = Cost {
        visited: 0,
        built: board.kept.built() - built,
    };
    (board, cold)
}

fn stamped_and_solved(board: &mut Board, edit: &Edit) -> Step {
    let (visited, built) = (board.dirty.visited(), board.kept.built());
    let Board {
        items,
        dirty,
        kept,
        shaper,
    } = board;
    let started = Instant::now();
    let (solved, allocations) = allocations_of(|| {
        dirty.stamp(items, edit.item, edit.class);
        kept.solve(items, None, dirty, shaper).is_ok()
    });
    let ns = started.elapsed().as_nanos() as f64;
    assert!(solved, "{ID}: the retained solve refused the board after {}", edit.name);
    Step {
        name: edit.name,
        cost: Cost {
            visited: board.dirty.visited() - visited,
            built: board.kept.built() - built,
        },
        allocations,
        ns,
    }
}

fn steps(board: &mut Board, count: usize) -> Vec<Step> {
    let mut edits = edits(&board.items);
    (0..count)
        .map(|i| {
            let n = edits.len();
            let edit = &mut edits[i % n];
            swap_in(&mut board.items, edit);
            stamped_and_solved(board, edit)
        })
        .collect()
}

fn cost_fault(name: &str, cost: Cost) -> Result<(), String> {
    if cost.visited > VISITED_LIMIT || cost.built > BUILT_LIMIT {
        return Err(format!(
            "{name} on the {ITEMS}-item board: stamping read {} items (at most {VISITED_LIMIT}) and the layout built or restyled {} Taffy nodes (at most {BUILT_LIMIT})",
            cost.visited, cost.built
        ));
    }
    Ok(())
}

fn boxes_differ(kept: &BTreeMap<String, Rect4>, fresh: &BTreeMap<String, Rect4>) -> Option<String> {
    if kept.len() != fresh.len() {
        return Some(format!("{} retained boxes against {} fresh", kept.len(), fresh.len()));
    }
    fresh.iter().find_map(|(id, b)| match kept.get(id) {
        Some(k) if k.map(f64::to_bits) == b.map(f64::to_bits) => None,
        k => Some(format!("{id}: retained {k:?}, fresh {b:?}")),
    })
}

#[test]
fn ac2_4a61bf8e_a_1_item_edit_of_the_10000_item_board_reads_at_most_4_items_builds_at_most_8_nodes_and_allocates_nothing() {
    let _one = one_at_a_time();
    let (mut board, cold) = cold_board();
    assert!(
        cold.built >= LAID_OUT as u64,
        "{ID}: the cold solve counted {} Taffy nodes built for the board's {LAID_OUT} laid-out items",
        cold.built
    );
    steps(&mut board, WARM_STEPS);
    let measured = steps(&mut board, SAMPLES);
    let mut by_edit: BTreeMap<&str, (u64, u64, u64)> = BTreeMap::new();
    for step in &measured {
        let worst = by_edit.entry(step.name).or_default();
        *worst = (
            worst.0.max(step.cost.visited),
            worst.1.max(step.cost.built),
            worst.2 + step.allocations,
        );
    }
    for (name, (visited, built, allocations)) in &by_edit {
        eprintln!("{ID}: {name}: at most {visited} items read, {built} nodes built, {allocations} heap allocations in {} steps", SAMPLES / by_edit.len());
    }
    for step in &measured {
        if let Err(why) = cost_fault(step.name, step.cost) {
            panic!("{ID}: {why}");
        }
    }
    let allocated: u64 = measured.iter().map(|s| s.allocations).sum();
    assert_eq!(
        allocated, 0,
        "{ID}: after {WARM_STEPS} warm-up edits, {SAMPLES} 1-item edits made {allocated} heap allocations in stamping and the retained solve; 0 are owed"
    );
    let kept = board
        .kept
        .solve(&board.items, None, &board.dirty, &mut board.shaper)
        .map(BTreeMap::clone)
        .expect("the retained solve lays the board out");
    let fresh = solve_items(&board.items, None, &mut board.shaper).expect("a fresh solve lays the board out");
    if let Some(why) = boxes_differ(&kept, &fresh) {
        panic!("{ID}: after the edits the retained boxes differ from a fresh solve: {why}");
    }
}

#[test]
fn ac2_4a61bf8e_planted_solver_rebuilding_every_node_fails_the_node_count_check() {
    let _one = one_at_a_time();
    let (mut board, _) = cold_board();
    let mut edits = edits(&board.items);
    for edit in &mut edits {
        swap_in(&mut board.items, edit);
        let visited = board.dirty.visited();
        board.dirty.stamp(&board.items, edit.item, edit.class);
        let mut rebuilt = Kept::default();
        rebuilt
            .solve(&board.items, None, &board.dirty, &mut board.shaper)
            .expect("the rebuilt solve lays the board out");
        let cost = Cost {
            visited: board.dirty.visited() - visited,
            built: rebuilt.built(),
        };
        match cost_fault(edit.name, cost) {
            Ok(()) => panic!("{ID}: a solver rebuilding the whole tree after {} passed the node-count check with {cost:?}", edit.name),
            Err(why) => assert!(
                cost.built >= LAID_OUT as u64 && why.contains(&cost.built.to_string()),
                "{ID}: the rebuilding solver failed without naming its {LAID_OUT}+ nodes: {why}"
            ),
        }
    }
}

#[test]
fn ac2_4a61bf8e_planted_stamper_reading_every_item_fails_the_node_count_check() {
    let _one = one_at_a_time();
    let (mut board, _) = cold_board();
    let ids: Vec<String> = board.items.keys().cloned().collect();
    let mut edits = edits(&board.items);
    for edit in &mut edits {
        swap_in(&mut board.items, edit);
        let (visited, built) = (board.dirty.visited(), board.kept.built());
        for id in &ids {
            board.dirty.stamp(&board.items, id, edit.class);
        }
        board
            .kept
            .solve(&board.items, None, &board.dirty, &mut board.shaper)
            .expect("the retained solve lays the board out");
        let cost = Cost {
            visited: board.dirty.visited() - visited,
            built: board.kept.built() - built,
        };
        match cost_fault(edit.name, cost) {
            Ok(()) => panic!("{ID}: a stamper reading all {ITEMS} items after {} passed the node-count check with {cost:?}", edit.name),
            Err(why) => assert!(
                cost.visited >= ITEMS as u64 && why.contains(&cost.visited.to_string()),
                "{ID}: the stamper reading every item failed without naming its {ITEMS}+ items: {why}"
            ),
        }
    }
}

fn leaf_paths(a: Option<&Value>, b: Option<&Value>, at: &mut Vec<String>, out: &mut Vec<Vec<String>>) {
    match (a, b) {
        (Some(Value::Object(x)), Some(Value::Object(y))) => {
            let mut keys: Vec<&String> = x.keys().chain(y.keys()).collect();
            keys.sort();
            keys.dedup();
            for k in keys {
                at.push(k.clone());
                leaf_paths(x.get(k), y.get(k), at, out);
                at.pop();
            }
        }
        (x, y) if x != y => out.push(at.clone()),
        _ => {}
    }
}

fn base_full_json_diff(previous: &mut Map<String, Value>, items: &Map<String, Value>) -> Vec<(String, Class)> {
    let mut changes: Vec<(String, Class)> = Vec::new();
    let mut ids: Vec<&String> = items.keys().chain(previous.keys()).collect();
    ids.sort();
    ids.dedup();
    for id in ids {
        let (old, new) = (previous.get(id), items.get(id));
        let kind = new.or(old).and_then(|i| i.get("kind")).and_then(Value::as_str).unwrap_or("");
        if old.is_none() || new.is_none() {
            changes.push((id.clone(), Class::Presence));
            continue;
        }
        let mut paths = Vec::new();
        leaf_paths(old, new, &mut Vec::new(), &mut paths);
        for p in paths {
            let field: Vec<&str> = p.iter().map(String::as_str).collect();
            changes.push((id.clone(), class_of(kind, &field)));
        }
    }
    let parent = |id: &str| items.get(id).and_then(|i| i.get("parent")).and_then(Value::as_str);
    let direct = changes.clone();
    for (id, class) in direct {
        let mut at = parent(&id);
        while let Some(p) = at {
            changes.push((p.to_string(), class));
            at = parent(p);
        }
    }
    changes.sort();
    changes.dedup();
    *previous = items.clone();
    changes
}

fn p95(mut ns: Vec<f64>) -> f64 {
    ns.sort_by(f64::total_cmp);
    ns[(ns.len() * 95).div_ceil(100) - 1]
}

fn base_p95_ns() -> f64 {
    let mut items = board();
    let mut previous = items.clone();
    let mut shaper = Shaper::new();
    solve_items(&items, None, &mut shaper).expect("a fresh solve lays the board out");
    let mut edits = edits(&items);
    let taken = (0..BASE_SAMPLES)
        .map(|i| {
            let n = edits.len();
            swap_in(&mut items, &mut edits[i % n]);
            let started = Instant::now();
            let changes = base_full_json_diff(&mut previous, &items);
            let solved = solve_items(&items, None, &mut shaper);
            let ns = started.elapsed().as_nanos() as f64;
            assert!(!changes.is_empty() && solved.is_ok(), "{ID}: the base's diff saw the edit and its solve laid the board out");
            ns
        })
        .collect();
    p95(taken)
}

fn load() -> Option<f64> {
    let text = std::fs::read_to_string("/proc/loadavg").ok().or_else(|| {
        let out = Command::new("sysctl").args(["-n", "vm.loadavg"]).output().ok()?;
        String::from_utf8(out.stdout).ok()
    })?;
    text.split_whitespace().find_map(|w| w.parse::<f64>().ok())
}

#[test]
fn ac2_4a61bf8e_a_1_item_edit_of_the_10000_item_board_stamps_and_solves_under_0_1_ms_p95_and_50x_faster_than_the_base() {
    let _one = one_at_a_time();
    let (mut board, _) = cold_board();
    steps(&mut board, WARM_STEPS);
    let retained = p95(steps(&mut board, SAMPLES).into_iter().map(|s| s.ns).collect());
    let base = base_p95_ns();
    let speedup = base / retained.max(1.0);
    let cores = std::thread::available_parallelism().map_or(1, |n| n.get());
    let load = load().unwrap_or(f64::INFINITY);
    let reading = format!(
        "stamping and the retained solve of a 1-item edit on the {ITEMS}-item board took {retained:.0} ns p95 over {SAMPLES} edits, against {base:.0} ns p95 for the base's full JSON diff and fresh TaffyTree solve over {BASE_SAMPLES} ({speedup:.1}x); one-minute load {load:.2} on {cores} cores"
    );
    eprintln!("{ID}: {reading}");
    if retained < P95_LIMIT_NS && speedup >= SPEEDUP {
        return;
    }
    let why = format!("{reading}; it must be under {P95_LIMIT_NS:.0} ns and at least {SPEEDUP:.0}x faster");
    if load >= cores as f64 / 2.0 {
        panic!("INCONCLUSIVE: {ID}: {why}; this is not a pass");
    }
    panic!("{ID}: {why}");
}

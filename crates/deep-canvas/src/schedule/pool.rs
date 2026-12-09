use std::sync::Mutex;

use serde_json::Value;

use super::{threads_for, Item, Scheduler};
use crate::registry::Per;

pub trait Pool: Send + Sync + std::fmt::Debug {
    fn performance_cores(&self) -> usize;
    fn run(&self, threads: usize, count: usize, job: &(dyn Fn(usize, usize) + Sync));
    fn finish_order(&self) -> bool {
        false
    }
}

pub fn ordered<T: Send>(
    pool: Option<&dyn Pool>,
    count: usize,
    f: &(dyn Fn(usize) -> T + Sync),
) -> Vec<T> {
    let Some(pool) = pool.filter(|p| p.performance_cores() > 1 && count > 1) else {
        return (0..count).map(f).collect();
    };
    let slots: Vec<Mutex<Option<T>>> = (0..count).map(|_| Mutex::new(None)).collect();
    let finished = Mutex::new(Vec::with_capacity(count));
    let in_finish_order = pool.finish_order();
    pool.run(pool.performance_cores(), count, &|k, _| {
        let v = f(k);
        *slots[k].lock().unwrap_or_else(|e| e.into_inner()) = Some(v);
        if in_finish_order {
            finished.lock().unwrap_or_else(|e| e.into_inner()).push(k);
        }
    });
    let mut slots: Vec<Option<T>> = slots
        .into_iter()
        .map(|s| s.into_inner().unwrap_or_else(|e| e.into_inner()))
        .collect();
    let order: Vec<usize> = if in_finish_order {
        finished.into_inner().unwrap_or_else(|e| e.into_inner())
    } else {
        (0..count).collect()
    };
    order
        .into_iter()
        .map(|k| slots[k].take().unwrap_or_else(|| f(k)))
        .collect()
}

pub(super) fn item_filters(
    s: &Scheduler<'_>,
    doc: &Value,
    items: &[Item],
    op_order: &[usize],
) -> std::vec::IntoIter<Vec<usize>> {
    let filters: Vec<_> = op_order
        .iter()
        .map(|&o| &s.sealed.ops[o].op)
        .filter(|op| op.run.is_some() && matches!(op.per, Per::Item) && op.applies.is_some())
        .map(|op| op.applies_in(doc))
        .collect();
    let keep = |f: usize, i: usize| filters[f](&items[i].id, &items[i].value);
    let threads = threads_for(s, doc);
    let count = items.len();
    let pool = s.options.pool.as_deref();
    let Some(pool) = pool.filter(|_| threads > 1 && count > 1) else {
        let each = |f| (0..count).filter(|&i| keep(f, i)).collect();
        return (0..filters.len()).map(each).collect::<Vec<_>>().into_iter();
    };
    let chunk = count.div_ceil(threads * 16);
    let chunks = count.div_ceil(chunk);
    let parts: Vec<Mutex<Vec<usize>>> = (0..filters.len() * chunks)
        .map(|_| Mutex::new(Vec::new()))
        .collect();
    pool.run(threads, parts.len(), &|j, _| {
        let (f, c) = (j / chunks, j % chunks);
        let found = (c * chunk..count.min((c + 1) * chunk)).filter(|&i| keep(f, i));
        *parts[j].lock().unwrap_or_else(|e| e.into_inner()) = found.collect();
    });
    let mut parts = parts
        .into_iter()
        .map(|p| p.into_inner().unwrap_or_else(|e| e.into_inner()));
    let each = |_| parts.by_ref().take(chunks).flatten().collect();
    (0..filters.len()).map(each).collect::<Vec<_>>().into_iter()
}

use std::sync::Mutex;

use serde_json::{Map, Value};

use super::member;
use crate::schedule::Pool;

pub(super) const SPLIT_FROM: usize = 2048;

const MOST_CHUNKS: usize = 8;

pub(super) fn in_chunks<T: Send, R: Send>(
    pool: Option<&dyn Pool>,
    entries: &mut [T],
    work: impl Fn(&mut [T]) -> R + Sync,
) -> Vec<R> {
    let threads = if entries.len() < SPLIT_FROM {
        1
    } else {
        pool.map_or(MOST_CHUNKS, |p| p.performance_cores().clamp(1, MOST_CHUNKS))
    };
    in_threads(pool, entries, threads, work)
}

#[inline(never)]
pub fn each_index(pool: Option<&dyn Pool>, count: usize, work: &(dyn Fn(usize) + Sync)) {
    let threads = pool.map_or(1, |p| {
        p.performance_cores().clamp(1, MOST_CHUNKS).min(count)
    });
    let mut indexes: Vec<usize> = (0..count).collect();
    in_threads(pool, &mut indexes, threads, |chunk| {
        for i in chunk.iter() {
            work(*i);
        }
    });
}

pub(super) fn in_threads<T: Send, R: Send>(
    pool: Option<&dyn Pool>,
    entries: &mut [T],
    threads: usize,
    work: impl Fn(&mut [T]) -> R + Sync,
) -> Vec<R> {
    if threads <= 1 {
        return vec![work(entries)];
    }
    let size = entries.len().div_ceil(threads).max(1);
    let Some(pool) = pool else {
        return entries.chunks_mut(size).map(&work).collect();
    };
    let slots: Vec<Mutex<(&mut [T], Option<R>)>> = entries
        .chunks_mut(size)
        .map(|chunk| Mutex::new((chunk, None)))
        .collect();
    pool.run(threads, slots.len(), &|k, _| {
        let mut slot = slots[k].lock().unwrap_or_else(|e| e.into_inner());
        let (chunk, out) = &mut *slot;
        *out = Some(work(chunk));
    });
    slots
        .into_iter()
        .map(|s| {
            let (chunk, out) = s.into_inner().unwrap_or_else(|e| e.into_inner());
            out.unwrap_or_else(|| work(chunk))
        })
        .collect()
}

pub(super) fn copy_of(doc: &Value, pool: Option<&dyn Pool>) -> Value {
    let Some(Value::Object(items)) = member(doc, "items") else {
        return doc.clone();
    };
    let Some(fields) = doc.as_object() else {
        return doc.clone();
    };
    let mut entries: Vec<(&String, &Value)> = items.iter().collect();
    let parts = in_chunks(pool, &mut entries, |chunk| {
        chunk
            .iter()
            .map(|(k, v)| ((*k).clone(), (*v).clone()))
            .collect::<Vec<_>>()
    });
    let mut copied = Map::with_capacity(items.len());
    for part in parts {
        copied.extend(part);
    }
    let mut out = Map::with_capacity(fields.len());
    for (k, v) in fields {
        let v = if k == "items" {
            Value::Object(std::mem::take(&mut copied))
        } else {
            v.clone()
        };
        out.insert(k.clone(), v);
    }
    Value::Object(out)
}

use std::sync::Mutex;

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
    pool.run(pool.performance_cores(), count, &|k, _| {
        let v = f(k);
        *slots[k].lock().unwrap_or_else(|e| e.into_inner()) = Some(v);
        finished.lock().unwrap_or_else(|e| e.into_inner()).push(k);
    });
    let mut slots: Vec<Option<T>> = slots
        .into_iter()
        .map(|s| s.into_inner().unwrap_or_else(|e| e.into_inner()))
        .collect();
    let order: Vec<usize> = if pool.finish_order() {
        finished.into_inner().unwrap_or_else(|e| e.into_inner())
    } else {
        (0..count).collect()
    };
    order
        .into_iter()
        .map(|k| slots[k].take().unwrap_or_else(|| f(k)))
        .collect()
}

pub(super) fn kept(
    pool: Option<&dyn Pool>,
    threads: usize,
    count: usize,
    keep: &(dyn Fn(usize) -> bool + Sync),
) -> Vec<usize> {
    let Some(pool) = pool.filter(|_| threads > 1 && count > 1) else {
        return (0..count).filter(|&i| keep(i)).collect();
    };
    let chunk = count.div_ceil(threads * 16);
    let parts: Vec<Mutex<Vec<usize>>> = (0..count.div_ceil(chunk))
        .map(|_| Mutex::new(Vec::new()))
        .collect();
    pool.run(threads, parts.len(), &|c, _| {
        let found = (c * chunk..count.min((c + 1) * chunk)).filter(|&i| keep(i));
        *parts[c].lock().unwrap_or_else(|e| e.into_inner()) = found.collect();
    });
    parts
        .into_iter()
        .flat_map(|p| p.into_inner().unwrap_or_else(|e| e.into_inner()))
        .collect()
}

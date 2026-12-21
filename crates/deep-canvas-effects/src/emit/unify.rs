use crate::graph::{Sc, Ty};

pub(super) fn crate_unify(a: &Ty, b: &Ty) -> Ty {
    match (a, b) {
        (Ty::Int, Ty::Int) => Ty::I32,
        (Ty::Int, t) | (t, Ty::Int) => t.clone(),
        (Ty::V(sa, na), Ty::V(sb, nb)) => {
            let sc = if sa == sb { *sa } else { Sc::F32 };
            Ty::V(sc, (*na).max(*nb))
        }
        (t, _) => t.clone(),
    }
}

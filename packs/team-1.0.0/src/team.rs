#![cfg_attr(target_arch = "wasm32", no_std)]
#![allow(
    unexpected_cfgs,
    clippy::missing_safety_doc,
    clippy::neg_cmp_op_on_partial_ord
)]

#[cfg(target_arch = "wasm32")]
#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! {
    core::arch::wasm32::unreachable()
}

mod calls;
mod choice;
mod marks;
mod maths;
mod possession;
mod state;
mod table;

use maths::*;
use state::State;
use table::*;

#[inline(always)]
fn units(s: State, u: u32) -> Units {
    Units {
        at: u,
        count: 2 * s.rules().per_side(),
    }
}

#[export_name = "team.init"]
pub unsafe extern "C" fn init(s: u32, g: u32, rate: i32) -> i32 {
    let rules = Rules(g);
    if !rules.valid() || rate < 1 {
        return -1;
    }
    State(s).start(rules, rate);
    0
}

#[export_name = "team.shape"]
pub unsafe extern "C" fn shape(s: u32, side: i32, phase: i32, b: u32, out: u32) -> i32 {
    let rules = State(s).rules();
    let (half, ball, forward) = (rules.half(), l2(b), toward(side));
    let defends = phase != 0 && !cfg!(team_keeps_attack_homes);
    let mut i = 0;
    while i < rules.per_side() {
        let slot = rules.slot(i);
        let home = if defends { slot + 16 } else { slot };
        let mut axis = 0;
        while axis < 2 {
            let (at, edge, offset) = if axis == 0 {
                (0, half[0], ball[0])
            } else {
                (8, half[1], ball[1])
            };
            let t = lf(home + at) + lf(slot + 32 + at) * (forward * offset);
            let t = clamp(t, lf(slot + 48 + at), lf(slot + 64 + at));
            sf(out + 16 * i as u32 + at, forward * clamp(t, -edge, edge));
            axis += 1;
        }
        i += 1;
    }
    rules.per_side()
}

#[export_name = "team.mark"]
pub unsafe extern "C" fn mark(s: u32, u: u32, side: i32, b: u32, out: u32) -> i32 {
    let state = State(s);
    marks::mark(
        state.rules(),
        units(state, u),
        side,
        l2(b),
        state.work(),
        out,
    )
}

#[export_name = "team.choose"]
pub unsafe extern "C" fn choose(s: u32, u: u32, unit: i32, out: u32) -> i32 {
    choice::choose(State(s).rules(), units(State(s), u), unit, out)
}

#[export_name = "team.ball"]
pub unsafe extern "C" fn ball(s: u32, u: u32, b: u32, e: u32, k: i32) -> i32 {
    possession::settle(State(s), units(State(s), u), b, e, k)
}

#[export_name = "team.referee"]
pub unsafe extern "C" fn referee(s: u32, u: u32, b: u32, _e: u32, k: i32) -> i32 {
    calls::judge(State(s), units(State(s), u), b, k)
}

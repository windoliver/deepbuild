;; The logic guide's rolls for real-time play (deep_kinds search "shot spread"): each shot's
;; spread comes from hash(the seed init gets, the seat, the shot's number), never from the step's
;; seed, so the step a fire entry lands in can't change where a shot goes.
;; The item `shots` reads one control, fire: each entry is one shot by the seat its player names, 1
;; or 2; an entry from any other player is no shot. It writes `spread`, each seat's latest shot's
;; spread in milliradians from -60 to 60, and `shots`, each seat's shots so far.
;; Region map: reads fire at 0 (a u32 count, 4 zero bytes, then 16 entries of a u32 player, 4 zero
;; bytes and an f64), the step's seed at 264; writes spread at 512 (two i32s), shots at 520 (two
;; i32s). The seed init got is kept at 1024.
(module
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const 512))
  (func (export "init") (param $seed i64) (i64.store (i32.const 1024) (local.get $seed)))
  ;; splitmix64's finalizer
  (func $mix (param $x i64) (result i64)
    (local.set $x (i64.mul (i64.xor (local.get $x) (i64.shr_u (local.get $x) (i64.const 30))) (i64.const -4658895280553007687)))
    (local.set $x (i64.mul (i64.xor (local.get $x) (i64.shr_u (local.get $x) (i64.const 27))) (i64.const -7723592293110705685)))
    (i64.xor (local.get $x) (i64.shr_u (local.get $x) (i64.const 31))))
  ;; A shot's spread: keyed by the seed init got, the seat and the shot's number.
  (func $spread (param $seat i32) (param $shot i32) (result i32) (local $key i64)
    (local.set $key (i64.load (i32.const 1024)))
    (local.set $key (call $mix (i64.add (local.get $key) (i64.mul (i64.extend_i32_u (local.get $seat)) (i64.const -7046029254386353131)))))
    (local.set $key (call $mix (i64.add (local.get $key) (i64.mul (i64.extend_i32_u (local.get $shot)) (i64.const -7046029254386353131)))))
    (i32.sub (i32.wrap_i64 (i64.rem_u (local.get $key) (i64.const 121))) (i32.const 60)))
  (func (export "step") (param $k i64) (local $i i32) (local $n i32) (local $seat i32) (local $at i32)
    (local.set $n (i32.load (i32.const 0)))
    (block $done (loop $each
      (br_if $done (i32.ge_u (local.get $i) (local.get $n)))
      (local.set $seat (i32.load (i32.add (i32.const 8) (i32.mul (local.get $i) (i32.const 16)))))
      (if (i32.or (i32.eq (local.get $seat) (i32.const 1)) (i32.eq (local.get $seat) (i32.const 2)))
        (then
          (local.set $at (i32.shl (i32.sub (local.get $seat) (i32.const 1)) (i32.const 2)))
          (i32.store (i32.add (i32.const 520) (local.get $at)) (i32.add (i32.load (i32.add (i32.const 520) (local.get $at))) (i32.const 1)))
          (i32.store (i32.add (i32.const 512) (local.get $at))
            (call $spread (local.get $seat) (i32.load (i32.add (i32.const 520) (local.get $at)))))))
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br $each))))
)

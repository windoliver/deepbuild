(module
  (import "env" "__linear_memory" (memory 256 256))
  (import "lib:bt@1" "bt_init" (func $bt_init (param i32 i32 i32 i32) (result i32)))
  (import "lib:bt@1" "bt_step" (func $bt_step (param i32 i32 i32) (result i32)))
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const 65536))
  (global (export "assets_at") i32 (i32.const 4194304))
  (func (export "init") (param $seed i64)
    (i32.store (i32.const 65568) (call $bt_init (i32.const 8388608) (i32.const 4194308) (i32.const 8) (i32.const 60))))
  (func (export "step") (param $k64 i64) (local $k i32) (local $a i32) (local $j i32) (local $e i32) (local $ev i32) (local $m i32) (local $v i32) (local $b i32)
    (local.set $k (i32.wrap_i64 (local.get $k64)))
    (block $evdone (loop $evs
      (br_if $evdone (i32.ge_u (local.get $e) (i32.const 0)))
      (local.set $ev (i32.add (i32.const 1048704) (i32.mul (local.get $e) (i32.const 12))))
      (if (i32.eq (i32.load (local.get $ev)) (local.get $k)) (then
        (local.set $a (i32.const 0))
        (loop $each
          (i32.store (i32.add (i32.add (i32.const 2101248) (i32.mul (local.get $a) (i32.const 256))) (i32.shl (i32.load offset=4 (local.get $ev)) (i32.const 2))) (i32.load offset=8 (local.get $ev)))
          (local.set $a (i32.add (local.get $a) (i32.const 1)))
          (br_if $each (i32.lt_u (local.get $a) (i32.const 8))))))
      (local.set $e (i32.add (local.get $e) (i32.const 1)))
      (br $evs)))
    (local.set $a (i32.const 0))
    (loop $agents
      (local.set $b (i32.add (i32.const 2101248) (i32.mul (local.get $a) (i32.const 256))))
      (local.set $j (i32.const 0))
      (loop $leaves
        (local.set $m (i32.load (i32.add (i32.const 1048576) (i32.shl (local.get $j) (i32.const 2)))))
        (local.set $v (local.get $m))
        (if (i32.ge_u (local.get $m) (i32.const 4)) (then
          (local.set $v (i32.eqz (i32.rem_u (i32.add (local.get $k) (i32.const 1)) (local.get $m))))))
        (i32.store (i32.add (local.get $b) (i32.shl (i32.add (local.get $j) (i32.const 32)) (i32.const 2))) (local.get $v))
        (local.set $j (i32.add (local.get $j) (i32.const 1)))
        (br_if $leaves (i32.lt_u (local.get $j) (i32.const 32))))
      (local.set $a (i32.add (local.get $a) (i32.const 1)))
      (br_if $agents (i32.lt_u (local.get $a) (i32.const 8))))
    (drop (call $bt_step (i32.const 8388608) (i32.const 2101248) (i32.const 65536)))
    (local.set $a (i32.const 0))
    (loop $copy
      (i32.store (i32.add (i32.const 65576) (i32.shl (local.get $a) (i32.const 2))) (i32.load (i32.add (i32.const 8388900) (i32.mul (local.get $a) (i32.const 2064)))))
      (local.set $a (i32.add (local.get $a) (i32.const 1)))
      (br_if $copy (i32.lt_u (local.get $a) (i32.const 8)))))
  (data (i32.const 1048576) "\01\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00"))
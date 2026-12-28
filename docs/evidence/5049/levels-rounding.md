fx.levels@1's pixels moved by rounding when #205 (fc44f6d68, PR #4256) rewrote its graph from three spline@1 steps to the clamp and mix steps its WGSL-subset twin lowers to (#205 criterion 1).

Read on d80cb4477 (main), macOS, Apple silicon. A scratch example, not committed, drew fx@1's fx.levels@1 from packs/fx-1.0.0/pack.json at 1de3a63d1 (before #205) and as it is now, through tests/acceptance/3799/draws.rs, over #3799's 17 param sets:

```
set 0: old graph matches base true, new graph matches base false, 229/256 px differ, max |d| 3.166496753692627e-8, max f32 ulps 1; {"in_black":0.1,"in_white":0.9,"out_black":0.0,"out_white":1.0}
set 1: old graph matches base true, new graph matches base false, 18/256 px differ, max |d| 6.745040082023479e-9, max f32 ulps 1; {"in_black":0.9718406200408936,"in_white":0.9891090393066406,"out_black":0.6191521883010864,"out_white":0.4651096761226654}
set 2: old graph matches base true, new graph matches base false, 193/256 px differ, max |d| 8.179966926036286e-9, max f32 ulps 1; {"in_black":0.5882391929626465,"in_white":0.9306398630142212,"out_black":0.29766523838043213,"out_white":0.46978044509887695}
set 3: old graph matches base true, new graph matches base false, 229/256 px differ, max |d| 5.7412297138625945e-9, max f32 ulps 1; {"in_black":0.14521825313568115,"in_white":0.9521371722221375,"out_black":0.4848053455352783,"out_white":0.7027627825737}
set 4: old graph matches base true, new graph matches base false, 176/256 px differ, max |d| 6.177820477404339e-10, max f32 ulps 1; {"in_black":0.6306954622268677,"in_white":0.9873307347297668,"out_black":0.3714549243450165,"out_white":0.3853432834148407}
set 5: old graph matches base true, new graph matches base false, 229/256 px differ, max |d| 1.0552526019669273e-8, max f32 ulps 1; {"in_black":0.029445024207234383,"in_white":0.04740555211901665,"out_black":0.7490909099578857,"out_white":0.29169487953186035}
set 6: old graph matches base true, new graph matches base false, 229/256 px differ, max |d| 1.804529525806231e-9, max f32 ulps 1; {"in_black":0.04668460041284561,"in_white":0.40256330370903015,"out_black":0.8294380307197571,"out_white":0.7477348446846008}
set 7: old graph matches base true, new graph matches base false, 227/256 px differ, max |d| 2.5465708430871814e-9, max f32 ulps 1; {"in_black":0.2939286530017853,"in_white":0.3733986020088196,"out_black":0.6976414322853088,"out_white":0.16768035292625427}
set 8: old graph matches base true, new graph matches base false, 216/256 px differ, max |d| 8.36723401675954e-9, max f32 ulps 1; {"in_black":0.4436996579170227,"in_white":0.7578425407409668,"out_black":0.3939611613750458,"out_white":0.646405816078186}
set 9: old graph matches base true, new graph matches base false, 227/256 px differ, max |d| 6.617781878048845e-10, max f32 ulps 1; {"in_black":0.3122119903564453,"in_white":0.9490828514099121,"out_black":0.37433335185050964,"out_white":0.31781676411628723}
set 10: old graph matches base true, new graph matches base false, 229/256 px differ, max |d| 2.3265499859981276e-8, max f32 ulps 1; {"in_black":0.15084296464920044,"in_white":0.2559521496295929,"out_black":0.20262262225151062,"out_white":0.9258856177330017}
set 11: old graph matches base true, new graph matches base false, 226/256 px differ, max |d| 9.571756720561098e-10, max f32 ulps 1; {"in_black":0.3389933705329895,"in_white":0.36947599053382874,"out_black":0.7222022414207458,"out_white":0.7727388739585876}
set 12: old graph matches base true, new graph matches base false, 226/256 px differ, max |d| 7.7537618548007e-9, max f32 ulps 1; {"in_black":0.32955923676490784,"in_white":0.8011413812637329,"out_black":0.15162289142608643,"out_white":0.830881655216217}
set 13: old graph matches base true, new graph matches base false, 148/256 px differ, max |d| 3.1533531341665366e-10, max f32 ulps 0; {"in_black":0.7233662009239197,"in_white":0.9098441004753113,"out_black":0.7279627919197083,"out_white":0.7046103477478027}
set 14: old graph matches base true, new graph matches base false, 30/256 px differ, max |d| 9.621601293474669e-10, max f32 ulps 0; {"in_black":0.9564908742904663,"in_white":0.9675807356834412,"out_black":0.8541550040245056,"out_white":0.9185604453086853}
set 15: old graph matches base true, new graph matches base false, 228/256 px differ, max |d| 4.7599542085663415e-9, max f32 ulps 1; {"in_black":0.2819841206073761,"in_white":0.474147230386734,"out_black":0.6222440004348755,"out_white":0.7278138995170593}
set 16: old graph matches base true, new graph matches base false, 229/256 px differ, max |d| 5.969390315385681e-9, max f32 ulps 1; {"in_black":0.08202624320983887,"in_white":0.6708938479423523,"out_black":0.04877451807260513,"out_white":0.3743807375431061}
all 17 sets: 3289 px differ, worst |d| 3.166496753692627e-8, worst f32 ulps 1
```

The old graph still gives tests/acceptance/3799/base-pixels.json's pixels on today's interpreter, so the interpreter didn't move. The new graph differs by at most 3.2e-8, one f32 ulp. spline@1 evaluates a table rounded to f32; clamp then mix evaluate in f64, so no reordering of the new steps restores the old bits.

acceptance_3799_pixels on d80cb4477:

```
fx.levels@1 set 0 ({"in_black":0.1,"in_white":0.9,"out_black":0.0,"out_white":1.0}) differs from the base's pixels over the 256 pixels the base gave finite
test ac3_302154ad_every_fx_operator_gives_the_base_pixels_bit_for_bit_where_finite_at_its_defaults_and_16_seeded_sets ... FAILED
test result: FAILED. 0 passed; 1 failed; 0 ignored; 0 measured; 0 filtered out; finished in 1.37s
```

## Pictures

Drawn at 1471ad13c by the CPU reference interpreter, with the pre-#205 graph (1de3a63d1) as before and this branch's graph as after. Shown premultiplied over black, at 8 bits. A scratch example drew them; it isn't committed.

- [levels-3799-sets-before-after.png](https://github.com/windoliver/deepbuild/blob/218b175a7fa67ebbbf72561d29d63b3a54706a4c/docs/evidence/5049/levels-3799-sets-before-after.png?raw=true): #3799's 17 parameter sets on its 16×16 seeded image, the pixels the acceptance test checks. Before matches base-pixels.json in 17 of 17 sets and after in 0 of 17. 3,289 of 4,352 pixels differ in float bits, by at most one f32 ulp, and 0 differ at 8 bits.
- [levels-ramp-before-after.png](https://github.com/windoliver/deepbuild/blob/218b175a7fa67ebbbf72561d29d63b3a54706a4c/docs/evidence/5049/levels-ramp-before-after.png?raw=true): a 256×48 colour ramp through sets 0, 5, 10 and 16. 7 of 49,152 pixels differ at 8 bits, each by one 8-bit step, where a value sits on a rounding edge. The other pixels look the same.

[redraft-a-generator.txt](redraft-a-generator.txt) is redraft A's generator run again in full. It prints all 70 operator lines, and the record it writes is byte-identical to the committed one.

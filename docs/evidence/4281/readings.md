# #4281 readings on the reference Windows machine

Windows 11 Pro, AMD64, NVIDIA RTX Spark N1X, one 60 Hz display, December 3, 2026, one reading each, the machine
otherwise in use (other sessions building).

## Who wakes in a still window

`tests/acceptance/4281/still.test.ts`, the probe's window held still 10 s on the change: 0 frames drawn. One thread
woke 1,095 times; every other thread at most 4. Read with `redraft-ac1/wakes.ps1` over 5 s on the same window:

| Thread | Wakes in 5 s |
|---|---|
| `main` | 0 |
| `VSyncProvider` | 0 |
| `DManip Delegate Thread` | 0 |
| unnamed, started in `nvwgf2umax.dll` + 0xe5a850 | 346 |

The unnamed thread is NVIDIA's Direct3D 11 user-mode driver's. A program that only creates a hardware
`ID3D11Device` (`D3D11CreateDevice`, `D3D_DRIVER_TYPE_HARDWARE`, `BGRA_SUPPORT`) and sleeps, with no window, swap
chain or frame, has the same thread at the same start address, waking 326 times in 5 s.
`D3D11_CREATE_DEVICE_PREVENT_INTERNAL_THREADING_OPTIMIZATIONS` doesn't remove it.

At the base, the blind job's reading of the same probe (`BASE-FAILURE.txt`) had three threads at 1,126, 1,081 and 983
wakes in 10 s: the VSync thread, the window's thread it invalidated at each refresh, and this driver thread.

## The app, before and after

`app-before.png` (the base) and `app-after.png` (the change): the real `deep-app` in a home of its own, on its setup
screen. They draw the same. Threads waking more than 5 times in 5 s: before 1,025, 700, 662, 260, 181, 17 and 10; after
670, 189, 142, 107, 77, 57 and 10. The setup screen isn't a still window, so these aren't AC1's reading.

## What quiets the driver thread

The same device-only program, each variant once, threads waking more than 5 times in 5 s:

| Device | Wakes |
|---|---|
| `BGRA_SUPPORT` | 330 |
| with `SINGLETHREADED` | 342 |
| with `PREVENT_INTERNAL_THREADING_OPTIMIZATIONS` | 341 |
| with both | 344 |
| created, then released | none |

Only releasing the device stops it. A shown window can't release its device: DirectComposition's visual holds the
swap chain, and the swap chain holds the device. Rebuilding the renderer for each asked frame would miss the refresh
that AC1 asks a frame within.

## The owner's ruling, December 3, 2026

On the two disputes in #4709, the owner ruled against the tests and closed #4281 on this change.

- AC1's wake count (`still.test.ts`, and `redraft-ac1` by the same rule): the only thread waking at the bound is the
  driver's, above, which no program holding a Direct3D 11 device on this driver avoids. Every thread of the frame path
  wakes 0 times.
- AC4's planted twins (`painted.test.ts`'s `validated_after_paint`, `redraft-ac4`'s `plant_validates_after_paint`): after
  a frame that leaves demand, GPUI's `Window` requests the next frame again, so a trailing `ValidateRect` loses no frame
  for either check to catch. Both main tests pass.

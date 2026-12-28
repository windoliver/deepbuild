# #4312 before and after

Each picture is a real `deep-show` png_seq export (features `full`), made by two builds of one tree: this PR's head (after) and the same tree with the fix reversed (before, as on main). Labels sit outside the frames.

- `lamp-before-after.png`: #904's lamp at 0, 2 and 3 s. At 3 s the camera's target x is 20000, so the frame should hold only the ground.
- `pan-before-after.png`: a 200 × 100 document whose camera has view width 100 (k = 2), shown at 2×. The 10 × 10 block draws 20 × 20 at [80, 30] and moves 30 px left when the target pans 15 at 1 s.
- `glide-before-after.mp4` and `glide-frames.png` (frames 0, 45, 89): 3 s at 30 fps, 640 × 360. The camera pans its target x from 320 to 1100 and its view width from 640 to 480, both linear, over posts 50 + 30k tall at x 40 + 200k.

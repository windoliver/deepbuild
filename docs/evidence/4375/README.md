# #4375 before and after

Each picture is the real `deep-app` window on a Mac17,10 in light mode, launched with an empty temporary HOME and captured with `screencapture -l` by its window number, then converted to sRGB with `sips`. Two debug builds made them: main at 2d3d772a4 (before) and this PR's head (after). Labels sit outside the frames.

- `title-bar-before-after.png`: the top 200 rows of each window. Before, gpui-component's `TitleBar` draws a vertical gradient from #FAFAFA to #F8F8F8. After, deep-app's own title bar fills the look's `raised` role, #F5F5F6, the color the bar already took in dark mode. Height, traffic lights and the mark's place and size are unchanged: only the bar's rows (0 to 67 at 2×) differ, and the mark's dark pixels cover the same box.
- `window-before.png`, `window-after.png`: the whole windows. Below the bar, they are the same.

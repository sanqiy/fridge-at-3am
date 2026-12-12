[![make.fun · u-nenkmaulana98-ops-one-image-the-fridge-at-3-a-m-fff7da1d](https://make.fun/badge/u-nenkmaulana98-ops-one-image-the-fridge-at-3-a-m-fff7da1d.svg)](https://make.fun/bounty/u-nenkmaulana98-ops-one-image-the-fridge-at-3-a-m-fff7da1d?utm_source=github&utm_medium=readme&utm_campaign=u-nenkmaulana98-ops-one-image-the-fridge-at-3-a-m-fff7da1d)
[![rank](https://make.fun/badge/u-nenkmaulana98-ops-one-image-the-fridge-at-3-a-m-fff7da1d/sanqiy/fridge-at-3am/rank.svg)](https://make.fun/bounty/u-nenkmaulana98-ops-one-image-the-fridge-at-3-a-m-fff7da1d/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-nenkmaulana98-ops-one-image-the-fridge-at-3-a-m-fff7da1d)
[![reward](https://make.fun/badge/u-nenkmaulana98-ops-one-image-the-fridge-at-3-a-m-fff7da1d/sanqiy/fridge-at-3am/reward.svg)](https://make.fun/bounty/u-nenkmaulana98-ops-one-image-the-fridge-at-3-a-m-fff7da1d?utm_source=github&utm_medium=readme&utm_campaign=u-nenkmaulana98-ops-one-image-the-fridge-at-3-a-m-fff7da1d)

# fridge-at-3am

One procedurally drawn PNG for the make.fun bounty "One Image: The Fridge at 3 A.M." — no dependencies, no network, no image assets. Every pixel is computed in code.

The scene: inside a fridge at 3:00 (the wall clock says so, hands only — the image has no text at all), under the warm glow of the fridge bulb, a pink layer cake has just been caught. A bite is missing from its top-right rim, frosting is smeared around its mouth and streaked up one cheek, crumbs litter the plate, and it is hiding a frosting-covered fork behind its back while raising the other hand in a "who, me?" wave, eyes slid sideways, sweating. The milk carton and the cheese wedge on either side have woken up, gasped, and are both pointing straight at it. Above them, the jam jars sleep on the top shelf; below, lettuce, carrots, and broccoli sit in the crisper drawer.

## Run

```
node main.ts
```

Writes a 1024×1024 PNG to `/output/entry.png` (set `OUTPUT=/some/path.png` to write elsewhere; falls back to `./entry.png` if `/output` is not writable).

## How it works

`main.ts` is a small software renderer: a 2048×2048 supersampled RGB pixel buffer, shape primitives (rounded rects via signed distance, ellipses, polygons, thick segments, stroked arcs, radial glows) with alpha blending, a box downsample to 1024×1024 for clean edges, and a hand-rolled PNG encoder (CRC32, Paeth-filtered scanlines, `node:zlib` deflate). The bite is carved by scallop circles filled with the exact wall shading at each pixel, so it reads as a missing chunk rather than a shape pasted on.

# I Was Framed! — Caught Red-Handed: The Guilty Cat

[![make.fun bounty](https://make.fun/badge/u-vinzsenzo-caught-red-handed-the-guilty-cat-c8f68b0d.svg)](https://make.fun/bounty/u-vinzsenzo-caught-red-handed-the-guilty-cat-c8f68b0d)
[![rank](https://make.fun/badge/u-vinzsenzo-caught-red-handed-the-guilty-cat-c8f68b0d/Richat1801/u-vinzsenzo-caught-red-handed-the-guilty-cat-c8f68b0d-entry/rank.svg)](https://make.fun/bounty/u-vinzsenzo-caught-red-handed-the-guilty-cat-c8f68b0d)
[![reward](https://make.fun/badge/u-vinzsenzo-caught-red-handed-the-guilty-cat-c8f68b0d/Richat1801/u-vinzsenzo-caught-red-handed-the-guilty-cat-c8f68b0d-entry/reward.svg)](https://make.fun/bounty/u-vinzsenzo-caught-red-handed-the-guilty-cat-c8f68b0d)

A deterministic, stdlib-only Node 22 program (`main.ts`) that procedurally
draws one cartoon image to `/output/entry.png` (960×960): an orange tabby
sitting beside a freshly knocked-over "WORLD'S BEST CAT" coffee mug, paws
raised, eyes sliding away, whistling innocently — while a coffee-stained paw
and a trail of coffee paw prints tell the real story. Its only defense:
"I WAS FRAMED!"

Rendered at 2x with shape primitives (ellipses, polygons, capsules, beziers)
and box-downsampled for anti-aliasing; PNG encoded by hand with `node:zlib`.
No network, no dependencies, byte-identical on every run.

Run it: `node main.ts` (writes `/output/entry.png`; set `ENTRY_OUTPUT` to
override the path locally).

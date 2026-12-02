# Validation — December 1, 2026

## Completed

- Sixteen tests pass with `npm test`. Eleven cover configuration, placement, seeds, and loop behavior, including a placed Stir preset. Five cover GIF color precision, gradient dithering, isolated particle highlights, frame-order stability, and transparency.
- `npm run build`: TypeScript, Vite studio build, standalone ES module, and declaration generation pass.
- Actual GPU framebuffer checks pass for all five formations: visible output, animated output, and three seamless two-second Loop cycles. Mean byte differences at the repeat boundary were 0 for rings/vortex/cloud, 0.00003 for waves, and 0.00007 for ribbons on a 0–255 channel scale.
- Flow remains visible after 60 simulated seconds at maximum turbulence/swirl and zero shape hold. Same-seed restarts produce identical initial framebuffers on the tested device.
- Transparent framebuffer, live color changes, maximum density, and supported parameter extrema pass without WebGL errors.
- Pause/restart behavior, offscreen pause/resume, repeated mount/destroy, reduced-motion startup/explicit play, missing float-render-target fallback, and unavailable WebGL handling pass in the browser harness.
- The self-contained production module renders independently. The standalone HTML example was checked for color updates, mode changes, transparency over a page gradient, destruction, and remounting.
- Editor interactions checked: formation/preset selection, Flow/Loop switching and conditional controls, randomization, named local save/load, JSON download and reimport through the file chooser, export dialog, pointer options, and responsive controls.
- At a 390 × 844 CSS-pixel viewport, the studio and controls render without horizontal overflow. Desktop preview was 1280 × 720.
- The in-app browser showed only artwork in fullscreen. Clicking the canvas restored the editor. The gradient controls and GIF export dialog fit a 390-pixel viewport.
- GPU comparisons verified both gradient types, linear rotation, independent dithering and stationary grain, and restoration after transparency. Raw export frames matched the live textured Loop at its start, midpoint, and wrap.
- The built studio exported a textured Nebula GIF (24 frames at 12 fps) and transparent Tidal GIF (40 frames at 20 fps). FFmpeg decoded both 320 × 174 files. Each had exactly 2 seconds of frames, an infinite repeat count, and a last-to-first frame difference within its ordinary adjacent-frame range. Export cancellation also passed.
- In the in-app browser, framebuffer comparisons isolated the background from the dots. The third mesh color, formation responses, pause, zero influence, and repeat boundaries passed. Applying a pointer force to Flow particles changed the background at the same simulation time and seed. The standalone module also rendered the moving mesh.
- Tidal with a wave-driven mesh and Orbit with a spinning linear gradient each exported as 480 × 261 GIFs with 80 frames, a four-second duration, and infinite repetition. For both files the last-to-first change fell within the range measured between consecutive frames.
- The same four-second Tidal mesh was exported again with full-precision palette training and fixed spatial color dithering. Compared with the original WebGL capture, average background color error across 8 × 8 patches on the first frame fell from 1.71 to 0.25 on the 0–255 RGB scale. The original and smoother GIFs were 3.05 MB and 5.72 MB respectively.
- With the extra ripples switched off, the four-second Tidal mesh with Follow formation exported byte-for-byte identically to the earlier reference GIF. Both 80-frame files had SHA-256 `41638acb63b047cd9a1914acd1e3ad3f1c39cff13426c4dd0054215fde5e814c`.
- With Follow formation and Ripples enabled, rotating a tilted ring’s projected long axis from horizontal to vertical also rotated the direction of greatest wave travel. GPU comparisons verified that a single-color mesh stays uniform, a multicolor mesh keeps intermediate shades, and the combined motion responds to both the wave sheet and the radial pulse.
- In the Chrome and in-app browser GPU checks, the source repeated a green, blue, red, green sequence. At a distance equal to 7% of the canvas height, the same colors arrived an average of 160 ms later on a linear Loop gradient, 156 ms on radial, and 129 ms on mesh. The radial Flow test measured a 384 ms delay and verified the three-color wrap.
- Over a quarter second, a crest on the test ring advanced 29 pixels at low swirl and 97 at high swirl, then 31 as the same ring slowed into its turn. A pointer impulse in Flow reached the inner test region by 0.5 seconds and the outer region by 1 second. A stationary group emitted no moving waves.
- The live and exported frames matched at the start, midpoint, and repeat of a positioned Loop with the combined effect. The six-petal preset also exported as a 480 × 261 GIF with 100 frames over five seconds.
- In the built editor, dragging a six-petal composition changed its horizontal and vertical position from 62% / 56% to 44% / 66%. After recentering, Shift+Right and Down moved it to 55% / 51%.

## Mesh stirring

- With **Stir → Ripples** enabled, opposing particle sweeps pulled two passing bands in opposite directions while distant bands followed their original paths. The combined Vortex matched the live Loop preview at the start, midpoint, and repeat. WebKit exported a three-second, 36-frame GIF whose last-to-first color change fell within the range of adjacent frames.
- The [eight-second comparison](https://github.com/joelhoke/particle-flow/releases/download/particle-studies-1/vortex-ripples-and-stir.mp4) shows the recorded Vortex seed 3157112742 with 32,768 particles. Both sides use a synchronized Flow clock, centered framing, the cyan particle palette, and 75% influence. In the opening frame, purple follows the descending arm on the left of the Stir composition and teal rises on its right.
- In the controlled 320 × 240 mesh test, two equal-speed paths displaced the original color boundary 83 pixels in opposite directions. The mean local RGB change on a 0–255 scale fell from 21.69 to 6.15 half a second after motion stopped. The field settled by 1.25 seconds. Distant sample regions and the zero-influence rendering matched the original mesh.
- The browser checks also cover real pointer-driven Flow paths, wider folds at higher influence, respawn jumps, and repositioning a paused formation. A separately loaded production embed rendered Stir. Loop rendered on the simulated no-float-render-target device.
- A positioned Vortex matched the Loop preview at the start, midpoint, and repeat. With particle pixels excluded, the mean RGB change across the wrap and between neighboring frames was 0.18 on a 0–255 scale. Seeking to the first frame after rendering later frames reproduced it exactly.
- Local Chrome and WebKit both imported the Vortex, moved it, saved and reloaded a named preset, and exported settings and a 320 × 220 GIF with 24 frames over two seconds. In Chrome, the largest frame-average RGB error after GIF palette encoding was 1.43 levels. The last-to-first step fell within the ordinary range of consecutive frames.

## Performance

The recorded Vortex with Stir at 75% influence ran at 60 fps in each of six consecutive one-second samples. This measurement used the production editor in local Chrome on an Apple M5, 32,768 Flow particles, a 1064 × 587 CSS-pixel preview, and a pixel ratio of 2.

Measured in the available local Codex in-app browser: default Flow, 32,768 particles, approximately 874 × 475 content CSS pixels, rendering pixel ratio 2. Seven one-second samples were **60, 60, 60, 60, 60, 60, 60 fps** (60.0 average). This is a single local machine measurement, not a guarantee for other GPUs, canvas sizes, or devices. Echo · light reduces density to 8,192; Loop avoids simulation passes.

## Limits

- The complete GPU verification suite passed in the in-app browser. Desktop Chrome also passed the gradient and capture comparisons. Full Safari compatibility remains unverified.
- Reduced motion and graphics capability failures were simulated inside the dedicated test page. They validate application behavior, not a physical unsupported device.
- Flow trajectories are not guaranteed to be bit-identical across GPUs. Loop continuity assumes unchanged settings.
- The build reports the expected large-chunk advisory for bundled Three.js and the editor. The independent renderer intentionally bundles its dependencies for simple embedding.

## Checking backgrounds and GIF capture

Use **Run verification** at `/tests/browser.html` on the dev server to check linear and radial gradient colors and direction, static grain and dithering, and restoration of the fill after toggling transparency. The harness also compares unencoded GIF capture frames with the live Loop preview at the start, midpoint, and wrap, and checks that the export omits a duplicate endpoint.

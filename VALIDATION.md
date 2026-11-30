# Validation — November 30, 2026

## Completed

- Eight tests pass with `npm test`, covering configuration round trips (including gradients and texture), defaults for older presets, rejection of invalid inputs, seed determinism and density prefixes, preservation during randomization, periodic phase/derivative continuity, and immutable defaults.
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

## Performance

Measured in the available local Codex in-app browser: default Flow, 32,768 particles, approximately 874 × 475 content CSS pixels, rendering pixel ratio 2. Seven one-second samples were **60, 60, 60, 60, 60, 60, 60 fps** (60.0 average). This is a single local machine measurement, not a guarantee for other GPUs, canvas sizes, or devices. Echo · light reduces density to 8,192; Loop avoids simulation passes.

## Limits

- The complete GPU verification suite passed in the in-app browser. Desktop Chrome also passed the gradient and capture comparisons. Full Safari compatibility remains unverified.
- Reduced motion and graphics capability failures were simulated inside the dedicated test page. They validate application behavior, not a physical unsupported device.
- Flow trajectories are not guaranteed to be bit-identical across GPUs. Loop continuity assumes unchanged settings.
- The build reports the expected large-chunk advisory for bundled Three.js and the editor. The independent renderer intentionally bundles its dependencies for simple embedding.

## Checking backgrounds and GIF capture

Use **Run verification** at `/tests/browser.html` on the dev server to check linear and radial gradient colors and direction, static grain and dithering, and restoration of the fill after toggling transparency. The harness also compares unencoded GIF capture frames with the live Loop preview at the start, midpoint, and wrap, and checks that the export omits a duplicate endpoint.

# Particle Flow

A local generative particle studio with five formation families, freely evolving GPU simulation, seamless procedural loops, and a standalone renderer for any website. Inspired by the atmosphere of TRM’s hero; all artwork is generated independently in real time.

## Run locally

Requires a modern Node.js release compatible with Vite 7 (Node 22.12+ recommended).

```sh
npm install
npm run dev
```

Open the Local URL printed by Vite, normally `http://127.0.0.1:5173/`.

```sh
npm test       # Configuration, seeds, and loop-phase tests
npm run build # Type check, studio, bundled renderer, and declarations
npm run preview
```

The build produces the studio in `dist/` and the independent renderer in `dist/embed/particle-flow.js`. Open `/embed-example.html` in either the dev or preview server to exercise the built module without the editor. Build first so that the module exists. No hosting or account setup is needed.

## Explore

Import [ScatterTrip](public/presets/scattertrip.json) to open the 47,104-particle cloud with Stir and Ripples. For the slow Flow preview, set **Speed** to **0.05**. The [example renders](https://github.com/joelhoke/particle-flow/releases/tag/particle-studies-1) include an eight-second Flow MP4, a seamless Loop MP4, and a seamless GIF, each under 15 MB.

Pick a starting preset, then use **Look**, **Shape**, **Motion**, and **View**. **Hide controls** collapses the inspector. **Expand preview** shows the artwork alone. Press Escape or click the artwork to return. Pause freezes time. Restart recreates the initial state and preserves your playback setting.

Under **Look → Background fill**, choose a solid color, a two-color linear or radial gradient, or a **Mesh gradient** with three editable colors. **Angle** sets the starting direction of a linear gradient. Under **Texture**, **Dither gradient** softens color bands and **Grain** adds stationary texture. **Transparent background** reveals the host page and retains your fill settings.

Select **Mesh gradient** on **Tidal** to see its colors bend with the wave sheet. Under **Gradient motion**, **Follow formation** adapts the gradient to the particle family. Turn on **Ripples** to send the three gradient colors outward in sequence. The center emits **Background → End color → Accent color**, blends back to **Background**, and repeats. Near the particles, each wave takes on the formation’s proportions. Farther out it grows rounder and fades into the underlying gradient. Faster-moving particles send the colors outward faster. The standalone **Ripples** motion uses circular waves. Linear and radial fills also offer the third color when ripples are active. **Particle influence** controls the strength of the effect.

For a mesh that folds as particles pass through it, select **Mesh gradient → Gradient motion → Stir**. Turn on **Ripples** under Stir to send the three colors outward from the formation’s center. A passing arm bends each band along its path. Higher **Particle influence** lets each arm pull color farther and across a wider area. Each fold eases back over about a second. **Move** carries the stirring to the new position. In an embed, use `{ backgroundMode: 'mesh', backgroundMotion: 'stir', backgroundRipples: true }` for the combined effect. Try it by importing [vortex-stir.json](public/presets/vortex-stir.json) and turning on **Ripples**.

Enable **Move** beside **Flow / Loop** and drag the preview to place the formation. Arrow keys nudge it by 1% of the canvas, and Shift with an arrow moves it by 5%. **Recenter** brings it back to the middle. Placement works while paused, and saved presets, website embeds, and GIFs retain it. In an embed, `effect.update({ positionX: 0.2, positionY: -0.1 })` moves the formation 20% of the viewport width right and 10% of its height up from center.

To try a six-petal example, use **Import** and choose [petal-ripples.json](public/presets/petal-ripples.json). Toggle **Ripples** to compare the original motion with a pulse shaped by the petals, then drag the formation to move its source.

The renderer samples particle positions on the GPU. In Flow it reads the live simulation, including movement caused by pointer forces. In Loop it samples the same seeded paths at the same phase as the visible dots. Saved presets, JSON, website embeds, and GIFs use the same gradient settings. Older presets keep their original fill and open with gradient motion off.

- **Flow** integrates position and velocity on the GPU at a fixed 1/60 simulation-second step. Time-based noise, swirl, shape attraction, and optional pointer forces influence motion. Lifetimes and distance bounds respawn particles so the system cannot drift indefinitely.
- **Loop** calculates positions directly from a periodic phase. Duration determines the period; Flow speed and pointer forces are not used. Every family has a periodic interpretation. Seamlessness requires unchanged settings and camera during a cycle; this is not a recording of a Flow simulation.
- **Shape hold** preserves the base formation at high values and allows more organic deformation at low values. Noise scale changes the spatial frequency: low means broad currents; high means fine variation.
- **Explore a variation** changes seed, formation, and structural/motion settings. It preserves palette, background, particle count, appearance, camera, mode, duration, and pointer preference.
- Named presets live in this browser’s local storage. Export JSON for a portable backup. Presets save configuration and initial seed, not the current state of a running simulation. A seed reproduces initial conditions; GPU floating-point differences can change later Flow trajectories between devices.

## Export a seamless GIF

Open **Export effect → Seamless GIF**. Choose a **Long edge** of 320, 480, or 640 pixels, a **Frame rate** of 12, 20, or 25 fps, and a **Duration** of 2–60 seconds. Select **Create GIF**, then **Download GIF**. The animation keeps the preview’s aspect ratio and repeats indefinitely.

Flow compositions export as their periodic Loop interpretation. Switch to **Loop** to preview the movement. The GIF uses the current seed, particle colors, and background settings, including gradient, texture, and transparency. The exporter builds a shared palette of up to 256 colors from several phases of the original animation. Fine, fixed-position color dithering smooths transitions between palette shades automatically. The **Grain** control is independent, so you can leave it at zero for a clean gradient.

## Embed in any website

Open **Export effect → Website embed & settings** to download the renderer, settings JSON, and HTML example. Place all three in the same directory and serve them over HTTP. Distribute `THIRD-PARTY-NOTICES.txt` with the module. The renderer bundles Three.js and its shaders.

```html
<div id="particles" style="width:100%;height:500px"></div>
<script type="module">
  import { createParticleFlow } from './particle-flow.js';
  const response = await fetch('./particle-flow.json');
  const config = await response.json();
  const effect = createParticleFlow(document.querySelector('#particles'), config);
  // Switch to a particle-driven mesh with a warm third color.
  // effect.update({ backgroundMode: 'mesh', backgroundMotion: 'formation',
  //   backgroundAccent: '#866347', backgroundInfluence: 0.75, transparent: false });
  // Later, update just the values you need:
  effect.update({ colorA: '#ffffff', transparent: true });
  // effect.pause(); effect.play(); effect.restart();
  // effect.destroy(); // On unmount or navigation.
</script>
```

`createParticleFlow(container, config?)` validates a partial configuration against defaults and returns:

| Method | Behavior |
| --- | --- |
| `update(patch)` | Validate and merge settings. Count, seed, formation, and mode changes restart the particle state; other edits apply live. |
| `play()` / `pause()` | Set playback intention. Explicit play overrides reduced-motion startup. Hidden/offscreen scenes still suspend rendering. |
| `restart()` | Reset time and particles from the seed, preserving play/pause state. |
| `getConfig()` | Return a detached copy of the effective versioned configuration. |
| `getStats()` | Return FPS, simulation time, running state, mode, count, and simulation capability. |
| `destroy()` | Remove the canvas and listeners; dispose shaders, textures, geometry, render targets, and renderer. Safe to call twice. |

Listen on the container for `particleflow:stats` (about once per second and on state changes) or `particleflow:warning` (a human-readable message in `event.detail`). The renderer never modifies container styles; give it a real width and height. It manages the canvas’s dimensions and uses `ResizeObserver` and `IntersectionObserver`. Pointer events are scoped to its canvas. `transparent: true` exposes the host page’s background.

WebGL 2 is required. Flow additionally requires float render targets. If these are unavailable, Flow falls back to Loop with a warning. If WebGL cannot initialize at all, creation throws an actionable error; the playground displays it. Graphics-context loss suspends rendering, with an automatic rebuild on restoration. Initially reduced-motion users see a still frame and can choose Play.

## Small changes you can make

| Location | Current setting / units | Effect and dependencies |
| --- | --- | --- |
| `src/engine/config.ts` → `DEFAULT_CONFIG.count` | 32,768 particles | Fewer particles reduce GPU work. 2,048–65,536 is a chosen studio range, not a universal GPU limit. Change `ranges.count` too if extending the supported contract. |
| `src/engine/config.ts` → default `size` | 2.1 reference-camera pixels | Larger values make bigger dots and increase overdraw. The renderer applies perspective, pixel ratio, and glow expansion; the shader caps physical point size at 32 px. |
| `src/engine/config.ts` → default colors | `#c8fff1`, `#61d8de`, `#496ccb`; background `#080f36` | Six-digit hex only. Presets can override these colors; changing the default changes Echo and defaults inherited by other presets. |
| `src/engine/config.ts` → `duration` | 12 seconds, supported range 2–60 | Longer means slower Loop repetition. Only meaningful in Loop mode. |
| `src/engine/config.ts` → `shapeHold` | 0.85, range 0–1 | Higher means more structure; lower allows more wandering/deformation. |
| `src/presets.ts` | Six named presets | Change preset colors, motion settings, names, or descriptions. Echo · light uses 8,192 particles. Saved browser presets retain their original values. |
| `src/style.css` | Studio colors, spacing, typography, breakpoints | Controls the editor only; it has no effect on the exported renderer. |

For example, change default `count` from `32768` to `16384` for a lighter opening scene. Echo · light remains at `8192` because it explicitly overrides the default. Reload the studio to reset in-memory settings, and rebuild before exporting a revised renderer. Saved JSON is explicit configuration and will override future defaults when reimported.

The renderer lifecycle is in `src/engine/index.ts`; formation equations and GPU passes are in `src/engine/shaders.ts`. A new formation crosses the config type, shader, editor controls, presets, and loop tests. Changes to configuration meaning require version/migration planning. Shader changes and simulation bounds deserve GPU verification, not just type checking.

The editor uses optional Google Fonts with local sans-serif fallbacks. The exported effect has no remote requests. Third-party licenses are in `public/THIRD-PARTY-NOTICES.txt`; the imported noise source retains attribution.

## Verification

Run `npm run build`, then open `/tests/browser.html` on the dev server and select **Run verification**. This browser-only harness exercises actual framebuffers, configuration extrema, lifecycle, and failure branches; it is not included in the production studio. **Measure performance** samples the default effect for eight seconds. Keep the test page visible.

See `VALIDATION.md` for the observed results and device/browser limits.

import { createParticleFlow, type ParticleFlow } from '../src/engine';
import { formations, DEFAULT_CONFIG, randomizeConfig, ranges } from '../src/engine/config';
import { createLoopCapture } from '../src/engine/loop-capture';
import { verifyWaterRipples } from './ripples';
import { verifyRippleColors } from './ripple-colors';
import { verifyStirField } from './stir';

const output = document.querySelector<HTMLPreElement>('#results')!;
const host = document.querySelector<HTMLDivElement>('#fixture')!;
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
function log(message: string) {
  const line = document.createElement('div');
  line.textContent = message;
  output.append(line);
}
function assert(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(message); }
function pixels(): Uint8Array {
  const canvas = host.querySelector('canvas')!;
  const gl = canvas.getContext('webgl2')!;
  const data = new Uint8Array(canvas.width * canvas.height * 4);
  gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, data);
  assert(gl.getError() === gl.NO_ERROR, 'WebGL returned an error');
  return data;
}
function difference(a: Uint8Array | Uint8ClampedArray, b: Uint8Array | Uint8ClampedArray) {
  assert(a.length === b.length, 'Frame dimensions differ');
  let total = 0;
  for (let i = 0; i < a.length; i++) total += Math.abs(a[i] - b[i]);
  return total / a.length;
}

function verifyBackground(effect: ParticleFlow, step: () => void) {
  effect.update({ ...DEFAULT_CONFIG, count: 2048, mode: 'loop', duration: 2, zoom: 0.5,
    background: '#ff0000', backgroundEnd: '#0000ff', backgroundMode: 'linear', backgroundAngle: 0 });
  const canvas = host.querySelector('canvas')!;
  const gl = canvas.getContext('webgl2')!;
  function sample(x: number, y: number) {
    const color = new Uint8Array(4);
    gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, color);
    return color;
  }
  const maxX = canvas.width - 1;
  const maxY = canvas.height - 1;
  const left = sample(0, 0), right = sample(maxX, 0);
  assert(left[0] > 245 && left[2] < 15 && right[0] < 15 && right[2] > 245, 'Horizontal gradient endpoints incorrect');
  effect.update({ backgroundAngle: 90 });
  const bottom = sample(0, 0), top = sample(0, maxY);
  assert(bottom[0] > 245 && bottom[2] < 15 && top[2] > 245 && top[0] < 15, 'Rotated gradient endpoints incorrect');
  effect.update({ backgroundMode: 'radial' });
  const center = sample(Math.floor(maxX / 2), Math.floor(maxY / 2));
  assert(center[0] > 245 && center[2] < 25 && sample(maxX, maxY)[2] > 245, 'Radial gradient center or corner incorrect');

  // Sample a background-only corner where no animated particle passes.
  function corner() {
    const region = new Uint8Array(48 * 48 * 4);
    gl.readPixels(0, 0, 48, 48, gl.RGBA, gl.UNSIGNED_BYTE, region);
    return region;
  }
  effect.update({ backgroundMode: 'linear', backgroundAngle: 34, background: '#425268', backgroundEnd: '#92849e' });
  const plain = corner();
  effect.update({ backgroundDither: true });
  const dithered = corner();
  const delta = difference(plain, dithered);
  assert(delta > 0 && delta <= 1, `Dither must change gradient quantization slightly (observed ${delta})`);
  effect.update({ backgroundGrain: 0.8 });
  const textured = corner();
  assert(difference(dithered, textured) > 1, 'Visible grain failed to affect background pixels');
  effect.play(); step(); step();
  assert(difference(textured, corner()) === 0, 'Background grain or dither changed with loop phase');
  effect.pause();
  effect.update({ transparent: true });
  assert(corner().every((value, index) => index % 4 !== 3 || value === 0), 'Gradient or grain filled the transparent background');
  effect.update({ transparent: false });
  assert(difference(textured, corner()) === 0, 'Restoring opacity lost the original gradient or texture');
  log('PASS linear/radial gradient colors and direction, static grain and dither, transparent background override/restoration.');
}

// Use the transparent render as a mask so the moving dots cannot make a
// stationary background pass a motion test. The fake clock stays still here.
function backgroundFrame(effect: ParticleFlow) {
  const frame = pixels();
  effect.update({ transparent: true });
  const mask = pixels();
  effect.update({ transparent: false });
  for (let i = 3; i < frame.length; i += 4) frame[i] = mask[i];
  return frame;
}
function backgroundDifference(a: Uint8Array, b: Uint8Array) {
  let delta = 0, samples = 0;
  for (let i = 0; i < a.length; i += 4 * 31) {
    if (a[i + 3] || b[i + 3]) continue;
    delta += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
    samples++;
  }
  assert(samples > 100, 'Too few unobscured samples for a background comparison');
  return delta / (3 * samples);
}

function verifyGradientMotion(effect: ParticleFlow, step: (ms?: number) => void) {
  const mesh = { ...DEFAULT_CONFIG, count: 2048, duration: 2, backgroundMode: 'mesh', backgroundInfluence: 1,
    background: '#07121f', backgroundEnd: '#00c4ff', backgroundAccent: '#f03281' } as const;
  function advance(frames: number) {
    effect.play(); step();
    // Exact sixteenths of a second allow two simulations to share the same timestamps.
    for (let i = 0; i < frames; i++) step(62.5);
    effect.pause();
  }
  effect.update({ ...mesh, mode: 'loop', backgroundMotion: 'off' });
  effect.restart();
  const still = backgroundFrame(effect);
  effect.update({ backgroundAccent: '#90ff16' });
  assert(backgroundDifference(still, backgroundFrame(effect)) > 1, 'Mesh accent color has little or no effect');
  effect.update({ backgroundAccent: mesh.backgroundAccent });
  effect.update({ backgroundRipples: true });
  advance(8);
  assert(backgroundDifference(still, backgroundFrame(effect)) < 0.01, 'Still mesh changed with the ripple option enabled');
  effect.update({ backgroundMotion: 'formation', backgroundInfluence: 0 });
  assert(backgroundDifference(still, backgroundFrame(effect)) < 0.01, 'Zero influence changed the still mesh');
  effect.update({ backgroundRipples: false });

  const responses = [
    ['rings', 'mesh', 'formation'], ['waves', 'mesh', 'wave'], ['ribbons', 'mesh', 'formation'],
    ['vortex', 'linear', 'spin'], ['vortex', 'mesh', 'formation'], ['cloud', 'radial', 'ripple'],
  ] as const;
  for (const [formation, backgroundMode, backgroundMotion] of responses) {
    effect.update({ formation, backgroundMode, backgroundMotion, backgroundInfluence: 1 });
    effect.restart();
    const start = backgroundFrame(effect);
    advance(8);
    const quarter = backgroundFrame(effect);
    const travel = backgroundDifference(start, quarter);
    assert(travel > 0.1, `${formation}/${backgroundMotion} background did not visibly move (mean RGB change ${travel})`);
    step(100);
    assert(backgroundDifference(quarter, backgroundFrame(effect)) < 0.01, 'Paused background moved');
    advance(24);
    assert(backgroundDifference(start, backgroundFrame(effect)) < 0.04, `${formation}/${backgroundMotion} background failed to repeat`);
  }
  log('PASS mesh accent, stationary background, zero influence, gradient motion and repeat across formations and fills.');

  // Compare the same Vortex at the same timestamp. Keep both histories live
  // until the combined frame is captured so the Flow clock starts with it.
  const vortex = randomizeConfig({ ...mesh }, 3157112742);
  for (const mode of ['flow', 'loop'] as const) {
    effect.update({ ...vortex, mode, backgroundMotion: 'stir', backgroundRipples: true });
    effect.restart();
    advance(40);
    const combined = backgroundFrame(effect);
    effect.update({ backgroundRipples: false });
    const bands = backgroundDifference(combined, backgroundFrame(effect));
    effect.update({ backgroundMotion: 'ripple' });
    effect.restart();
    advance(40);
    const folds = backgroundDifference(combined, backgroundFrame(effect));
    assert(bands > 1 && folds > 1, `Combined ${mode} Vortex lost its bands or folds (vs Stir ${bands}, vs Ripples ${folds})`);
    effect.update({ backgroundMotion: 'stir', backgroundRipples: true, backgroundInfluence: 0 });
    const zero = backgroundFrame(effect);
    effect.update({ backgroundMotion: 'off' });
    assert(backgroundDifference(zero, backgroundFrame(effect)) === 0, `Zero ${mode} Stir + Ripples differs from the still mesh`);
    log(`PASS ${mode} Vortex with Stir + Ripples differs from Stir alone by ${bands.toFixed(2)} and Ripples alone by ${folds.toFixed(2)} mean RGB levels. Zero influence restores the original mesh.`);
  }

  // Compare Flow frames at the same simulation time. Only the pointer force on
  // particles differs, so a background driven solely by a clock would fail.
  effect.update({ ...mesh, mode: 'flow', formation: 'cloud', backgroundMotion: 'formation',
    pointer: 'attract', pointerStrength: 8, pointerRadius: 4, speed: 1, shapeHold: 0.2 });
  const canvas = host.querySelector('canvas')!;
  canvas.dispatchEvent(new PointerEvent('pointerleave'));
  effect.restart();
  advance(16);
  const original = backgroundFrame(effect);
  const time = effect.getStats().time;
  effect.restart();
  const bounds = canvas.getBoundingClientRect();
  canvas.dispatchEvent(new PointerEvent('pointermove', {
    clientX: bounds.left + bounds.width * 0.58, clientY: bounds.top + bounds.height * 0.42,
  }));
  advance(16);
  assert(Math.abs(effect.getStats().time - time) < 1e-8, 'Flow comparison used different simulation times');
  const response = backgroundDifference(original, backgroundFrame(effect));
  assert(response > 0.05, `Mesh did not respond to displaced Flow particles (mean RGB change ${response})`);
  canvas.dispatchEvent(new PointerEvent('pointerleave'));
  log('PASS Flow mesh changes when a pointer displaces particles at a fixed comparison time.');
}

function verifyStirPointer(effect: ParticleFlow, step: (ms?: number) => void) {
  const canvas = host.querySelector('canvas')!;
  effect.update({ ...DEFAULT_CONFIG, count: 2048, mode: 'flow', formation: 'rings', rings: 1,
    amplitude: 0, depth: 0, swirl: 0, turbulence: 0, tiltX: 0, tiltY: 0, speed: 1,
    pointer: 'attract', pointerStrength: 8, pointerRadius: 4,
    backgroundMode: 'mesh', backgroundMotion: 'stir', backgroundInfluence: 1,
    background: '#072643', backgroundEnd: '#43d0b3', backgroundAccent: '#aa41d2' });
  canvas.dispatchEvent(new PointerEvent('pointerleave'));
  function advance() {
    effect.play(); step();
    for (let i = 0; i < 16; i++) step(62.5);
    effect.pause();
    return backgroundFrame(effect);
  }
  effect.restart();
  const still = advance();
  const time = effect.getStats().time;
  effect.restart();
  const bounds = canvas.getBoundingClientRect();
  canvas.dispatchEvent(new PointerEvent('pointermove', {
    clientX: bounds.left + bounds.width * 0.65, clientY: bounds.top + bounds.height * 0.46,
  }));
  const pulled = advance();
  canvas.dispatchEvent(new PointerEvent('pointerleave'));
  assert(Math.abs(effect.getStats().time - time) < 1e-8, 'The two Stir runs used different simulation times');
  const response = backgroundDifference(still, pulled);
  assert(response > 0.06, `A pointer moving a still Flow ring failed to pull the mesh (RGB change ${response})`);
  log(`PASS Flow pointer forces stir the mesh at matched simulation times (mean RGB change ${response.toFixed(2)}).`);
}

function verifyCapture(effect: ParticleFlow, step: () => void, motion: 'Follow formation' | 'Stir' | 'Stir + Ripples') {
  const stir = motion !== 'Follow formation';
  const canvas = host.querySelector('canvas')!;
  const comparisonCanvas = document.createElement('canvas');
  comparisonCanvas.width = canvas.width;
  comparisonCanvas.height = canvas.height;
  const comparison = comparisonCanvas.getContext('2d', { willReadFrequently: true })!;
  function previewFrame() {
    comparison.clearRect(0, 0, canvas.width, canvas.height);
    comparison.drawImage(canvas, 0, 0);
    return comparison.getImageData(0, 0, canvas.width, canvas.height).data;
  }
  effect.update({ ...DEFAULT_CONFIG, count: 4096, formation: 'waves', transparent: false, mode: 'loop', duration: 2,
    zoom: 0.85, positionX: -0.14, positionY: 0.11,
    backgroundMode: 'mesh', backgroundMotion: 'formation', backgroundRipples: true,
    backgroundInfluence: 1, backgroundGrain: 0.4, backgroundDither: true });
  if (stir) effect.update({ formation: 'vortex', seed: 3157112742, backgroundMotion: 'stir', backgroundRipples: motion === 'Stir + Ripples',
    background: '#072643', backgroundEnd: '#43d0b3', backgroundAccent: '#aa41d2' });
  effect.pause(); effect.restart();
  // A Flow composition must use the same periodic interpretation as its Loop preview.
  const capture = createLoopCapture({ ...effect.getConfig(), mode: 'flow' }, {
    width: canvas.width, height: canvas.height, previewWidth: host.getBoundingClientRect().width,
  });
  try {
    const count = 24;
    const first = capture.renderFrame(0, count);
    const liveFirst = previewFrame();
    assert(difference(first, liveFirst) < 0.25, 'GIF frame 0 differs from textured Loop preview');
    const half = capture.renderFrame(count / 2, count);
    assert(difference(first, half) > 0.03, 'GIF snapshot never advances');
    const final = capture.renderFrame(count - 1, count);
    assert(difference(first, final) > 0.001, 'GIF duplicated its first frame at the seam');
    const before = capture.renderFrame(239, 240), beforePrevious = capture.renderFrame(238, 240), after = capture.renderFrame(1, 240);
    if (stir) {
      // Compare only exposed mesh pixels. A seamless foreground can otherwise
      // conceal a small background pop when both are averaged together.
      const silhouettes = createLoopCapture({ ...effect.getConfig(), transparent: true }, {
        width: canvas.width, height: canvas.height, previewWidth: host.getBoundingClientRect().width,
      });
      try {
        function masked(frame: Uint8ClampedArray, index: number) {
          const result = new Uint8Array(frame), mask = silhouettes.renderFrame(index, 240);
          for (let i = 3; i < result.length; i += 4) result[i] = mask[i];
          return result;
        }
        const origin = masked(first, 0), left = masked(before, 239), right = masked(after, 1);
        const seam = backgroundDifference(left, origin);
        const neighbor = Math.max(backgroundDifference(origin, right), backgroundDifference(masked(beforePrevious, 238), left));
        const travel = backgroundDifference(origin, masked(capture.renderFrame(70, 240), 70));
        assert(travel > 0.15 && seam < 1.6 * neighbor + 0.03, `Stir Loop mesh must move and wrap continuously (travel ${travel}, seam ${seam}, neighbor ${neighbor})`);
        log(`PASS ${motion} mesh-only GIF frames (mean RGB change ${travel.toFixed(2)} after 70/240 of a cycle, ${seam.toFixed(2)} across its seam, ${neighbor.toFixed(2)} between neighboring frames).`);
      } finally { silhouettes.dispose(); }
    }
    const neighborDelta = Math.max(difference(first, after), difference(beforePrevious, before));
    assert(difference(before, first) < 1.6 * neighborDelta + 0.1, 'Mesh capture jumped at the loop seam');
    assert(difference(first, capture.renderFrame(0, count)) === 0, 'Offline capture depends on frame visitation order');
    assert(!effect.getStats().running && effect.getStats().time === 0, 'Capture changed live time or playback');
    effect.play(); step();
    for (let frame = 0; frame < 60; frame++) step();
    effect.pause();
    assert(difference(half, previewFrame()) < 0.25, 'GIF and live Loop phases do not agree at half period');
    effect.play(); step();
    for (let frame = 0; frame < 60; frame++) step();
    effect.pause();
    assert(difference(first, previewFrame()) < 0.25, 'Live next cycle failed to meet the start of the GIF');
  } finally { capture.dispose(); }
  const alphaCapture = createLoopCapture({ ...effect.getConfig(), transparent: true }, {
    width: 128, height: 80, previewWidth: host.getBoundingClientRect().width,
  });
  try {
    const image = alphaCapture.renderFrame(0, 12);
    assert(image[3] === 0 && image.some((value, index) => index % 4 === 3 && value > 0), 'GIF transparent frame lost alpha or particles');
  } finally { alphaCapture.dispose(); }
  log(`PASS ${motion} GIF capture matches the positioned preview at start, half-period, and repeat. The seam is continuous and random-access frames, playback and transparency are preserved.`);
}
document.querySelector<HTMLButtonElement>('#run')!.onclick = async () => {
  const button = document.querySelector<HTMLButtonElement>('#run')!;
  button.disabled = true;
  output.textContent = '';
  const originalRaf = window.requestAnimationFrame;
  const originalCancel = window.cancelAnimationFrame;
  let effect: ParticleFlow | undefined;
  const callbacks = new Map<number, FrameRequestCallback>();
  let id = 0, clock = 1000;
  window.requestAnimationFrame = callback => { callbacks.set(++id, callback); return id; };
  window.cancelAnimationFrame = handle => { callbacks.delete(handle); };
  function step(ms = 1000 / 60) {
    clock += ms;
    const pending = [...callbacks.values()]; callbacks.clear(); pending.forEach(callback => callback(clock));
  }
  async function settle() { await wait(50); step(); }
  try {
    effect = createParticleFlow(host, { mode: 'loop', count: 2048, duration: 2 });
    await settle(); effect.play(); step();
    log(`PASS Stir opposite sweeps, range, placement, influence, decay, and respawn rejection (${verifyStirField()}).`);
    verifyStirPointer(effect, step);
    verifyCapture(effect, step, 'Stir');
    verifyCapture(effect, step, 'Stir + Ripples');
    effect.update({ ...DEFAULT_CONFIG, mode: 'loop', count: 2048, duration: 2 });
    for (const formation of formations) {
      effect.update({ formation, mode: 'loop' }); effect.restart(); effect.play(); step();
      const start = pixels();
      assert(start.some((value, index) => index % 4 !== 3 && value > 80), `${formation} has no visible particles`);
      for (let frame = 0; frame < 60; frame++) step();
      assert(difference(start, pixels()) > 0.03, `${formation} does not animate (page ${document.visibilityState}, renderer active ${effect.getStats().running}, time ${effect.getStats().time.toFixed(3)}s)`);
      for (let frame = 0; frame < 60; frame++) step();
      const end = pixels();
      assert(difference(start, end) < 0.02, `${formation} loop seam differs: ${difference(start, end)}`);
      for (let frame = 0; frame < 240; frame++) step();
      assert(difference(start, pixels()) < 0.02, `${formation} drifts after three cycles`);
      log(`PASS ${formation}: visible, animated, three seamless 2-second cycles (mean byte difference ${difference(start, end).toFixed(5)}).`);
    }
    effect.pause(); const paused = effect.getStats().time; step(100); step(100);
    assert(effect.getStats().time === paused, 'Pause changed time');
    effect.restart(); assert(effect.getStats().time === 0, 'Restart did not reset time');
    assert(!effect.getStats().running, 'Restart changed pause state');
    log('PASS pause freezes time; restart resets time and preserves pause.');
    verifyBackground(effect, step);
    verifyGradientMotion(effect, step);
    const active = effect;
    const water = verifyWaterRipples(active, host.querySelector('canvas')!, () => backgroundFrame(active), step);
    log(`Water travel over 0.25 s: ${water.travelChecks.join("; ")}. Flow wake reached inner / outer annuli by ${water.nearSeconds} / ${water.farSeconds} s.`);
    log('PASS a still source emits no water waves, crests travel outward faster with moving particles, and a Flow impulse reaches the inner ring before the outer ring. Shape, palette, placement, and pause checks pass.');
    const colorDelays = verifyRippleColors(active, host.querySelector('canvas')!, step);
    log(`PASS color stops emit and repeat in order at the source. At seven percent of the canvas height from the source, measured arrival delays were ${colorDelays.join(', ')}.`);
    verifyCapture(effect, step, 'Follow formation');
    effect.play(); step();
    host.style.transform = 'translateY(3000px)'; await wait(100);
    assert(!effect.getStats().running, 'Offscreen renderer did not pause');
    const offscreenTime = effect.getStats().time; step(100);
    assert(effect.getStats().time === offscreenTime, 'Offscreen simulation advanced');
    host.style.transform = ''; await wait(100); step();
    assert(effect.getStats().running, 'Visible renderer did not resume');
    log('PASS offscreen pause and visible resume.');
    effect.update({ ...DEFAULT_CONFIG, count: 2048, mode: 'flow', formation: 'cloud', turbulence: 2, swirl: 2, shapeHold: 0, speed: 2, pointer: 'repel', pointerStrength: 8 });
    effect.play(); step();
    assert(effect.getStats().mode === 'flow', 'GPU simulation unavailable');
    for (let frame = 0; frame < 1800; frame++) {
      if (frame % 300 === 0) { await wait(0); log(`Flow stress: ${(frame / 30).toFixed(0)} simulated seconds…`); }
      step();
    }
    assert(pixels().some((v, i) => i % 4 !== 3 && v > 80), 'Flow disappeared after 60 simulated seconds');
    log('PASS 60 simulated seconds of maximum turbulence/swirl and zero shape hold.');
    effect.pause(); effect.restart(); effect.update({ ...DEFAULT_CONFIG, count: 2048 }); effect.pause(); effect.restart();
    const seedA = pixels(); effect.restart(); const seedB = pixels();
    assert(difference(seedA, seedB) === 0, 'Seed restart not identical');
    log('PASS Flow restart produces identical initial framebuffer for the same seed.');
    effect.update({ mode: 'loop', transparent: true });
    const transparent = pixels();
    assert(transparent[3] === 0, 'Transparent background is not transparent');
    effect.update({ colorA: '#ff0000', colorB: '#ff0000', colorC: '#ff0000' });
    assert(difference(transparent, pixels()) > 0.01, 'Colors did not update');
    effect.update({ count: 65536 }); assert(effect.getStats().count === 65536, 'Density not updated');
    assert(pixels().some((v, i) => i % 4 === 0 && v > 80), 'Maximum density failed');
    log('PASS transparent framebuffer, live color updates, maximum density.');
    for (const [key, range] of Object.entries(ranges)) {
      if (['seed', 'count'].includes(key)) continue;
      effect.update({ [key]: range[0] }); pixels(); effect.update({ [key]: range[1] }); pixels(); effect.update({ [key]: DEFAULT_CONFIG[key as keyof typeof DEFAULT_CONFIG] });
    }
    log('PASS parameter extrema render without WebGL errors.');
    effect.destroy(); effect.destroy(); assert(!host.querySelector('canvas'), 'Canvas leaked'); assert(callbacks.size === 0, 'Animation callbacks leaked');
    for (let i = 0; i < 4; i++) { effect = createParticleFlow(host, { mode: 'loop', count: 2048 }); await settle(); effect.destroy(); }
    assert(!host.querySelector('canvas') && callbacks.size === 0, 'Repeated mount leaked');
    log('PASS repeated mount/destroy removes canvases and scheduled animation callbacks.');
    // These substitutions are scoped to this verification page, never production.
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = query => { const result = originalMatchMedia(query); return new Proxy(result, { get(target, property) { if (property === 'matches' && query.includes('prefers-reduced-motion')) return true; const value = Reflect.get(target, property); return typeof value === 'function' ? value.bind(target) : value; } }); };
    effect = createParticleFlow(host, { mode: 'loop', count: 2048 });
    assert(!effect.getStats().running, 'Reduced motion did not pause');
    effect.play(); assert(effect.getStats().running, 'Explicit play did not override reduced motion');
    effect.destroy(); window.matchMedia = originalMatchMedia;
    log('PASS reduced-motion startup and explicit play override.');
    const originalGetExtension = WebGL2RenderingContext.prototype.getExtension;
    WebGL2RenderingContext.prototype.getExtension = function(this: WebGL2RenderingContext, name: string) { return name === 'EXT_color_buffer_float' ? null : Reflect.apply(originalGetExtension, this, [name]); } as typeof originalGetExtension;
    try {
      effect = createParticleFlow(host, { count: 2048, formation: 'vortex', backgroundMode: 'mesh', backgroundMotion: 'stir' });
      assert(effect.getConfig().mode === 'loop' && !effect.getStats().simulationSupported, 'GPU fallback failed');
      const fallbackStir = backgroundFrame(effect);
      effect.update({ backgroundMotion: 'off' });
      assert(backgroundDifference(fallbackStir, backgroundFrame(effect)) > 0.05, 'Stir is invisible in fallback Loop');
      effect.destroy();
    } finally { WebGL2RenderingContext.prototype.getExtension = originalGetExtension; }
    log('PASS missing GPU float-render-target support falls back to procedural Loop with visible stirring.');
    const originalContext = HTMLCanvasElement.prototype.getContext;
    let caught = false;
    try {
      HTMLCanvasElement.prototype.getContext = function(this: HTMLCanvasElement, ...args: unknown[]) { if (String(args[0]).includes('webgl')) return null; return Reflect.apply(originalContext, this, args); } as typeof originalContext;
      try { effect = createParticleFlow(host); } catch (error) { caught = error instanceof Error && error.message.includes('WebGL is unavailable'); }
    } finally { HTMLCanvasElement.prototype.getContext = originalContext; }
    assert(caught && !host.querySelector('canvas'), 'WebGL unavailable path failed');
    log('PASS WebGL-unavailable error is actionable and leaves no canvas.');
    // Vite excludes dist from file watching. Load this run's actual build
    // even when a previous verification imported an older module on this tab.
    const libraryUrl = `/dist/embed/particle-flow.js?verify=${Date.now()}`;
    const bundled = await import(/* @vite-ignore */ libraryUrl);
    effect = bundled.createParticleFlow(host, { mode: 'loop', count: 2048, transparent: true,
      backgroundMode: 'mesh', backgroundMotion: 'formation', backgroundInfluence: 1 });
    await settle(); effect!.pause(); effect!.restart();
    assert(pixels().some((v, i) => i % 4 !== 3 && v > 80), 'Bundled renderer has no output');
    effect!.update({ transparent: false });
    const embeddedMesh = backgroundFrame(effect!);
    effect!.play(); step();
    for (let frame = 0; frame < 8; frame++) step(100);
    assert(backgroundDifference(embeddedMesh, backgroundFrame(effect!)) > 0.05, 'Bundled renderer mesh failed to move');
    effect!.update({ formation: 'vortex', seed: 3157112742, backgroundMotion: 'stir' });
    const embeddedStir = backgroundFrame(effect!);
    effect!.update({ backgroundInfluence: 0 });
    assert(backgroundDifference(embeddedStir, backgroundFrame(effect!)) > 0.1, 'Production module did not render the Stir field');
    effect!.destroy();
    log('PASS self-contained production ES module renders Follow formation and Stir independently.');
    log('ALL BROWSER CHECKS PASSED');
  } catch (error) { log(`FAIL ${error instanceof Error ? error.message : error}`); }
  finally {
    effect?.destroy();
    window.requestAnimationFrame = originalRaf;
    window.cancelAnimationFrame = originalCancel;
    button.disabled = false;
  }
};
document.querySelector<HTMLButtonElement>('#performance')!.onclick = async () => {
  const button = document.querySelector<HTMLButtonElement>('#performance')!; button.disabled = true;
  output.textContent = 'Measuring default Flow at 32,768 particles for 8 seconds…\n';
  host.style.width = '874px'; host.style.height = '475px';
  const effect = createParticleFlow(host); effect.play();
  const samples: number[] = [];
  const collect = (event: Event) => { const fps = (event as CustomEvent).detail.fps; if (fps) samples.push(fps); };
  host.addEventListener('particleflow:stats', collect);
  await wait(8000);
  effect.destroy(); host.removeEventListener('particleflow:stats', collect);
  const size = host.getBoundingClientRect();
  log(`Viewport: ${size.width} × ${size.height} CSS px; DPR ${Math.min(devicePixelRatio, 2)}; samples: ${samples.join(', ')} FPS.`);
  log(`Average: ${(samples.reduce((a,b) => a+b,0) / Math.max(1,samples.length)).toFixed(1)} FPS.`);
  button.disabled = false;
};

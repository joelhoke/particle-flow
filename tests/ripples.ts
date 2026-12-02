import type { ParticleFlow } from '../src/engine';
import { DEFAULT_CONFIG } from '../src/engine/config';

// The fixture supplies opaque RGB with the particles' separately rendered alpha in A.
export function verifyWaterRipples(
  effect: ParticleFlow, canvas: HTMLCanvasElement, readFrame: () => Uint8Array, step: (ms?: number) => void,
) {
  const { width, height } = canvas;
  const cx = width / 2, cy = height / 2;
  function particleCenter(frame: Uint8Array) {
    let weight = 0, sumX = 0, sumY = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const alpha = frame[4 * (y * width + x) + 3];
        if (!alpha) continue;
        weight += alpha; sumX += x * alpha; sumY += y * alpha;
      }
    }
    if (!weight) throw new Error('Missing particles in ripple fixture');
    return { x: sumX / weight, y: sumY / weight };
  }

  function advance(steps: number, ms = 62.5) {
    effect.play(); step();
    for (let i = 0; i < steps; i++) step(ms);
    effect.pause();
  }
  function backgroundError(a: Uint8Array, b: Uint8Array) {
    let sum = 0, count = 0;
    for (let i = 0; i < a.length; i += 4 * 31) {
      if (a[i + 3] || b[i + 3]) continue;
      for (let channel = 0; channel < 3; channel++) sum += Math.abs(a[i + channel] - b[i + channel]);
      count++;
    }
    if (!count) throw new Error('Expected unobstructed background samples');
    return sum / (3 * count);
  }

  effect.update({ ...DEFAULT_CONFIG, mode: 'loop', duration: 4, formation: 'rings', count: 4096, rings: 1,
    depth: 0, tiltX: 0, tiltY: 0, turbulence: 0, amplitude: 0, swirl: 0, thickness: 0.02,
    backgroundMode: 'radial', background: '#200000', backgroundEnd: '#eb0000', backgroundAccent: '#800000',
    backgroundMotion: 'off', backgroundInfluence: 1, zoom: 1.2, scale: 1.4, speed: 1 });
  effect.pause(); effect.restart();
  const base = readFrame();
  for (const mode of ['loop', 'flow'] as const) {
    for (const backgroundMotion of ['ripple', 'formation'] as const) {
      effect.update({ mode, backgroundMotion, backgroundRipples: true });
      effect.restart();
      const first = readFrame();
      advance(11);
      const next = readFrame();
      const timeDelta = backgroundError(first, next);
      if (timeDelta > 0.06) {
        throw new Error(`Stationary ${mode} particles continued to emit ${backgroundMotion} waves (RGB delta ${timeDelta}, first/base ${backgroundError(first, base)}, next/base ${backgroundError(next, base)})`);
      }
      // A stationary source also starts with a smooth radial ramp.
      let previous = -1;
      for (let r = Math.ceil(height * 0.2); r < height * 0.47; r += 2) {
        const i = 4 * (Math.floor(cy) * width + Math.floor(cx + r));
        if (next[i + 3]) continue;
        if (next[i] < previous - 1) throw new Error('A stationary group left a permanent wave train');
        previous = next[i];
      }
    }
  }

  // Remove the original radial color ramp to measure the motion of the water
  // crests themselves. Opposite rays suppress small center offsets in projection.
  function profile(frame: Uint8Array, axis?: 'x' | 'y') {
    const values = new Float64Array(Math.floor(height * 0.49));
    for (let r = 0; r < values.length; r++) {
      let sum = 0, count = 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (axis === 'x' && !dx || axis === 'y' && !dy) continue;
        const i = 4 * (Math.floor(cy + dy * r) * width + Math.floor(cx + dx * r));
        if (frame[i + 3] || base[i + 3]) continue;
        sum += frame[i] - base[i];
        count++;
      }
      values[r] = count ? sum / count : NaN;
    }
    return values;
  }
  function crestShift(before: Float64Array, after: Float64Array, limit: number) {
    let bestShift = 0, bestCorrelation = -Infinity;
    for (let shift = -limit; shift <= limit; shift++) {
      let ab = 0, aa = 0, bb = 0, aSum = 0, bSum = 0, count = 0;
      for (let r = Math.ceil(height * 0.14); r < height * 0.39; r++) {
        const a = before[r], b = after[r + shift];
        if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
        ab += a * b; aa += a * a; bb += b * b;
        aSum += a; bSum += b; count++;
      }
      if (count < 12) continue;
      const norm = Math.sqrt((aa - aSum * aSum / count) * (bb - bSum * bSum / count));
      if (norm <= count * 0.25) continue;
      const correlation = (ab - aSum * bSum / count) / norm;
      if (correlation > bestCorrelation) { bestShift = shift; bestCorrelation = correlation; }
    }
    if (!Number.isFinite(bestCorrelation)) throw new Error('Could not locate the radial ripple crests');
    return bestShift;
  }

  const travelChecks: string[] = [];
  for (const backgroundMotion of ['ripple', 'formation'] as const) {
    function travel(swirl: number, startSteps = 0) {
      effect.update({ mode: 'loop', backgroundMotion, backgroundRipples: true, swirl });
      effect.restart();
      if (startSteps) advance(startSteps);
      let before = profile(readFrame()), distance = 0;
      for (let i = 0; i < 4; i++) {
        advance(1);
        const after = profile(readFrame());
        distance += crestShift(before, after, Math.ceil(height * 0.06));
        before = after;
      }
      return distance;
    }
    // The rotating ring's size, seed, and nominal Loop phase are identical.
    // Increasing swirl increases the actual path length traveled by the dots.
    const slow = travel(0.55), fast = travel(1.9);
    if (slow <= 0 || fast <= slow + height * 0.003) {
      throw new Error(`${backgroundMotion} crests did not propagate faster with particle motion (slow ${slow}, fast ${fast} px)`);
    }
    // At three quarters of a second the same ring approaches its turn. The
    // source slows within a cycle, even with every user setting held fixed.
    const easing = travel(1.9, 11);
    if (easing + height * 0.003 >= fast || easing < -1) {
      throw new Error(`Crests did not follow the changing speed within the same particle path (fast ${fast}, easing ${easing} px)`);
    }
    travelChecks.push(`${backgroundMotion} traveled ${slow} / ${fast} px at low / high swirl, then ${easing} px as the group slowed`);
    const paused = readFrame(); step(100);
    if (backgroundError(paused, readFrame()) !== 0) throw new Error('A ripple advanced while paused');
  }

  // A centered shove on a previously still Flow ring should excite nearby
  // water first. Watch an outer annulus from the same camera and clock.
  effect.update({ mode: 'flow', swirl: 0, pointer: 'repel', pointerStrength: 8, pointerRadius: 3.5,
    backgroundMotion: 'ripple', backgroundRipples: false });
  effect.restart();
  const bounds = canvas.getBoundingClientRect();
  canvas.dispatchEvent(new PointerEvent('pointermove', {
    clientX: bounds.left + bounds.width / 2, clientY: bounds.top + bounds.height / 2,
  }));
  let nearArrival = -1, farArrival = -1;
  function disturbance(values: Float64Array, low: number, high: number) {
    let sum = 0, count = 0;
    for (let r = Math.ceil(low * height); r < high * height; r++) {
      if (!Number.isFinite(values[r])) continue;
      sum += Math.abs(values[r]); count++;
    }
    return count ? sum / count : 0;
  }
  for (let i = 0; i < 48 && farArrival < 0; i++) {
    advance(2);
    const values = profile(readFrame());
    if (nearArrival < 0 && disturbance(values, 0.06, 0.16) > 2) nearArrival = i;
    if (disturbance(values, 0.31, 0.40) > 2) farArrival = i;
  }
  canvas.dispatchEvent(new PointerEvent('pointerleave'));
  if (nearArrival < 0 || farArrival <= nearArrival) {
    throw new Error(`Flow did not launch a center-out wake from the pointer impulse (near ${nearArrival}, far ${farArrival})`);
  }

  // The same moving ring is projected as a horizontal or vertical ellipse.
  // The shaped pulse should travel farther along whichever direction is long.
  for (const horizontal of [true, false]) {
    effect.update({ mode: 'loop', tiltX: horizontal ? 68 : 0, tiltY: horizontal ? 0 : 68,
      scale: 1.8, zoom: 1.8, backgroundMotion: 'ripple', swirl: 1.2 });
    effect.restart();
    const circular = readFrame();
    effect.update({ backgroundMotion: 'formation', backgroundRipples: true });
    const shaped = readFrame();
    let extentX = 0, extentY = 0;
    for (let i = 3; i < shaped.length; i += 4) {
      if (!shaped[i]) continue;
      const pixel = (i - 3) / 4;
      extentX = Math.max(extentX, Math.abs(pixel % width - cx));
      extentY = Math.max(extentY, Math.abs(Math.floor(pixel / width) - cy));
    }
    if (horizontal ? extentX < 2 * extentY : extentY < 2 * extentX) {
      throw new Error('Tilted particles did not form the expected elongated ring');
    }
    const limit = Math.ceil(height * 0.065);
    const x = crestShift(profile(circular, 'x'), profile(shaped, 'x'), limit);
    const y = crestShift(profile(circular, 'y'), profile(shaped, 'y'), limit);
    if ((horizontal ? x - y : y - x) < height * 0.003) {
      throw new Error(`Water crest did not stretch along the ${horizontal ? 'horizontal' : 'vertical'} ring (x ${x}, y ${y} px)`);
    }
  }

  effect.update({ tiltX: 0, tiltY: 0, scale: 1, zoom: 0.8, swirl: 0 });

  // All three emitted stops coincide, so even moving ripples preserve this flat fill.
  for (const backgroundMotion of ['ripple', 'formation'] as const) {
    effect.update({ formation: 'waves', backgroundMode: 'mesh', backgroundMotion, backgroundRipples: true,
      background: '#5a3117', backgroundEnd: '#5a3117', backgroundAccent: '#5a3117' });
    const flat = readFrame();
    for (let i = 0; i < flat.length; i += 4 * 31) {
      if (flat[i + 3]) continue;
      if (Math.abs(flat[i] - 90) > 1 || Math.abs(flat[i + 1] - 49) > 1 || Math.abs(flat[i + 2] - 23) > 1) {
        throw new Error('Ripple modulation tinted a constant palette');
      }
    }
  }
  effect.update({ background: '#180000', backgroundEnd: '#eb0000', backgroundAccent: '#660000',
    amplitude: 0.65, backgroundMotion: 'formation', backgroundRipples: true });
  const layered = readFrame();
  let neighbors = 0, sharpEdges = 0;
  for (let i = 0; i < layered.length - 4 * width; i += 4 * 31) {
    if (layered[i + 3] || (i / 4) % width === width - 1) continue;
    if (layered[i + 1] || layered[i + 2] || layered[i] < 23 || layered[i] > 236) {
      throw new Error('Layered motion painted outside the mesh palette');
    }
    for (const j of [i + 4, i + 4 * width]) {
      if (layered[j + 3]) continue;
      neighbors++;
      if (Math.abs(layered[i] - layered[j]) > 15) sharpEdges++;
    }
  }
  if (!neighbors || sharpEdges > neighbors * 0.002) throw new Error('Ripple bands introduced sharp color boundaries');
  for (const backgroundMotion of ['formation', 'ripple'] as const) {
    effect.update({ backgroundMotion, backgroundRipples: false });
    const single = readFrame();
    let delta = 0, count = 0;
    for (let i = 0; i < single.length; i += 4 * 31) {
      if (single[i + 3] || layered[i + 3]) continue;
      delta += Math.abs(single[i] - layered[i]); count++;
    }
    if (!count || delta / count < 0.5) throw new Error(`Layered wave and ripple reduced to ${backgroundMotion} alone`);
  }
  effect.update({ backgroundMotion: 'formation', backgroundRipples: true, scale: 0.75 });

  for (const [mode, zoom] of [['loop', 0.65], ['flow', 1.1]] as const) {
    effect.update({ mode, positionX: 0, positionY: 0, zoom });
    effect.play(); step(); step(62.5); effect.pause();
    const time = effect.getStats().time;
    if (!(time > 0)) throw new Error('Placement test requires an advanced simulation');
    const original = readFrame(), start = particleCenter(original);
    // WebGL readPixels measures Y from the bottom. Positive UI offsets move down.
    const dx = Math.round(width * 0.14), dy = -Math.round(height * 0.1);
    effect.update({ positionX: dx / width, positionY: -dy / height });
    const moved = readFrame(), end = particleCenter(moved);
    if (Math.abs((end.x - start.x) - dx) > 1 || Math.abs((end.y - start.y) - dy) > 1) {
      throw new Error(`Particle placement was incorrect at zoom ${zoom}`);
    }
    // Compare unobstructed RGB after compensating for the requested translation.
    let aligned = 0, unmoved = 0, samples = 0;
    for (let y = -dy; y < height; y += 3) {
      for (let x = 0; x < width - dx; x += 3) {
        const i = 4 * (y * width + x), j = 4 * ((y + dy) * width + x + dx);
        if (original[i + 3] || moved[i + 3] || moved[j + 3]) continue;
        samples++;
        for (let c = 0; c < 3; c++) {
          aligned += Math.abs(original[i + c] - moved[j + c]);
          unmoved += Math.abs(original[i + c] - moved[i + c]);
        }
      }
    }
    if (!samples || unmoved / (3 * samples) < 1 || aligned > unmoved * 0.45) {
      throw new Error(`Ripple and formation motion failed to follow placement at zoom ${zoom} (aligned error ${aligned / samples}, unmoved ${unmoved / samples})`);
    }
    if (effect.getStats().time !== time || effect.getStats().running) throw new Error('Placement reset or resumed playback');
  }
  return { travelChecks, nearSeconds: (nearArrival + 1) / 8, farSeconds: (farArrival + 1) / 8 };
}

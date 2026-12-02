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

  effect.update({ ...DEFAULT_CONFIG, mode: 'loop', duration: 2, formation: 'rings', count: 4096, rings: 1,
    depth: 0, tiltX: 0, tiltY: 0, turbulence: 0, amplitude: 0, swirl: 0, thickness: 0.02,
    backgroundMode: 'radial', background: '#200000', backgroundEnd: '#eb0000',
    backgroundMotion: 'ripple', backgroundInfluence: 1, zoom: 0.8 });
  effect.pause(); effect.restart();
  const frame = readFrame();
  // Outside a compact symmetric formation, a water crest rolls through the same
  // palette shades along each of four rays. A plain radial gradient has no trough.
  let peak = 0, peakToTrough = 0, angularSpread = 0, samples = 0;
  for (let r = Math.ceil(height * 0.12); r < Math.min(width, height) * 0.46; r += 2) {
    const rays = [[cx + r, cy], [cx - r, cy], [cx, cy + r], [cx, cy - r]];
    const reds = rays.map(([x, y]) => {
      const i = 4 * (Math.floor(y) * width + Math.floor(x));
      if (frame[i + 3]) throw new Error('Water crest test sampled a particle');
      if (frame[i + 1] || frame[i + 2] || frame[i] < 31 || frame[i] > 236) throw new Error('Ripples painted outside the palette');
      return frame[i];
    });
    const mean = reds.reduce((a, b) => a + b, 0) / 4;
    peak = Math.max(peak, mean);
    peakToTrough = Math.max(peakToTrough, peak - mean);
    angularSpread += Math.max(...reds) - Math.min(...reds);
    samples++;
  }
  if (peakToTrough < 5 || angularSpread / samples > peakToTrough * 0.55) {
    throw new Error(`Water ripples lost their radial crests (peak-to-trough ${peakToTrough}, spread ${angularSpread / samples})`);
  }
  for (const [motion, enabled] of [['ripple', true], ['formation', false]] as const) {
    effect.update({ backgroundMotion: motion, backgroundRipples: enabled });
    const matching = readFrame();
    for (let i = 0; i < matching.length; i += 4 * 31) {
      if (!frame[i + 3] && !matching[i + 3] && Math.abs(matching[i] - frame[i]) > 1) {
        throw new Error(`${motion} changed the original standalone water ripples`);
      }
    }
  }

  // Rotate the projected major axis through 90 degrees. Along the longer side
  // of each ellipse a water crest should reach farther out than on its short side.
  for (const horizontal of [true, false]) {
    effect.update({ tiltX: horizontal ? 68 : 0, tiltY: horizontal ? 0 : 68,
      scale: 1.8, zoom: 1.8, backgroundRipples: false });
    const circular = readFrame();
    effect.update({ backgroundRipples: true });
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
    const maxShift = Math.round(height * 0.065);
    function axisValue(frame: Uint8Array, radius: number, alongX: boolean) {
      let sum = 0;
      for (const sign of [-1, 1]) {
        const x = Math.floor(cx + (alongX ? sign * radius : 0));
        const y = Math.floor(cy + (alongX ? 0 : sign * radius));
        const i = 4 * (y * width + x);
        if (frame[i + 3]) return undefined;
        sum += frame[i];
      }
      return sum / 2;
    }
    // Find the displacement that best aligns the two wave profiles, using
    // opposite rays to cancel a small center offset from perspective.
    function crestShift(alongX: boolean) {
      let bestShift = 0, bestError = Infinity;
      for (let shift = -maxShift; shift <= maxShift; shift++) {
        let sum = 0, count = 0;
        for (let r = Math.ceil(height * 0.16); r < Math.min(height * 0.39, cx - maxShift - 1); r++) {
          const a = axisValue(circular, r, alongX), b = axisValue(shaped, r + shift, alongX);
          if (a === undefined || b === undefined) continue;
          sum += (a - b) ** 2;
          count++;
        }
        if (count > 10 && sum / count < bestError) { bestError = sum / count; bestShift = shift; }
      }
      return bestShift;
    }
    const long = crestShift(horizontal), short = crestShift(!horizontal);
    if (long - short < height * 0.004) {
      throw new Error(`Water crest did not stretch along the ${horizontal ? 'horizontal' : 'vertical'} ring (long ${long}, short ${short} px)`);
    }
  }

  effect.update({ tiltX: 0, tiltY: 0, scale: 1, zoom: 0.8 });

  // Both standalone and layered ripples displace colors already in the gradient.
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
}

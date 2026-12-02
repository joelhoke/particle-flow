import { DataTexture, FloatType, RGBAFormat, Scene, WebGLRenderer } from 'three';
import { createParticleBackground } from '../src/engine/background';
import { validateConfig } from '../src/engine/config';
import { createParticleCamera, createParticleScene, disposeParticleScene, frameParticleCamera, updateParticleAppearance } from '../src/engine/particle-scene';

function check(condition: boolean, message: string) {
  if (!condition) throw new Error(message);
}

/** Drive real Flow position textures and read back the normal mesh shader, with
 * the particle sprites hidden so their colors cannot produce a passing test. */
export function verifyStirField() {
  const width = 320, height = 240;
  const renderer = new WebGLRenderer({ antialias: false });
  renderer.setSize(width, height, false);
  const scene = new Scene();
  const camera = createParticleCamera();
  const config = validateConfig({ mode: 'flow', formation: 'vortex', count: 2048, seed: 3157112742,
    backgroundMode: 'mesh', backgroundMotion: 'stir', backgroundInfluence: 1, tiltX: 0, tiltY: 0,
    background: '#072643', backgroundEnd: '#43d0b3', backgroundAccent: '#aa41d2' });
  const particles = createParticleScene(config);
  const positions = new Float32Array(particles.width * particles.height * 4);
  const texture = new DataTexture(positions, particles.width, particles.height, RGBAFormat, FloatType);
  // Hold the water clock fixed while testing spatial displacement of its bands.
  const water = new DataTexture(new Float32Array([1.1, 0.9, 12, 0.5]), 1, 1, RGBAFormat, FloatType);
  water.needsUpdate = true;
  const background = createParticleBackground(scene, renderer);
  frameParticleCamera(camera, width / height, config);
  updateParticleAppearance(particles, renderer, camera, config, 1);
  camera.updateMatrixWorld();
  particles.uniforms.positions.value = texture;
  particles.uniforms.flowRippleState.value = water;
  background.bindParticles(particles);
  background.update(config);

  // Two packets pass the same x with equal and opposite horizontal velocities.
  // Both paths are present in every frame. A global swirl or mean vector fails.
  const seeds = particles.points.geometry.getAttribute('seed');
  function setPositions(offset: number, age: number) {
    for (let p = 0; p < positions.length / 4; p++) {
      const direction = Math.floor(p / 8) % 2 === 0 ? 1 : -1;
      positions[4 * p] = direction * offset + (seeds.getX(p) - 0.5) * 0.35;
      positions[4 * p + 1] = direction * 1.15 + (seeds.getY(p) - 0.5) * 0.25;
      positions[4 * p + 2] = 0;
      positions[4 * p + 3] = age;
    }
    texture.needsUpdate = true;
    renderer.initTexture(texture);
  }
  function step(offset: number, age: number, dt = 0.125) {
    setPositions(offset, age);
    background.prepareStir(camera, dt);
  }
  function frame() {
    renderer.render(scene, camera);
    const gl = renderer.getContext();
    const result = new Uint8Array(width * height * 4);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, result);
    check(gl.getError() === gl.NO_ERROR, 'GPU error while measuring Stir');
    return result;
  }
  function influence(value: number) {
    config.backgroundInfluence = value;
    background.update(config);
    background.prepareStir(camera);
  }
  function energy(base: Uint8Array, stirred: Uint8Array, test: (x: number, y: number) => boolean) {
    let sum = 0, samples = 0;
    for (let y = 0; y < height; y += 2) for (let x = 0; x < width; x += 2) {
      if (!test(x, y)) continue;
      const i = 4 * (width * y + x);
      for (let c = 0; c < 3; c++) sum += Math.abs(base[i + c] - stirred[i + c]);
      samples++;
    }
    return sum / (3 * samples);
  }
  function changedPixels(base: Uint8Array, stirred: Uint8Array) {
    let count = 0;
    for (let i = 0; i < base.length; i += 4) {
      const delta = Math.max(Math.abs(base[i] - stirred[i]), Math.abs(base[i + 1] - stirred[i + 1]), Math.abs(base[i + 2] - stirred[i + 2]));
      if (delta > 1) count++;
    }
    return count;
  }
  // Each packet only moves horizontally. For every RGB sample, find its
  // source color in the original row, then take the median signed travel.
  function signedShift(base: Uint8Array, stirred: Uint8Array, cy: number, maxDistance = width) {
    const shifts: number[] = [];
    for (let y = Math.round(cy) - 7; y <= Math.round(cy) + 7; y += 2) {
      for (let x = width / 2 - 18; x <= width / 2 + 18; x += 2) {
        const i = 4 * (width * y + x);
        let bestError = Infinity, bestShift = 0;
        for (let shift = Math.max(-maxDistance, x - (width - 1)); shift <= Math.min(x, maxDistance); shift++) {
          const j = i - 4 * shift;
          const error = Math.abs(stirred[i] - base[j]) + Math.abs(stirred[i + 1] - base[j + 1])
            + Math.abs(stirred[i + 2] - base[j + 2]);
          if (error < bestError || (error === bestError && Math.abs(shift) < Math.abs(bestShift))) {
            bestError = error;
            bestShift = shift;
          }
        }
        shifts.push(bestShift);
      }
    }
    shifts.sort((a, b) => a - b);
    return shifts[Math.floor(shifts.length / 2)];
  }
  try {
    background.update({ ...config, backgroundMotion: 'off' });
    const base = frame();
    background.update(config);
    setPositions(-0.65, 2);
    background.prepareStir(camera);
    for (let i = 1; i <= 8; i++) step(-0.65 + i * 0.10, 2 + i / 8);
    const swept = frame();
    const top = height * (0.5 + 1.15 / (18 * Math.tan(43 * Math.PI / 360)));
    const right = signedShift(base, swept, top), left = signedShift(base, swept, height - top);
    check(right > 1 && left < -1, `Opposing sweeps did not drag both boundaries in their direction (right ${right.toFixed(2)}, left ${left.toFixed(2)} px)`);
    const near = (x: number, y: number) => Math.abs(x - width / 2) < width * 0.09
      && Math.min(Math.abs(y - top), Math.abs(y - height + top)) < height * 0.055;
    const far = (x: number) => x < width * 0.18 || x > width * 0.82;
    const peak = energy(base, swept, near);
    const distant = energy(base, swept, far);
    check(peak > 1 && distant < 0.15, `Stir field must be visible locally and quiet at a distance (near ${peak}, far ${distant})`);

    // Advance the normal projected camera through intermediate drag positions.
    // The scene stays paused; each edit should reproject the same history.
    for (const positionX of [0.08, 0.16, 0.24, 0.32]) {
      frameParticleCamera(camera, width / height, { ...config, positionX });
      background.update({ ...config, positionX });
      background.prepareStir(camera);
    }
    const moved = frame(), dx = width * 0.32;
    const vacated = energy(base, moved, near);
    const relocated = energy(base, moved, (x, y) => near(x - dx, y));
    check(vacated < 0.2 && relocated > 1, `Placement left a streak or lost the fold (old ${vacated}, new ${relocated})`);
    frameParticleCamera(camera, width / height, config);
    background.update(config);
    background.prepareStir(camera);
    check(energy(swept, frame(), () => true) < 0.01, 'Moving Stir home changed its history');

    influence(0.35);
    const subtle = frame();
    const low = energy(base, subtle, near);
    check(changedPixels(base, subtle) < 0.8 * changedPixels(base, swept), 'Higher influence did not broaden the fold');
    check(low > 0.05 && low < 0.9 * peak, `Particle influence did not control the fold (low ${low}, high ${peak})`);
    influence(1);
    // The packets remain still. A half-second-old pass should leave a weaker
    // fold. Once the last moving segment ages out, the original mesh returns.
    for (let i = 1; i <= 4; i++) step(0.15, 3 + i / 8);
    const lingering = energy(base, frame(), near);
    check(lingering > 0.04 && lingering < peak, `Fold did not linger and relax (peak ${peak}, half-second ${lingering})`);
    for (let i = 5; i <= 10; i++) step(0.15, 3 + i / 8);
    check(energy(base, frame(), () => true) < 0.01, 'Fold survived the stationary one-second history');
    // Teleport the particles and wrap their ages in a single GPU update.
    step(-1.1, 0.05);
    check(energy(base, frame(), () => true) < 0.01, 'Respawn teleport painted a false stroke');
    step(-0.95, 0.175);
    influence(0);
    check(energy(base, frame(), () => true) === 0, 'Zero influence differs from the original mesh');
    const combined = { ...config, backgroundInfluence: 1, backgroundRipples: true };
    background.bindParticles(particles);
    background.update(combined);
    step(0.1, 2, 0);
    for (let i = 1; i <= 8; i++) step(0.1 + i * 0.005, 2 + i / 8);
    const bentBands = frame();
    // Same particle positions, wave phase and source shape, with empty history.
    background.bindParticles(particles);
    background.update(combined);
    background.prepareStir(camera);
    const bands = frame();
    check(energy(bands, base, near) > 5, 'Enabling ripples failed to emit colored bands');
    // Search less than a wavelength so a repeated color on the next band
    // cannot be mistaken for the source of a slowly moving crease.
    const upperBand = signedShift(bands, bentBands, top, 12);
    const lowerBand = signedShift(bands, bentBands, height - top, 12);
    check(upperBand > 1 && lowerBand < -1,
      `Opposing sweeps must drag ripple colors in opposite directions (upper ${upperBand}, lower ${lowerBand})`);
    check(energy(bands, bentBands, far) < 0.15, 'Local stirring disturbed distant ripple bands');
    return `right ${right.toFixed(1)} px, left ${left.toFixed(1)} px, nearby RGB change ${peak.toFixed(2)}, after 0.5 s ${lingering.toFixed(2)}, distant ${distant.toFixed(2)}, ripple band shifts ${upperBand} and ${lowerBand} px`;
  } finally {
    background.dispose();
    disposeParticleScene(particles);
    texture.dispose();
    water.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }
}

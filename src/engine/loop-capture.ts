import * as THREE from 'three';
import { createParticleBackground } from './background';
import { validateConfig, type ParticleConfig } from './config';
import { createParticleCamera, createParticleScene, disposeParticleScene, frameParticleCamera, updateParticleAppearance } from './particle-scene';

export interface LoopCaptureSize {
  /** Output dimensions, in physical pixels, matching the preview aspect ratio. */
  width: number;
  height: number;
  /** Width in CSS pixels of the preview whose particle sizes are being reproduced. */
  previewWidth: number;
}

/** Render one reproducible period, independently of the live scene and wall clock. */
export function createLoopCapture(input: ParticleConfig, size: LoopCaptureSize) {
  const { width, height, previewWidth } = size;
  if (!Number.isSafeInteger(width) || width < 1 || !Number.isSafeInteger(height) || height < 1 || !Number.isFinite(previewWidth) || previewWidth <= 0) {
    throw new Error('The export needs a visible preview and positive pixel dimensions.');
  }
  const config = validateConfig({ ...input, mode: 'loop' });
  const readback = document.createElement('canvas');
  readback.width = width;
  readback.height = height;
  const bitmap = readback.getContext('2d', { willReadFrequently: true });
  if (!bitmap) throw new Error('The browser could not create a canvas for GIF export.');
  // Canvas2D copies WebGL into top-down straight-alpha RGBA. Copy, rather than
  // source-over, also clears residual pixels between transparent animation frames.
  bitmap.globalCompositeOperation = 'copy';

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, powerPreference: 'high-performance' });
  } catch {
    throw new Error('The browser could not open a WebGL context for GIF export.');
  }
  const scene = new THREE.Scene();
  const camera = createParticleCamera();
  const particles = createParticleScene(config);
  const background = createParticleBackground(scene, renderer);
  let disposed = false;
  function dispose() {
    if (disposed) return;
    disposed = true;
    background.dispose();
    disposeParticleScene(particles);
    scene.clear();
    renderer.dispose();
    renderer.forceContextLoss();
    readback.width = readback.height = 0;
  }
  try {
    renderer.setSize(width, height, false);
    frameParticleCamera(camera, width / height, config);
    updateParticleAppearance(particles, renderer, camera, config, width / previewWidth);
    background.bindParticles(particles);
    background.update(config);
    scene.add(particles.points);
  } catch (error) {
    dispose();
    throw error;
  }

  return {
    /** Each result is an independent RGBA buffer, safe to transfer to an encoder. */
    renderFrame(index: number, frameCount: number): Uint8ClampedArray<ArrayBuffer> {
      if (disposed) throw new Error('The GIF capture has already closed.');
      if (!Number.isSafeInteger(frameCount) || frameCount < 1 || !Number.isSafeInteger(index) || index < 0 || index >= frameCount) {
        throw new RangeError('The frame index must be within the animation period.');
      }
      // The frame after the last sample is precisely frame zero. Including it in
      // the GIF would hold that pose for two frames at every loop boundary.
      particles.uniforms.phase.value = index / frameCount * Math.PI * 2;
      background.prepareStir(camera);
      renderer.render(scene, camera);
      if (renderer.getContext().isContextLost()) throw new Error('The graphics context was interrupted during GIF export.');
      bitmap.drawImage(renderer.domElement, 0, 0);
      return bitmap.getImageData(0, 0, width, height).data;
    },
    dispose,
  };
}

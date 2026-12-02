import * as THREE from 'three';
import { GPUComputationRenderer, type Variable } from 'three/addons/misc/GPUComputationRenderer.js';
import { loopPhase, usesBackgroundRipples, validateConfig, type ParticleConfig } from './config';
import { positionShader, velocityShader } from './shaders';
import { createParticleBackground } from './background';
import { createFlowRipple } from './flow-ripple';
import { createParticleCamera, createParticleScene, disposeParticleScene, frameParticleCamera, updateParticleAppearance, type ParticleScene } from './particle-scene';
export { DEFAULT_CONFIG, validateConfig, parsePreset } from './config';
export type { ParticleConfig, Formation } from './config';

export interface ParticleStats {
  fps: number;
  time: number;
  running: boolean;
  mode: 'flow' | 'loop';
  count: number;
  simulationSupported: boolean;
}
export interface ParticleFlow {
  update(patch: Partial<ParticleConfig>): void;
  play(): void;
  pause(): void;
  restart(): void;
  getConfig(): ParticleConfig;
  getStats(): ParticleStats;
  destroy(): void;
}

/** A standalone effect. The container must have a nonzero width and height.
 * Emits `particleflow:stats` and `particleflow:warning` CustomEvents on the container.
 */
export function createParticleFlow(container: HTMLElement, input: Partial<ParticleConfig> = {}): ParticleFlow {
  let config = validateConfig(input);
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, powerPreference: 'high-performance' });
  } catch {
    throw new Error('WebGL is unavailable. Enable hardware acceleration or try a browser that supports WebGL 2.');
  }
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-label', 'Generative particle animation');
  canvas.setAttribute('role', 'img');
  Object.assign(canvas.style, { display: 'block', width: '100%', height: '100%', touchAction: 'pan-y' });
  container.append(canvas);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const scene = new THREE.Scene();
  const background = createParticleBackground(scene, renderer);
  const camera = createParticleCamera();
  let particles: ParticleScene;
  let gpu: GPUComputationRenderer | undefined;
  const computeMaterials = new Set<THREE.Material>();
  let positionVariable: Variable | undefined;
  let velocityVariable: Variable | undefined;
  let flowRipple: ReturnType<typeof createFlowRipple> | undefined;
  let rippleVisible = false;
  let simulationSupported = renderer.extensions.has('EXT_color_buffer_float');
  let uniforms: Record<string, THREE.IUniform>;
  let destroyed = false;
  let contextLost = false;
  let time = 0;
  let accumulator = 0;
  let lastFrame = 0;
  let raf = 0;
  let visible = true;
  let fps = 0;
  let frameCount = 0;
  let sampleStart = 0;
  const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
  let playing = !motionPreference.matches;
  const pointerPosition = new THREE.Vector3(1000, 1000, 0);
  let pointerInside = false;
  const raycaster = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  const pointerNdc = new THREE.Vector2();
  const fixedStep = 1 / 60;
  const warn = (message: string) => queueMicrotask(() => {
    if (!destroyed) container.dispatchEvent(new CustomEvent('particleflow:warning', { detail: message }));
  });
  function isActive() { return playing && visible && !document.hidden && !destroyed && !contextLost; }
  function getStats(): ParticleStats {
    return { fps, time, running: isActive(), mode: config.mode, count: config.count, simulationSupported };
  }
  function emitStats() { container.dispatchEvent(new CustomEvent('particleflow:stats', { detail: getStats() })); }
  function syncUniforms() {
    updateParticleAppearance(particles, renderer, camera, config, renderer.getPixelRatio());
    background.update(config);
    const rippleSelected = usesBackgroundRipples(config);
    rippleVisible = rippleSelected && !config.transparent && config.backgroundMode !== 'solid' && config.backgroundInfluence > 0;
    if (!rippleSelected) uniforms.flowRippleState.value = null;
  }
  function setPhase() {
    const p = config.mode === 'loop' ? loopPhase(time, config.duration) : time * 0.36;
    uniforms.phase.value = p;
  }
  function disposeParticles() {
    flowRipple?.dispose();
    flowRipple = undefined;
    if (particles) {
      scene.remove(particles.points);
      disposeParticleScene(particles);
    }
    for (const computeMaterial of computeMaterials) computeMaterial.dispose();
    computeMaterials.clear();
    gpu?.dispose();
    gpu = undefined;
    positionVariable = undefined;
    velocityVariable = undefined;
  }
  function buildParticles() {
    disposeParticles();
    time = 0; accumulator = 0; fps = 0;
    particles = createParticleScene(config);
    background.bindParticles(particles);
    const { width, height } = particles;
    uniforms = particles.uniforms;
    uniforms.pointerPosition.value = pointerPosition;
    scene.add(particles.points);
    if (config.mode === 'flow' && !simulationSupported) {
      config = { ...config, mode: 'loop' };
      warn('GPU simulation is unavailable on this device. Procedural Loop mode is available and has been selected.');
    }
    syncUniforms();
    if (config.mode === 'flow') {
      gpu = new GPUComputationRenderer(width, height, renderer);
      // The addon disposes its textures/targets but not its shader materials.
      // Capture its public render passes, including the internal copy material.
      const doRenderTarget = gpu.doRenderTarget.bind(gpu);
      gpu.doRenderTarget = (computeMaterial, output) => {
        computeMaterials.add(computeMaterial);
        doRenderTarget(computeMaterial, output);
      };
      const p = gpu.createTexture();
      const v = gpu.createTexture();
      const initialPositions = p.image.data as Float32Array;
      for (let i = 3; i < initialPositions.length; i += 4) initialPositions[i] = -1;
      positionVariable = gpu.addVariable('texturePosition', positionShader, p);
      velocityVariable = gpu.addVariable('textureVelocity', velocityShader, v);
      for (const variable of [positionVariable, velocityVariable]) {
        computeMaterials.add(variable.material);
        gpu.setVariableDependencies(variable, [positionVariable, velocityVariable]);
        Object.assign(variable.material.uniforms, uniforms);
      }
      let error: string | null;
      try {
        error = gpu.init();
      } finally {
        gpu.doRenderTarget = doRenderTarget;
      }
      if (error) {
        simulationSupported = false;
        buildParticles();
        return;
      }
      gpu.compute(); // Initialize from the exact same GPU target field used in Loop.
      uniforms.positions.value = gpu.getCurrentRenderTarget(positionVariable).texture;
    }
    setPhase();
  }
  function render(elapsedSeconds = 0) {
    if (destroyed || contextLost) return;
    setPhase();
    background.prepareStir(camera, elapsedSeconds);
    renderer.render(scene, camera);
  }
  function tick(now: number) {
    raf = 0;
    if (!isActive()) return;
    const elapsed = lastFrame ? Math.min((now - lastFrame) / 1000, 0.1) : 0;
    lastFrame = now;
    if (config.mode === 'flow' && gpu && positionVariable && velocityVariable) {
      accumulator += elapsed * config.speed;
      let steps = 0;
      while (accumulator >= fixedStep && steps < 8) {
        time += fixedStep;
        setPhase();
        uniforms.dt.value = fixedStep;
        uniforms.pointerForce.value = pointerInside && config.pointer !== 'off'
          ? config.pointerStrength * (config.pointer === 'attract' ? 1 : -1) : 0;
        if (rippleVisible) {
          flowRipple ??= createFlowRipple(gpu, uniforms.flowRippleState, fixedStep);
          // The position pass below reads this exact velocity buffer.
          flowRipple.advance(gpu.getCurrentRenderTarget(velocityVariable).texture);
        }
        gpu.compute();
        accumulator -= fixedStep;
        steps++;
      }
      if (steps === 8) accumulator = 0;
      uniforms.positions.value = gpu.getCurrentRenderTarget(positionVariable).texture;
    } else time += elapsed;
    render(elapsed);
    frameCount++;
    if (now - sampleStart >= 1000) {
      fps = Math.round(frameCount * 1000 / (now - sampleStart));
      sampleStart = now; frameCount = 0;
      emitStats();
    }
    raf = requestAnimationFrame(tick);
  }
  function schedule() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0; lastFrame = 0; sampleStart = performance.now(); frameCount = 0;
    if (isActive()) raf = requestAnimationFrame(tick);
    else fps = 0;
    emitStats();
  }
  function resize() {
    const { width, height } = container.getBoundingClientRect();
    if (!width || !height) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    frameParticleCamera(camera, width / height, config);
    if (uniforms) uniforms.pixelRatio.value = renderer.getPixelRatio();
    render();
  }
  function pointerMove(event: PointerEvent) {
    if (config.mode === 'loop' || config.pointer === 'off') return;
    const rect = canvas.getBoundingClientRect();
    pointerNdc.set((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1);
    camera.updateMatrixWorld();
    raycaster.setFromCamera(pointerNdc, camera);
    if (raycaster.ray.intersectPlane(plane, pointerPosition)) {
      particles.points.worldToLocal(pointerPosition);
      pointerInside = true;
    }
  }
  function pointerLeave() { pointerInside = false; }
  function onReducedMotion() { if (motionPreference.matches) { playing = false; schedule(); } }
  function onContextLost(event: Event) {
    event.preventDefault(); contextLost = true; schedule();
    warn('The graphics context was interrupted. The animation will resume when the browser restores it.');
  }
  function onContextRestored() { contextLost = false; buildParticles(); resize(); schedule(); }
  try { buildParticles(); } catch (error) {
    disposeParticles(); background.dispose(); renderer.dispose(); canvas.remove(); throw error;
  }
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(container);
  const intersectionObserver = new IntersectionObserver(entries => {
    visible = entries[0].isIntersecting; schedule();
  });
  intersectionObserver.observe(container);
  document.addEventListener('visibilitychange', schedule);
  motionPreference.addEventListener('change', onReducedMotion);
  canvas.addEventListener('pointermove', pointerMove);
  canvas.addEventListener('pointerleave', pointerLeave);
  canvas.addEventListener('webglcontextlost', onContextLost);
  canvas.addEventListener('webglcontextrestored', onContextRestored);
  resize(); schedule();
  return {
    update(patch) {
      if (destroyed) throw new Error('This particle effect has been destroyed. Create a new instance.');
      const next = validateConfig(patch, config);
      const rebuild = ['count', 'seed', 'mode', 'formation'].some(key => next[key as keyof ParticleConfig] !== config[key as keyof ParticleConfig]);
      config = next;
      if (rebuild) { pointerInside = false; buildParticles(); }
      else syncUniforms();
      render(); emitStats();
    },
    play() { if (!destroyed) { playing = true; schedule(); } },
    pause() { if (!destroyed) { playing = false; schedule(); } },
    restart() { if (!destroyed) { buildParticles(); render(); schedule(); } },
    getConfig: () => ({ ...config }),
    getStats,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      cancelAnimationFrame(raf);
      resizeObserver.disconnect(); intersectionObserver.disconnect();
      document.removeEventListener('visibilitychange', schedule);
      motionPreference.removeEventListener('change', onReducedMotion);
      canvas.removeEventListener('pointermove', pointerMove);
      canvas.removeEventListener('pointerleave', pointerLeave);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
      disposeParticles(); background.dispose(); renderer.dispose(); renderer.forceContextLoss(); canvas.remove();
    },
  };
}

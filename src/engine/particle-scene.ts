import * as THREE from 'three';
import { createSeeds, formations, type ParticleConfig } from './config';
import { fragmentShader, vertexShader } from './shaders';

/** The preview and offline Loop renderer share the same sampling, colors, projection and dot sizing. */
export function createParticleScene(config: ParticleConfig) {
  const width = 256;
  const height = Math.ceil(config.count / width);
  const seeds = createSeeds(width * height, config.seed);
  const seedTexture = new THREE.DataTexture(seeds, width, height, THREE.RGBAFormat, THREE.FloatType);
  seedTexture.needsUpdate = true;

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(config.count * 3), 3));
  geometry.setAttribute('seed', new THREE.BufferAttribute(seeds.subarray(0, config.count * 4), 4));
  const references = new Float32Array(config.count * 2);
  for (let i = 0; i < config.count; i++) {
    references[i * 2] = (i % width + 0.5) / width;
    references[i * 2 + 1] = (Math.floor(i / width) + 0.5) / height;
  }
  geometry.setAttribute('reference', new THREE.BufferAttribute(references, 2));

  const uniforms: Record<string, THREE.IUniform> = Object.fromEntries([
    'phase', 'formation', 'shapeScale', 'depth', 'ringCount', 'spacing', 'thickness', 'amplitude',
    'frequency', 'twist', 'radius', 'turbulence', 'noiseScale', 'swirl', 'shapeHold', 'dt', 'loopMode',
    'pointSize', 'sizeVariation', 'pixelRatio', 'gradientMode', 'opacity', 'glow', 'pointerForce', 'pointerRadius',
  ].map(name => [name, { value: 0 }]));
  Object.assign(uniforms, {
    seedTexture: { value: seedTexture }, positions: { value: seedTexture },
    flowRippleState: { value: null },
    pointerPosition: { value: new THREE.Vector3() },
    colorA: { value: new THREE.Color() }, colorB: { value: new THREE.Color() }, colorC: { value: new THREE.Color() },
  });
  const material = new THREE.ShaderMaterial({
    uniforms, vertexShader, fragmentShader, transparent: true,
    depthWrite: false, depthTest: false, blending: THREE.NormalBlending,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  return { width, height, seedTexture, points, uniforms };
}

export type ParticleScene = ReturnType<typeof createParticleScene>;

export function disposeParticleScene(particles: ParticleScene) {
  particles.points.geometry.dispose();
  particles.points.material.dispose();
  particles.seedTexture.dispose();
}

export function createParticleCamera() {
  const camera = new THREE.PerspectiveCamera(43, 1, 0.1, 100);
  camera.position.z = 9;
  return camera;
}

export function frameParticleCamera(camera: THREE.PerspectiveCamera, aspect: number, config: ParticleConfig) {
  camera.position.z = aspect < 1 ? 9 / aspect : 9;
  camera.zoom = config.zoom;
  // Shift the whole projection. Near and far particles travel the same screen
  // distance, and pointer rays use the matching inverse projection matrix.
  camera.setViewOffset(aspect, 1, -config.positionX * aspect, -config.positionY, aspect, 1);
}

export function updateParticleAppearance(
  particles: ParticleScene, renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera,
  config: ParticleConfig, pixelsPerCssPixel: number,
) {
  const { points, uniforms } = particles;
  const mapping: Record<string, number> = {
    formation: formations.indexOf(config.formation), shapeScale: config.scale, depth: config.depth,
    ringCount: config.rings, spacing: config.spacing, thickness: config.thickness,
    amplitude: config.amplitude, frequency: config.frequency, twist: config.twist, radius: config.radius,
    turbulence: config.turbulence, noiseScale: config.noiseScale, swirl: config.swirl, shapeHold: config.shapeHold,
    loopMode: config.mode === 'loop' ? 1 : 0, pointSize: config.size * (1 + config.glow * 0.8),
    sizeVariation: config.sizeVariation, opacity: config.opacity, glow: config.glow,
    gradientMode: ['radius', 'height', 'depth'].indexOf(config.gradient),
    pixelRatio: pixelsPerCssPixel, pointerRadius: config.pointerRadius,
  };
  for (const [name, value] of Object.entries(mapping)) uniforms[name].value = value;
  for (const name of ['colorA', 'colorB', 'colorC'] as const) (uniforms[name].value as THREE.Color).set(config[name]);
  renderer.setClearColor(config.background, config.transparent ? 0 : 1);
  points.rotation.set(THREE.MathUtils.degToRad(config.tiltX), THREE.MathUtils.degToRad(config.tiltY), 0);
  points.updateMatrixWorld();
  frameParticleCamera(camera, camera.aspect, config);
}

import { Color, Matrix4, Mesh, PlaneGeometry, Scene, ShaderMaterial, Vector2 } from 'three';
import { backgroundFragment, movingBackgroundVertex, stillBackgroundVertex } from './background-shaders';
import type { ParticleConfig } from './config';
import type { ParticleScene } from './particle-scene';

const responses = { off: 0, spin: 1, ripple: 2, wave: 3, fold: 4, drift: 5 };
const formationResponse = { rings: 'ripple', waves: 'wave', ribbons: 'fold', vortex: 'spin', cloud: 'drift' } as const;

// The first two pairs span opposing vortex arms. The last pair spans different
// heights/depths on a sheet or a ribbon. Match real seeds so every probe is a dot.
const probeTargets = [
  [0.12, 0.65, 0.44], [0.62, 0.65, 0.44],
  [0.37, 0.65, 0.44], [0.87, 0.65, 0.44],
  [0.28, 0.18, 0.18], [0.72, 0.83, 0.82],
];

function findProbeUvs(particles: ParticleScene): Vector2[] {
  const seeds = particles.points.geometry.getAttribute('seed');
  // Every supported density includes this prefix, so editing count keeps the drivers.
  const candidates = Math.min(512, seeds.count);
  return probeTargets.map(([x, y, z]) => {
    let nearest = 0;
    let bestDistance = Infinity;
    for (let i = 0; i < candidates; i++) {
      const dx = seeds.getX(i) - x;
      const dy = seeds.getY(i) - y;
      const dz = seeds.getZ(i) - z;
      const distance = 2 * dx * dx + dy * dy + 0.4 * dz * dz;
      if (distance < bestDistance) {
        nearest = i;
        bestDistance = distance;
      }
    }
    return new Vector2((nearest % particles.width + 0.5) / particles.width,
      (Math.floor(nearest / particles.width) + 0.5) / particles.height);
  });
}

export function createParticleBackground(scene: Scene) {
  const uniforms = {
    startColor: { value: new Color() },
    endColor: { value: new Color() },
    accentColor: { value: new Color() },
    mode: { value: 0 },
    angle: { value: 0 },
    aspect: { value: 1 },
    ditherStrength: { value: 0 },
    grain: { value: 0 },
    response: { value: 0 },
    influence: { value: 0 },
    placement: { value: new Vector2() },
    probeUv: { value: [] as Vector2[] },
    particleWorld: { value: new Matrix4() },
  };
  const materialOptions = { uniforms, depthTest: false, depthWrite: false, toneMapped: false, fragmentShader: backgroundFragment };
  const still = new ShaderMaterial({ ...materialOptions, vertexShader: stillBackgroundVertex });
  const movingOptions = { ...materialOptions, vertexShader: movingBackgroundVertex };
  const moving = new ShaderMaterial({ ...movingOptions, uniforms: { ...uniforms }, defines: { PARTICLE_RESPONSE: 1 } });
  const pulsing = new ShaderMaterial({ ...movingOptions, uniforms: { ...uniforms }, defines: { PARTICLE_RESPONSE: 1, FORMATION_PULSE: 1 } });
  const geometry = new PlaneGeometry(2, 2);
  const quad = new Mesh(geometry, still);
  quad.frustumCulled = false;
  quad.renderOrder = -1;
  quad.visible = false;
  quad.onBeforeRender = (_renderer, _scene, camera) => {
    const projection = camera.projectionMatrix.elements;
    uniforms.aspect.value = projection[5] / projection[0];
  };
  scene.add(quad);
  return {
    bindParticles(particles: ParticleScene) {
      // Share the actual uniform objects: positions changes ping-pong target every
      // simulation step, and phase advances separately for random-access GIF frames.
      Object.assign(moving.uniforms, particles.uniforms);
      Object.assign(pulsing.uniforms, particles.uniforms);
      uniforms.particleWorld.value = particles.points.matrixWorld;
      uniforms.probeUv.value = findProbeUvs(particles);
    },
    update(config: ParticleConfig) {
      const fill = config.backgroundMode;
      const response = config.backgroundMotion === 'formation' ? formationResponse[config.formation] : config.backgroundMotion;
      quad.visible = !config.transparent && (fill !== 'solid' || config.backgroundGrain > 0);
      const reactive = fill !== 'solid' && response !== 'off' && config.backgroundInfluence > 0;
      const pulse = config.backgroundMotion === 'formation' && config.backgroundRipples;
      quad.material = reactive ? (pulse ? pulsing : moving) : still;
      uniforms.placement.value.set(config.positionX, -config.positionY);
      uniforms.startColor.value.set(config.background);
      uniforms.endColor.value.set(config.backgroundEnd);
      uniforms.accentColor.value.set(config.backgroundAccent);
      uniforms.mode.value = ['solid', 'linear', 'radial', 'mesh'].indexOf(fill);
      uniforms.angle.value = config.backgroundAngle * Math.PI / 180;
      uniforms.ditherStrength.value = config.backgroundDither && fill !== 'solid' ? 1 : 0;
      uniforms.grain.value = config.backgroundGrain;
      uniforms.response.value = responses[response];
      uniforms.influence.value = config.backgroundInfluence;
    },
    dispose() {
      quad.removeFromParent();
      geometry.dispose();
      still.dispose();
      moving.dispose();
      pulsing.dispose();
    },
  };
}

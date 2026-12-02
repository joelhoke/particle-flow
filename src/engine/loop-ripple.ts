import {
  Camera, Mesh, NearestFilter, NoBlending, PlaneGeometry, ShaderMaterial,
  type Texture, type WebGLRenderer, WebGLRenderTarget,
} from 'three';
import type { ParticleConfig } from './config';
import type { ParticleScene } from './particle-scene';
import { sampledField } from './shaders';

// One row describes a complete period. Ordinary RGBA8 also works on devices
// that can render procedural Loop but cannot render floating-point textures.
const intervals = 96;
const samples = 48;
const codec = /* glsl */`
  vec2 packUnit(float x) {
    float n = floor(clamp(x, 0.0, 1.0) * 65535.0 + 0.5);
    return vec2(floor(n / 256.0), mod(n, 256.0)) / 255.0;
  }
  float unpackUnit(vec2 rg) { return dot(rg, vec2(65280.0, 255.0)) / 65535.0; }
`;
const vertexShader = 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }';
const segmentShader = /* glsl */`
  ${sampledField}
  ${codec}
  void main() {
    int j = int(gl_FragCoord.x);
    float a = TAU * float(j) / ${intervals}.0;
    float b = TAU * float((j + 1) % ${intervals}) / ${intervals}.0;
    float squaredTravel = 0.0;
    for (int i = 0; i < ${samples}; i++) {
      vec4 seed = texelFetch(seedTexture, ivec2(i, 0), 0);
      vec3 delta = targetPositionAt(seed, b) - targetPositionAt(seed, a);
      squaredTravel += dot(delta, delta);
    }
    float distance = sqrt(squaredTravel / ${samples}.0);
    gl_FragColor = vec4(packUnit(sqrt(distance / 16.0)), 0.0, 1.0);
  }
`;
const progressShader = /* glsl */`
  ${codec}
  uniform sampler2D segments;
  uniform float duration;
  float distanceAt(int j) {
    float v = unpackUnit(texelFetch(segments, ivec2((j + ${intervals}) % ${intervals}, 0), 0).rg);
    return 16.0 * v * v;
  }
  void main() {
    int j = int(gl_FragCoord.x);
    float total = 0.0, traveled = 0.0;
    for (int i = 0; i < ${intervals}; i++) {
      float d = distanceAt(i);
      total += d;
      if (i < j) traveled += d;
    }
    float cycles = total * 1.8;
    float crests = 3.0 * clamp(floor(cycles / 3.0 + 0.5), 1.0, 85.0);
    if (j == ${intervals}) {
      // A lap must end on the same color as well as the same wave phase.
      // Fit complete three-color sequences to the actual distance traveled.
      float pitchScale = clamp(cycles / crests, 0.05, 1.50);
      gl_FragColor = vec4(packUnit(pitchScale / 2.0), 0.0, crests / 255.0);
      return;
    }
    float localDistance = 0.5 * (distanceAt(j - 1) + distanceAt(j));
    float speed = localDistance * ${intervals}.0 / duration;
    float strength = speed / (speed + 0.12);
    strength *= smoothstep(0.0, 0.4, cycles);
    gl_FragColor = vec4(packUnit(traveled / max(total, 0.000001)), strength, 1.0);
  }
`;

/** Read travel, source strength and wavelength at any phase, including for random-access GIF frames. */
export const loopRippleDriver = /* glsl */`
  ${codec}
  uniform sampler2D loopRippleState;
  vec3 loopRippleMotion(float t) {
    float sampleIndex = fract(t / TAU) * ${intervals}.0;
    int j = min(int(sampleIndex), ${intervals - 1});
    vec4 a = texelFetch(loopRippleState, ivec2(j, 0), 0);
    vec4 b = texelFetch(loopRippleState, ivec2((j + 1) % ${intervals}, 0), 0);
    vec4 meta = texelFetch(loopRippleState, ivec2(${intervals}, 0), 0);
    float u = fract(sampleIndex);
    float progress = mix(unpackUnit(a.rg), j == ${intervals - 1} ? 1.0 : unpackUnit(b.rg), u);
    return vec3(progress * round(meta.a * 255.0), mix(a.b, b.b, u), 2.0 * unpackUnit(meta.rg));
  }
`;

// Only terms used by the particle paths or by the source-strength conversion.
// Moving the group, tilting the camera and editing its palette reuse the curve.
const motionKeys = [
  'formation', 'scale', 'rings', 'spacing', 'thickness', 'amplitude', 'frequency', 'twist',
  'radius', 'depth', 'turbulence', 'noiseScale', 'shapeHold', 'swirl', 'duration',
] as const satisfies readonly (keyof ParticleConfig)[];

export function createLoopRippleLookup(renderer: WebGLRenderer) {
  const target = (width: number) => new WebGLRenderTarget(width, 1, {
    minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false,
    stencilBuffer: false, generateMipmaps: false,
  });
  const segments = target(intervals);
  const progress = target(intervals + 1);
  const options = { vertexShader, depthTest: false, depthWrite: false, blending: NoBlending, toneMapped: false };
  const measure = new ShaderMaterial({ ...options, fragmentShader: segmentShader });
  const accumulate = new ShaderMaterial({ ...options, fragmentShader: progressShader,
    uniforms: { segments: { value: segments.texture }, duration: { value: 12 } } });
  const quad = new Mesh(new PlaneGeometry(2, 2), measure);
  quad.frustumCulled = false;
  const camera = new Camera();
  let previousConfig: ParticleConfig | undefined;
  let previousParticles: ParticleScene | undefined;
  return {
    update(particles: ParticleScene, config: ParticleConfig): Texture {
      if (previousParticles === particles && previousConfig && motionKeys.every(key => config[key] === previousConfig![key])) {
        return progress.texture;
      }
      const oldTarget = renderer.getRenderTarget();
      const face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
      try {
        // Three caches the uniforms map when linking a material. Rebind its
        // entries in place when a restart replaces the particle seed texture.
        Object.assign(measure.uniforms, particles.uniforms);
        quad.material = measure;
        renderer.setRenderTarget(segments);
        renderer.render(quad, camera);
        accumulate.uniforms.duration.value = config.duration;
        quad.material = accumulate;
        renderer.setRenderTarget(progress);
        renderer.render(quad, camera);
        previousConfig = config;
        previousParticles = particles;
      } finally {
        renderer.setRenderTarget(oldTarget, face, mip);
      }
      return progress.texture;
    },
    dispose() {
      segments.dispose(); progress.dispose();
      quad.geometry.dispose(); measure.dispose(); accumulate.dispose();
    },
  };
}

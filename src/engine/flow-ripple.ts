import { FloatType, NearestFilter, WebGLRenderTarget, type IUniform, type Texture } from 'three';
import type { GPUComputationRenderer } from 'three/addons/misc/GPUComputationRenderer.js';

// Keep the ripple clock on the GPU beside the velocities that moved the dots.
// R tracks travel across the three palette crests. GBA hold strength, emitted reach and eased speed.
const advanceRipple = /* glsl */`
  uniform sampler2D velocity, previous;
  uniform float stepSeconds;
  void main() {
    const int samples = 128;
    float sumSquares = 0.0;
    for (int i = 0; i < samples; ++i) {
      // The random seed distribution starts with the same row at all densities.
      vec3 v = texelFetch(velocity, ivec2(2 * i, 0), 0).xyz;
      sumSquares += dot(v, v);
    }
    float speed = sqrt(sumSquares / float(samples));
    // Three binds a zero texel while the shared state is null, including after reset.
    vec4 last = texelFetch(previous, ivec2(0), 0);
    float responseSeconds = speed > last.a ? 0.13 : 0.28;
    float easedSpeed = mix(last.a, speed, 1.0 - exp(-stepSeconds / responseSeconds));
    // 1.8 wave crests per world unit of group travel. Reversing direction
    // creates outward motion too. Respawn jumps never enter the velocity signal.
    float travel = 1.8 * 0.5 * (last.a + easedSpeed) * stepSeconds;
    float strength = easedSpeed / (0.12 + easedSpeed);
    gl_FragColor = vec4(mod(last.r + travel, 3.0), strength, min(64.0, last.b + travel), easedSpeed);
  }
`;

export function createFlowRipple(gpu: GPUComputationRenderer, state: IUniform<Texture | null>, stepSeconds: number) {
  const options = { type: FloatType, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false };
  const targets = [new WebGLRenderTarget(1, 1, options), new WebGLRenderTarget(1, 1, options)];
  const velocity: IUniform<Texture | null> = { value: null };
  const material = gpu.createShaderMaterial(advanceRipple, { velocity, previous: state, stepSeconds: { value: stepSeconds } });
  let next = 0;
  return {
    advance(velocityTexture: Texture) {
      velocity.value = velocityTexture;
      const target = targets[next];
      gpu.doRenderTarget(material, target);
      state.value = target.texture;
      next = 1 - next;
    },
    dispose() {
      state.value = null;
      material.dispose();
      for (const target of targets) target.dispose();
    },
  };
}

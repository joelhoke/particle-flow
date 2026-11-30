import { Color, Mesh, PlaneGeometry, Scene, ShaderMaterial } from 'three';
import type { ParticleConfig } from './config';

// A clip-space quad keeps the background fixed while the formation tilts or zooms.
export function createParticleBackground(scene: Scene) {
  const uniforms = {
    startColor: { value: new Color() },
    endColor: { value: new Color() },
    mode: { value: 0 },
    angle: { value: 0 },
    aspect: { value: 1 },
    ditherStrength: { value: 0 },
    grain: { value: 0 },
  };
  const material = new ShaderMaterial({
    uniforms,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    vertexShader: `
      varying vec2 screenUv;
      void main() {
        screenUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 screenUv;
      uniform vec3 startColor, endColor;
      uniform float mode, angle, aspect, ditherStrength, grain;
      // Integer noise stays fixed in screen space throughout the entire loop.
      float hashPixel(uvec2 pixel) {
        uint n = pixel.x * 1597334677u ^ pixel.y * 3812015801u;
        n = (n ^ (n >> 16u)) * 2246822519u;
        return float(n ^ (n >> 13u)) / 4294967295.0;
      }
      void main() {
        vec2 extent = vec2(aspect, 1.0);
        vec2 point = (screenUv - 0.5) * extent;
        float t = 0.0;
        if (mode > 1.5) {
          t = 2.0 * length(point) / length(extent);
        } else if (mode > 0.5) {
          vec2 direction = vec2(cos(angle), sin(angle));
          t = 0.5 + dot(point, direction) / dot(extent, abs(direction));
        }
        gl_FragColor = vec4(mix(startColor, endColor, clamp(t, 0.0, 1.0)), 1.0);
        #include <colorspace_fragment>
        // Apply small offsets after display encoding, before 8-bit quantization.
        uvec2 pixel = uvec2(gl_FragCoord.xy);
        float dither = hashPixel(pixel) - 0.5;
        float textureGrain = hashPixel(pixel + uvec2(517u, 233u)) - 0.5;
        gl_FragColor.rgb += vec3(dither * ditherStrength / 255.0 + textureGrain * grain * 0.14);
      }
    `,
  });
  const geometry = new PlaneGeometry(2, 2);
  const quad = new Mesh(geometry, material);
  quad.frustumCulled = false;
  quad.renderOrder = -1;
  quad.visible = false;
  quad.onBeforeRender = (_renderer, _scene, camera) => {
    const projection = camera.projectionMatrix.elements;
    uniforms.aspect.value = projection[5] / projection[0];
  };
  scene.add(quad);
  return {
    update(config: ParticleConfig) {
      quad.visible = !config.transparent && (config.backgroundMode !== 'solid' || config.backgroundGrain > 0);
      uniforms.startColor.value.set(config.background);
      uniforms.endColor.value.set(config.backgroundEnd);
      uniforms.mode.value = ['solid', 'linear', 'radial'].indexOf(config.backgroundMode);
      uniforms.angle.value = config.backgroundAngle * Math.PI / 180;
      uniforms.ditherStrength.value = config.backgroundDither && config.backgroundMode !== 'solid' ? 1 : 0;
      uniforms.grain.value = config.backgroundGrain;
    },
    dispose() {
      quad.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}

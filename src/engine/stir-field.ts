import {
  Camera, LinearFilter, Matrix4, Mesh, NearestFilter, NoBlending, PlaneGeometry, ShaderMaterial,
  Vector2, WebGLRenderTarget, type Texture, type WebGLRenderer,
} from 'three';
import type { ParticleConfig } from './config';
import type { ParticleScene } from './particle-scene';
import { STIR_SAMPLES, type StirHistoryView } from './stir-history';
import { displacementShader, pathShader } from './stir-shaders';

export { stirSampling } from './stir-shaders';

/** Project real trajectories, then reconstruct a smooth vector field at mesh resolution. */
export function createStirField(renderer: WebGLRenderer, particles: ParticleScene) {
  const targetOptions = { generateMipmaps: false, depthBuffer: false, stencilBuffer: false };
  const paths = new WebGLRenderTarget(STIR_SAMPLES, 2, {
    ...targetOptions, minFilter: NearestFilter, magFilter: NearestFilter,
  });
  const field = new WebGLRenderTarget(1, 1, {
    ...targetOptions, minFilter: LinearFilter, magFilter: LinearFilter,
  });
  const aspect = { value: 1 };
  const projection = new Matrix4();
  const options = {
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    blending: NoBlending, depthTest: false, depthWrite: false, toneMapped: false,
  };
  const project = new ShaderMaterial({
    ...options, fragmentShader: pathShader,
    uniforms: {
      ...particles.uniforms, aspect, particleToClip: { value: projection }, duration: { value: 12 },
      history: { value: null }, head: { value: 0 }, rows: { value: 0 }, newestAge: { value: 0 },
    },
  });
  const reconstruct = new ShaderMaterial({
    ...options, fragmentShader: displacementShader,
    uniforms: { aspect, paths: { value: paths.texture }, fieldSize: { value: new Vector2() }, influence: { value: 0 } },
  });
  const quad = new Mesh(new PlaneGeometry(2, 2), project);
  quad.frustumCulled = false;
  const passCamera = new Camera();

  return {
    render(camera: Camera, config: ParticleConfig, history?: StirHistoryView): Texture {
      // Fixed viewport-relative resolution makes preview and export sample the
      // same field regardless of pixel ratio. Costs stay bounded on wide embeds.
      const elements = camera.projectionMatrix.elements;
      aspect.value = elements[5] / elements[0];
      const height = Math.min(72, 128 / aspect.value);
      field.setSize(Math.max(1, Math.round(height * aspect.value)), Math.max(1, Math.round(height)));
      camera.updateWorldMatrix(true, false);
      particles.points.updateWorldMatrix(true, false);
      projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(particles.points.matrixWorld);
      project.uniforms.duration.value = config.duration;
      project.uniforms.history.value = history?.texture ?? null;
      project.uniforms.head.value = history?.head ?? 0;
      project.uniforms.rows.value = history?.count ?? 0;
      project.uniforms.newestAge.value = history?.age ?? 0;
      reconstruct.uniforms.influence.value = config.backgroundInfluence;
      reconstruct.uniforms.fieldSize.value.set(field.width, field.height);

      const oldTarget = renderer.getRenderTarget();
      const face = renderer.getActiveCubeFace(), level = renderer.getActiveMipmapLevel();
      try {
        quad.material = project;
        renderer.setRenderTarget(paths);
        renderer.render(quad, passCamera);
        quad.material = reconstruct;
        renderer.setRenderTarget(field);
        renderer.render(quad, passCamera);
      } finally {
        renderer.setRenderTarget(oldTarget, face, level);
      }
      return field.texture;
    },
    dispose() {
      paths.dispose(); field.dispose();
      quad.geometry.dispose(); project.dispose(); reconstruct.dispose();
    },
  };
}

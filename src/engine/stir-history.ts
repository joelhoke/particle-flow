import {
  Box2, FloatType, NearestFilter, Vector2, WebGLRenderTarget,
  type Texture, type WebGLRenderer,
} from 'three';

export const STIR_SAMPLES = 256;
export const STIR_INTERVAL = 1 / 8;
export const STIR_HISTORY_ROWS = 9;

export interface StirHistoryView {
  readonly texture: Texture;
  /** The newest sampled row. Previous rows wrap around the texture. */
  readonly head: number;
  readonly count: number;
  /** Playback seconds between the newest sampled row and the live positions. */
  readonly age: number;
}

export function createStirHistory(renderer: WebGLRenderer) {
  // Seed indices 0–255 are uniformly distributed over every formation and
  // stay the same at every density. Copy their object-space xyz and lifetime
  // directly on the GPU, before camera framing or manual placement.
  const target = new WebGLRenderTarget(STIR_SAMPLES, STIR_HISTORY_ROWS, {
    type: FloatType, minFilter: NearestFilter, magFilter: NearestFilter,
    generateMipmaps: false, depthBuffer: false,
  });
  const sourceRow = new Box2(new Vector2(0, 0), new Vector2(STIR_SAMPLES, 1));
  const destination = new Vector2();
  let head = -1;
  let count = 0;
  let age = 0;
  let sampleClock = 0;
  renderer.initRenderTarget(target);

  function reset() {
    head = -1;
    count = age = sampleClock = 0;
  }

  return {
    texture: target.texture,
    get head() { return head; },
    get count() { return count; },
    get age() { return age; },
    reset,
    advance(livePosition: Texture, elapsedSeconds: number) {
      // A discontinuous seek has no observed path between its endpoints.
      if (elapsedSeconds >= 2 * STIR_INTERVAL) reset();
      if (count > 0) {
        age += elapsedSeconds;
        sampleClock += elapsedSeconds;
        if (sampleClock < STIR_INTERVAL) return;
        sampleClock %= STIR_INTERVAL;
      }
      head = (head + 1) % STIR_HISTORY_ROWS;
      destination.y = head;
      const previous = renderer.getRenderTarget();
      const face = renderer.getActiveCubeFace();
      const level = renderer.getActiveMipmapLevel();
      renderer.copyTextureToTexture(livePosition, target.texture, sourceRow, destination);
      if (previous) renderer.setRenderTarget(previous, face, level);
      count = Math.min(count + 1, STIR_HISTORY_ROWS);
      age = 0;
    },
    dispose() { target.dispose(); },
  };
}

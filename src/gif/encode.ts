import type { EncoderRequest, EncoderResponse } from './protocol';

type Pixels = Uint8Array | Uint8ClampedArray;

export interface LoopGifOptions {
  width: number;
  height: number;
  duration: number;
  fps: number;
  transparent: boolean;
  /** Deterministic by index, top-down, straight-alpha RGBA. Ownership transfers to the encoder. */
  renderFrame(index: number, frameCount: number): Pixels | Promise<Pixels>;
  onProgress?(completed: number, total: number): void;
  signal?: AbortSignal;
}

/** Sample one full cycle, excluding its duplicate endpoint. Only one raw frame is in flight. */
export async function encodeLoopGif(options: LoopGifOptions): Promise<Blob> {
  const { width, height, fps, duration, transparent, renderFrame, onProgress, signal } = options;
  if (![width, height].every(value => Number.isInteger(value) && value > 0 && value <= 65535)) {
    throw new Error('GIF dimensions must be positive integers up to 65,535 pixels.');
  }
  if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(fps) || fps < 1 || fps > 50) {
    throw new Error('Choose a positive duration and a GIF frame rate between 1 and 50 fps.');
  }
  signal?.throwIfAborted();
  const frameCount = Math.max(1, Math.round(duration * fps));
  async function readFrame(index: number): Promise<ArrayBuffer> {
    signal?.throwIfAborted();
    const rgba = await renderFrame(index, frameCount);
    signal?.throwIfAborted();
    if (rgba.byteLength !== width * height * 4) throw new Error('GIF frame dimensions changed during export.');
    // gifenc expects a tightly packed buffer. Support views with byte offsets too.
    return rgba.buffer instanceof ArrayBuffer && rgba.byteLength === rgba.buffer.byteLength
      ? rgba.buffer : new Uint8Array(rgba).buffer;
  }
  // One shared palette keeps colors consistent throughout the loop. Sample multiple
  // phases because highlights or clusters can move into view after the first frame.
  const phases = Math.min(4, frameCount);
  const samplesPerPhase = Math.min(width * height, 32768);
  const colorSamples = new Uint32Array(samplesPerPhase * phases);
  for (let phase = 0; phase < phases; phase++) {
    const pixels = new Uint32Array(await readFrame(Math.floor(phase * frameCount / phases)));
    const stride = pixels.length / samplesPerPhase;
    for (let i = 0; i < samplesPerPhase; i++) {
      const position = Math.floor((i + (phase + 0.5) / phases) * stride);
      colorSamples[phase * samplesPerPhase + i] = pixels[position];
    }
    // Give the application a chance to repaint or cancel during palette sampling.
    await new Promise<void>(resolve => setTimeout(resolve, 0));
  }
  signal?.throwIfAborted();
  const worker = new Worker(new URL('./encoder.worker.ts', import.meta.url), { type: 'module' });
  const post = (message: EncoderRequest, transfer: Transferable[] = []) => worker.postMessage(message, transfer);
  let onAbort: (() => void) | undefined;
  try {
    return await new Promise<Blob>((resolve, reject) => {
      onAbort = () => reject(signal?.reason ?? new DOMException('GIF export canceled.', 'AbortError'));
      signal?.addEventListener('abort', onAbort, { once: true });
      worker.onerror = event => reject(new Error(event.message || 'The GIF encoder could not run.'));
      worker.onmessageerror = () => reject(new Error('Could not read the GIF encoder response.'));
      worker.onmessage = async (event: MessageEvent<EncoderResponse>) => {
        const message = event.data;
        try {
          if (message.type === 'error') throw new Error(message.message);
          if (message.type === 'done') {
            onProgress?.(frameCount, frameCount);
            resolve(new Blob([message.bytes], { type: 'image/gif' }));
            return;
          }
          onProgress?.(message.completed, frameCount);
          const pixels = await readFrame(message.completed);
          post({ type: 'frame', pixels }, [pixels]);
        } catch (error) { reject(error); }
      };
      post({ type: 'start', colorSamples: colorSamples.buffer, settings: {
        width, height, transparent, frameCount, durationCentiseconds: Math.round(duration * 100),
      } }, [colorSamples.buffer]);
    });
  } finally {
    if (onAbort) signal?.removeEventListener('abort', onAbort);
    worker.terminate();
  }
}

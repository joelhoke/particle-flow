import { GIFEncoder, applyPalette, quantize } from 'gifenc';
import type { GifSettings, EncoderRequest, EncoderResponse } from './protocol';

const encoder = GIFEncoder();
let settings: GifSettings;
let colors: number[][];
let completed = 0;

// GIF represents alpha with one transparent palette index. Fixed, screen-space
// coverage preserves soft particles without introducing random flicker each frame.
const bayer4 = [
   0,  8,  2, 10,
  12,  4, 14,  6,
   3, 11,  1,  9,
  15,  7, 13,  5,
];

function reply(message: EncoderResponse, transfer: Transferable[] = []) {
  self.postMessage(message, { transfer });
}

function encodeFrame(rgba: Uint8Array) {
  const { width, height, transparent, frameCount, durationCentiseconds } = settings;
  const first = completed === 0;
  const indices = applyPalette(rgba, colors);
  if (transparent) {
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        const threshold = (bayer4[(y % 4) * 4 + x % 4] + 0.5) * 16;
        indices[i] = rgba[4 * i + 3] > threshold ? indices[i] + 1 : 0;
      }
    }
  }
  // Round frame boundaries, so a 12 fps export gets 8/9 cs delays and the
  // complete animation lasts exactly the requested GIF-representable duration.
  const boundary = (index: number) => Math.round(index * durationCentiseconds / frameCount);
  const delay = (boundary(completed + 1) - boundary(completed)) * 10;
  encoder.writeFrame(indices, width, height, {
    palette: first ? (transparent ? [[0, 0, 0], ...colors] : colors) : undefined,
    repeat: 0,
    delay,
    transparent,
    transparentIndex: 0,
    // Clear each transparent frame; otherwise moving particles leave trails.
    dispose: transparent ? 2 : 1,
  });
  completed++;
}

self.onmessage = (event: MessageEvent<EncoderRequest>) => {
  try {
    if (event.data.type === 'start') {
      settings = event.data.settings;
      colors = quantize(new Uint8Array(event.data.colorSamples), settings.transparent ? 255 : 256);
    } else {
      encodeFrame(new Uint8Array(event.data.pixels));
    }
    if (completed < settings.frameCount) {
      reply({ type: 'ready', completed });
    } else {
      encoder.finish();
      const bytes = encoder.bytesView();
      reply({ type: 'done', bytes }, [bytes.buffer]);
    }
  } catch (error) {
    reply({ type: 'error', message: error instanceof Error ? error.message : 'GIF encoding failed.' });
  }
};

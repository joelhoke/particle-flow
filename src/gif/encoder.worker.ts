import { GIFEncoder } from 'gifenc';
import { createGifColorMapper } from './map-colors';
import { buildGifPalette } from './palette';
import type { GifSettings, EncoderRequest, EncoderResponse } from './protocol';

const encoder = GIFEncoder();
let settings: GifSettings;
let colors: number[][];
let mapColors: ReturnType<typeof createGifColorMapper>;
let completed = 0;

function reply(message: EncoderResponse, transfer: Transferable[] = []) {
  self.postMessage(message, { transfer });
}

function encodeFrame(rgba: Uint8Array) {
  const { width, height, transparent, frameCount, durationCentiseconds } = settings;
  const first = completed === 0;
  const indices = mapColors(rgba, width, transparent);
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
      colors = buildGifPalette(new Uint8Array(event.data.colorSamples), settings.transparent ? 255 : 256, settings.transparent);
      mapColors = createGifColorMapper(colors);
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

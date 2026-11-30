export interface GifSettings {
  width: number;
  height: number;
  transparent: boolean;
  frameCount: number;
  durationCentiseconds: number;
}

export type EncoderRequest =
  | { type: 'start'; settings: GifSettings; colorSamples: ArrayBuffer }
  | { type: 'frame'; pixels: ArrayBuffer };

export type EncoderResponse =
  | { type: 'ready'; completed: number }
  | { type: 'done'; bytes: Uint8Array<ArrayBuffer> }
  | { type: 'error'; message: string };

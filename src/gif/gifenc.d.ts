declare module 'gifenc' {
  type Palette = number[][];

  export function quantize(rgba: Uint8Array, colorCount: number): Palette;
  export function applyPalette(rgba: Uint8Array, palette: Palette): Uint8Array;
  export function GIFEncoder(): {
    writeFrame(index: Uint8Array, width: number, height: number, options: {
      palette?: Palette;
      repeat: number;
      delay: number;
      transparent: boolean;
      transparentIndex: number;
      dispose: number;
    }): void;
    finish(): void;
    bytesView(): Uint8Array<ArrayBuffer>;
  };
}

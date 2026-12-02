import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createGifColorMapper } from '../src/gif/map-colors';
import { buildGifPalette } from '../src/gif/palette';

test('nearby 8-bit colors survive an export when they fit the GIF palette', () => {
  // All of these dark teal shades fall in the same RGB565 bucket.
  const shades = Array.from({ length: 8 }, (_, i) => [32 + i, 64 + i % 4, 72 + i]);
  const rgba = new Uint8Array(shades.flatMap(color => [...color, 255]));
  const palette = buildGifPalette(rgba, 8, false);
  assert.ok(palette.length <= 8);
  const indices = createGifColorMapper(palette)(rgba, 8, false);
  assert.deepEqual(Array.from(indices, index => palette[index]), shades);
});

test('an over-budget gradient leaves room for a rare bright particle', () => {
  const rgba = new Uint8Array(1024 * 4);
  for (let i = 0; i < 1024; i++) {
    rgba.set([25 + i % 16, 62 + Math.floor(i / 16) % 16, 70 + Math.floor(i / 256), 255], 4 * i);
  }
  const spark = [248, 190, 109];
  rgba.set([...spark, 255], 0);
  const palette = buildGifPalette(rgba, 32, false);
  assert.ok(palette.length <= 32);
  const [red, green, blue] = palette[createGifColorMapper(palette)(rgba, 32, false)[0]];
  assert.ok(Math.abs(red - spark[0]) + Math.abs(green - spark[1]) + Math.abs(blue - spark[2]) < 60,
    `The particle was mapped to ${red}, ${green}, ${blue}`);
});

test('dithering reproduces intermediate gradient tones across small areas', () => {
  const width = 192, height = 32;
  const palette = [[32, 64, 72], [48, 80, 88]];
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const ramp = Math.round(16 * (i % width) / (width - 1));
    rgba.set([32 + ramp, 64 + ramp, 72 + ramp, 255], i * 4);
  }
  const map = createGifColorMapper(palette);
  const indices = map(rgba, width, false).slice();
  map(rgba.map((value, channel) => channel % 4 === 3 ? value : 255 - value), width, false);
  assert.deepEqual(map(rgba, width, false), indices, 'Gradient dither depends on frame visitation order');
  let ditheredError = 0, nearestError = 0;
  // At viewing distance an 8×8 patch reads as its average color. Compare it
  // with the source patch and with the nearest-color mapping that makes bands.
  for (let y = 0; y < height; y += 8) {
    for (let x = 0; x < width; x += 8) {
      let source = 0, dithered = 0, nearest = 0;
      for (let dy = 0; dy < 8; dy++) {
        for (let dx = 0; dx < 8; dx++) {
          const i = (y + dy) * width + x + dx;
          const red = rgba[i * 4];
          source += red;
          dithered += palette[indices[i]][0];
          nearest += red < 40 ? 32 : 48;
        }
      }
      ditheredError += Math.abs(dithered - source);
      nearestError += Math.abs(nearest - source);
    }
  }
  assert.ok(ditheredError < nearestError * 0.6, `Dither error ${ditheredError}, nearest-color error ${nearestError}`);
});

test('exact flat colors and single-pixel highlights stay stable across frames', () => {
  const width = 16, rgba = new Uint8Array(width * width * 4);
  const palette = [[19, 46, 51], [21, 49, 55], [255, 203, 118]];
  for (let i = 0; i < width * width; i++) rgba.set([...palette[1], 255], 4 * i);
  const map = createGifColorMapper(palette);
  const flat = map(rgba, width, false);
  assert.ok(flat.every(index => index === 1));
  const spark = rgba.slice();
  spark.set([...palette[2], 255], 57 * 4);
  const first = map(spark, width, false).slice();
  assert.ok(first.every((index, i) => index === (i === 57 ? 2 : 1)));
  map(rgba, width, false);
  assert.deepEqual(map(spark, width, false), first);
});

test('transparent pixels leave the palette budget for visible colors and retain fixed alpha coverage', () => {
  const visible = [16, 45, 61];
  const samples = new Uint8Array([255, 0, 0, 0, ...visible, 255, 0, 255, 0, 0]);
  const palette = buildGifPalette(samples, 1, true);
  assert.deepEqual(palette, [visible]);
  const width = 16, rgba = new Uint8Array(width * width * 4);
  const map = createGifColorMapper(palette);
  for (const alpha of [0, 128, 255]) {
    for (let i = 0; i < width * width; i++) rgba.set([...visible, alpha], 4 * i);
    const indices = map(rgba, width, true);
    const covered = indices.filter(index => index === 1).length;
    assert.ok(indices.every(index => index === 0 || index === 1));
    assert.ok(Math.abs(covered / indices.length - alpha / 255) < 0.03);
    assert.deepEqual(map(rgba, width, true), indices);
  }
});

// An 8 × 8 void-and-cluster threshold tile. Its dispersed dots stay in the
// same screen positions across frames. Alpha uses its own coverage pattern.
const colorThreshold = new Uint8Array([
  48, 18, 32, 11, 53, 15, 47, 24,
  10, 55, 43, 22, 37, 29,  2, 60,
  36, 28,  0, 61,  8, 54, 42, 21,
  52, 13, 46, 23, 49, 14, 33,  6,
  20, 58, 30,  5, 39, 25, 62, 44,
  34,  7, 40, 56, 12, 50,  1, 17,
  26, 51, 16, 27, 35, 19, 41, 57,
  38,  3, 63, 45,  4, 59, 31,  9,
]);
const alphaThreshold = [
   0,  8,  2, 10,
  12,  4, 14,  6,
   3, 11,  1,  9,
  15,  7, 13,  5,
];

function distanceSquared(r: number, g: number, b: number) {
  return 0.3 * r * r + 0.5 * g * g + 0.2 * b * b;
}

/** Map full 8-bit channels to one shared GIF palette with frame-independent dithering. */
export function createGifColorMapper(palette: number[][]) {
  if (palette.length < 1 || palette.length > 256) throw new RangeError('A GIF palette needs 1–256 colors.');

  const neighbors = palette.map(([r, g, b]) => palette.map(([r2, g2, b2], index) => {
    const dr = r2 - r, dg = g2 - g, db = b2 - b;
    const lengthSquared = distanceSquared(dr, dg, db);
    // Using widely separated colors for a tiny correction makes conspicuous
    // speckles. Penalize their local variance when fitting the blend.
    const penalty = Math.min(0.35, 0.008 + Math.max(0, Math.sqrt(lengthSquared) - 16) / 420);
    return { index, lengthSquared, wr: 0.3 * dr, wg: 0.5 * dg, wb: 0.2 * db,
      bias: penalty * lengthSquared / 2, inverseCost: 1 / ((1 - penalty) * lengthSquared) };
  }).filter(pair => pair.lengthSquared > 0)
    .sort((a, b) => a.lengthSquared - b.lengthSquared).slice(0, 12));

  // Each 16 × 16 × 16 RGB cell stores *candidates*, never a quantized result.
  // A possible nearest color is at most one cell diagonal beyond the nearest
  // color to its center (triangle inequality in the weighted RGB metric).
  const searchCells: number[][] = [];
  function nearestIndex(r: number, g: number, b: number) {
    const cell = (r >> 4) << 8 | (g >> 4) << 4 | b >> 4;
    let candidates = searchCells[cell];
    if (!candidates) {
      const cr = (r & 240) + 7.5, cg = (g & 240) + 7.5, cb = (b & 240) + 7.5;
      const distances = palette.map(([pr, pg, pb]) => distanceSquared(cr - pr, cg - pg, cb - pb));
      const limit = (Math.sqrt(Math.min(...distances)) + 15) ** 2 + 1e-6;
      candidates = [];
      for (let i = 0; i < distances.length; i++) if (distances[i] <= limit) candidates.push(i);
      searchCells[cell] = candidates;
    }
    let nearest = candidates[0], best = Infinity;
    for (const i of candidates) {
      const color = palette[i];
      const distance = distanceSquared(r - color[0], g - color[1], b - color[2]);
      if (distance < best) { best = distance; nearest = i; }
    }
    return nearest;
  }

  function fitPair(r: number, g: number, b: number) {
    const first = nearestIndex(r, g, b);
    const base = palette[first];
    const dr = r - base[0], dg = g - base[1], db = b - base[2];
    if (dr === 0 && dg === 0 && db === 0) return first;
    let second = first, coverage = 0, bestGain = 0;
    for (const pair of neighbors[first]) {
      const dot = dr * pair.wr + dg * pair.wg + db * pair.wb - pair.bias;
      if (dot <= 0) continue;
      const fraction = dot * pair.inverseCost;
      const gain = dot * fraction;
      if (gain > bestGain) {
        bestGain = gain;
        second = pair.index;
        coverage = Math.round(64 * fraction);
      }
    }
    // Fix pair orientation so crossing its midpoint never inverts the pattern.
    if (first < second) return first | second << 8 | coverage << 16;
    return second | first << 8 | (64 - coverage) << 16;
  }

  // Bounded cache, keyed by full RGB. Collisions replace entries and never
  // affect the result. A packed entry stores two indices and a coverage count.
  const keys = new Uint32Array(65536);
  const pairs = new Uint32Array(keys.length);
  return (rgba: Uint8Array, width: number, transparent: boolean): Uint8Array => {
    if (!Number.isInteger(width) || width < 1 || rgba.length % (width * 4) !== 0) throw new RangeError('Invalid GIF frame dimensions.');
    if (transparent && palette.length > 255) throw new RangeError('Transparency requires a free palette entry.');
    const indices = new Uint8Array(rgba.length / 4);
    const offset = transparent ? 1 : 0;
    const height = indices.length / width;
    let pixel = 0;
    for (let y = 0; y < height; y++) {
      const colorRow = (y & 7) << 3, alphaRow = (y & 3) << 2;
      for (let x = 0; x < width; x++, pixel++) {
        const i = pixel * 4;
        if (transparent && rgba[i + 3] <= (alphaThreshold[alphaRow + (x & 3)] + 0.5) * 16) continue;
        const r = rgba[i], g = rgba[i + 1], b = rgba[i + 2];
        const rgb = r << 16 | g << 8 | b;
        const slot = Math.imul(rgb ^ rgb >>> 11, 0x9e3779b1) >>> 16;
        if (keys[slot] !== rgb + 1) {
          pairs[slot] = fitPair(r, g, b);
          keys[slot] = rgb + 1;
        }
        const pair = pairs[slot];
        const chooseSecond = colorThreshold[colorRow + (x & 7)] < (pair >>> 16);
        indices[pixel] = (chooseSecond ? (pair >>> 8) & 255 : pair & 255) + offset;
      }
    }
    return indices;
  };
}

// Choose the split that removes the most weighted RGB error. Histograms use all
// 256 channel levels so nearby shades of a dark gradient can occupy separate slots.
interface ColorBox {
  colors: number[];
  mean: number[];
  shift: number;
  cut: number;
  gain: number;
}

function rgb(color: number) {
  return [color >>> 16, (color >>> 8) & 255, color & 255];
}

function measureBox(colors: number[], weights: Map<number, number>, bins: Float64Array): ColorBox {
  if (colors.length === 1) return { colors, mean: rgb(colors[0]), shift: 0, cut: 0, gain: 0 };
  bins.fill(0);
  let total = 0, red = 0, green = 0, blue = 0;
  for (const color of colors) {
    const weight = weights.get(color)!;
    const wr = (color >>> 16) * weight;
    const wg = ((color >>> 8) & 255) * weight;
    const wb = (color & 255) * weight;
    total += weight;
    red += wr;
    green += wg;
    blue += wb;
    // Group mass and its RGB sums by each possible split axis.
    for (let axis = 0; axis < 3; axis++) {
      const level = (color >>> (axis * 8)) & 255;
      const offset = (256 * axis + level) * 4;
      bins[offset] += weight;
      bins[offset + 1] += wr;
      bins[offset + 2] += wg;
      bins[offset + 3] += wb;
    }
  }

  const mean = [Math.round(red / total), Math.round(green / total), Math.round(blue / total)];
  const box = { colors, mean, shift: 0, cut: 0, gain: 0 };
  for (let axis = 0; axis < 3; axis++) {
    let mass = 0, leftRed = 0, leftGreen = 0, leftBlue = 0;
    for (let level = 0; level < 255; level++) {
      const offset = (256 * axis + level) * 4;
      if (!bins[offset]) continue;
      mass += bins[offset];
      leftRed += bins[offset + 1];
      leftGreen += bins[offset + 2];
      leftBlue += bins[offset + 3];
      const remaining = total - mass;
      if (!remaining) break;
      const dr = leftRed / mass - (red - leftRed) / remaining;
      const dg = leftGreen / mass - (green - leftGreen) / remaining;
      const db = leftBlue / mass - (blue - leftBlue) / remaining;
      const gain = mass * remaining / total * (2 * dr * dr + 3 * dg * dg + db * db);
      if (gain > box.gain) {
        box.gain = gain;
        box.shift = axis * 8;
        box.cut = level;
      }
    }
  }
  return box;
}

/** Train one shared palette from top-down RGBA samples across the loop. */
export function buildGifPalette(samples: Uint8Array, maxColors: number, transparent: boolean): number[][] {
  if (!Number.isInteger(maxColors) || maxColors < 1 || maxColors > 256) {
    throw new RangeError('GIF palettes require between 1 and 256 colors.');
  }
  const weights = new Map<number, number>();
  for (let i = 0; i + 3 < samples.length; i += 4) {
    // Alpha-weighted training spends colors in proportion to the area particles
    // cover once their soft edges are converted to one-bit GIF transparency.
    const weight = transparent ? samples[i + 3] : 255;
    if (!weight) continue;
    const color = (samples[i] << 16) | (samples[i + 1] << 8) | samples[i + 2];
    weights.set(color, (weights.get(color) ?? 0) + weight);
  }
  const colors = Array.from(weights.keys());
  if (!colors.length) return [[0, 0, 0]];
  if (colors.length <= maxColors) return colors.sort((a, b) => a - b).map(rgb);

  const bins = new Float64Array(3 * 256 * 4);
  const boxes = [measureBox(colors, weights, bins)];
  while (boxes.length < maxColors) {
    let next = 0;
    for (let i = 1; i < boxes.length; i++) {
      if (boxes[i].gain > boxes[next].gain) next = i;
    }
    const box = boxes[next];
    const left: number[] = [], right: number[] = [];
    for (const color of box.colors) {
      const level = (color >>> box.shift) & 255;
      if (level <= box.cut) left.push(color);
      else right.push(color);
    }
    boxes[next] = measureBox(left, weights, bins);
    boxes.push(measureBox(right, weights, bins));
  }
  return boxes.map(box => box.mean);
}

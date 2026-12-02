import type { ParticleFlow } from '../src/engine';
import { DEFAULT_CONFIG } from '../src/engine/config';

type Sample = [number, number, number];
type StopEvent = { stop: number; frame: number };

export function verifyRippleColors(effect: ParticleFlow, canvas: HTMLCanvasElement, step: (ms?: number) => void) {
  // An intentionally non-RGB order also catches a shader that hardcodes hues.
  const stops: Sample[] = [[32, 224, 32], [32, 32, 224], [224, 32, 32]];
  const channels = [1, 2, 0];
  const gl = canvas.getContext('webgl2')!;
  const pixel = new Uint8Array(4);
  const x = Math.floor(canvas.width / 2), y = Math.floor(canvas.height / 2);
  const outer = x + Math.round(canvas.height * 0.07);
  function read(atX: number): Sample {
    gl.readPixels(atX, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    return [pixel[0], pixel[1], pixel[2]];
  }
  function events(samples: Sample[], label: string) {
    const result: StopEvent[] = [];
    for (const [frame, rgb] of samples.entries()) {
      if (rgb.some(channel => channel < 30 || channel > 226)) throw new Error(`${label} introduced an out-of-palette color (${rgb})`);
      const stop = channels.findIndex(channel => rgb.every((v, i) => i === channel || v + 35 < rgb[channel]));
      if (stop < 0 || result.at(-1)?.stop === stop) continue;
      const prev = result.at(-1);
      if (prev && stop !== (prev.stop + 1) % 3) {
        throw new Error(`${label} emitted stop ${stop + 1} after ${prev.stop + 1} (frame ${frame})`);
      }
      result.push({ stop, frame });
    }
    if (result.length < 5) throw new Error(`${label} did not repeat all three colors (${result.map(e => e.stop + 1)})`);
    return result;
  }

  effect.update({ ...DEFAULT_CONFIG, mode: 'loop', formation: 'vortex', radius: 1.1, count: 2048, duration: 4,
    scale: 1, depth: 0, turbulence: 0, amplitude: 0, tiltX: 0, tiltY: 0, swirl: 0, twist: 1,
    size: 0.5, glow: 0, opacity: 0.05, colorA: '#808080', colorB: '#808080', colorC: '#808080',
    background: '#20e020', backgroundEnd: '#2020e0', backgroundAccent: '#e02020', backgroundInfluence: 1 });
  effect.pause();
  const delays: string[] = [];
  const cases = [
    ['loop', 'linear', 'ripple'], ['loop', 'radial', 'ripple'],
    ['loop', 'mesh', 'formation'], ['flow', 'radial', 'ripple'],
  ] as const;
  for (const [mode, backgroundMode, backgroundMotion] of cases) {
    const label = `${mode}/${backgroundMode}`;
    effect.update({ mode, backgroundMode, backgroundMotion: 'off', backgroundRipples: true, swirl: mode === 'flow' ? 1.2 : 0, speed: 1 });
    effect.restart();
    const original = read(outer);
    if (backgroundMode !== 'mesh') {
      effect.update({ backgroundAccent: '#205a50' });
      const edited = read(outer);
      if (edited.some((v, i) => v !== original[i])) throw new Error(`Inactive ripples changed the two-stop ${backgroundMode} fill`);
      effect.update({ backgroundAccent: '#e02020' });
    }
    effect.update({ backgroundMotion });
    const centerFrames: Sample[] = [], outerFrames: Sample[] = [];
    effect.play(); step();
    // Loop samples span exactly one period. Flow runs long enough to cross the
    // accumulator's three-color wrap several times after starting from rest.
    const intervalMs = mode === 'loop' ? 31.25 : 62.5;
    const frames = mode === 'loop' ? 128 : 192;
    for (let i = 0; i < frames; i++) {
      centerFrames.push(read(x));
      outerFrames.push(read(outer));
      step(intervalMs);
    }
    effect.pause();
    if (mode === 'loop' && read(x).some((v, c) => Math.abs(v - centerFrames[0][c]) > 1)) {
      throw new Error(`${label} color sequence jumped at the loop boundary`);
    }
    const center = events(centerFrames, `${label} center`);
    const away = events(outerFrames, `${label} outer wave`);
    if (center[0].stop !== 0) throw new Error(`${backgroundMode} source did not start with the first selected stop`);
    for (const stop of stops) {
      const error = Math.min(...centerFrames.map(rgb => Math.max(...rgb.map((v, i) => Math.abs(v - stop[i])))));
      if (error > 22) throw new Error(`${backgroundMode} source never reached selected RGB ${stop} (error ${error})`);
    }
    // Every interior transition at the source must reach the outer sample
    // after emission and before the next color takes over at the source.
    const lag: number[] = [];
    for (let i = 1; i < center.length - 1; i++) {
      const start = center[i];
      const delayed = away.find(e => e.stop === start.stop && e.frame > start.frame && e.frame < center[i + 1].frame);
      if (!delayed) throw new Error(`${backgroundMode} stop ${start.stop + 1} did not propagate out from the source at frame ${start.frame}`);
      lag.push(delayed.frame - start.frame);
    }
    delays.push(`${label} ${Math.round(intervalMs * lag.reduce((a, b) => a + b) / lag.length)} ms`);
  }
  return delays;
}

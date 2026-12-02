export const formations = ['rings', 'waves', 'ribbons', 'vortex', 'cloud'] as const;
export type Formation = typeof formations[number];
export interface ParticleConfig {
  version: 1;
  formation: Formation;
  mode: 'flow' | 'loop';
  seed: number;
  count: number;
  background: string;
  backgroundMode: 'solid' | 'linear' | 'radial' | 'mesh';
  backgroundEnd: string;
  backgroundAccent: string;
  backgroundAngle: number;
  backgroundMotion: 'off' | 'formation' | 'spin' | 'ripple' | 'wave' | 'stir';
  /** Layer shape-guided ripples onto Follow formation or a stirred mesh. */
  backgroundRipples: boolean;
  backgroundInfluence: number;
  backgroundDither: boolean;
  backgroundGrain: number;
  transparent: boolean;
  colorA: string;
  colorB: string;
  colorC: string;
  gradient: 'radius' | 'height' | 'depth';
  size: number;
  sizeVariation: number;
  opacity: number;
  glow: number;
  scale: number;
  depth: number;
  rings: number;
  spacing: number;
  thickness: number;
  amplitude: number;
  frequency: number;
  twist: number;
  radius: number;
  speed: number;
  turbulence: number;
  noiseScale: number;
  swirl: number;
  shapeHold: number;
  duration: number;
  tiltX: number;
  tiltY: number;
  zoom: number;
  /** Fractions of the viewport from center, positive right and down. */
  positionX: number;
  positionY: number;
  pointer: 'off' | 'attract' | 'repel';
  pointerStrength: number;
  pointerRadius: number;
}

export function usesBackgroundRipples(config: ParticleConfig): boolean {
  if (config.backgroundMotion === 'ripple') return true;
  const supportsLayer = config.backgroundMotion === 'formation'
    || (config.backgroundMotion === 'stir' && config.backgroundMode === 'mesh');
  return supportsLayer && config.backgroundRipples;
}

export const DEFAULT_CONFIG: Readonly<ParticleConfig> = Object.freeze({
  version: 1, formation: 'rings', mode: 'flow', seed: 4018, count: 32768,
  background: '#080f36', transparent: false,
  backgroundMode: 'solid', backgroundEnd: '#276071', backgroundAccent: '#604879', backgroundAngle: 45,
  backgroundMotion: 'off', backgroundRipples: false, backgroundInfluence: 0.75,
  backgroundDither: false, backgroundGrain: 0,
  colorA: '#c8fff1', colorB: '#61d8de', colorC: '#496ccb', gradient: 'radius',
  size: 2.1, sizeVariation: 0.65, opacity: 0.8, glow: 0.3,
  scale: 1, depth: 0.45, rings: 5, spacing: 0.57, thickness: 0.12,
  amplitude: 0.18, frequency: 5, twist: 2, radius: 2.5,
  speed: 0.65, turbulence: 0.24, noiseScale: 0.8, swirl: 0.12, shapeHold: 0.85,
  duration: 12, tiltX: 12, tiltY: -8, zoom: 1, positionX: 0, positionY: 0,
  pointer: 'off', pointerStrength: 2, pointerRadius: 1.5,
});
export const ranges = {
  backgroundAngle: [0, 360], backgroundGrain: [0, 1], backgroundInfluence: [0, 1],
  seed: [0, 4294967295], count: [2048, 65536], size: [0.5, 8], sizeVariation: [0, 1],
  opacity: [0.05, 1], glow: [0, 1], scale: [0.4, 1.8], depth: [0, 3],
  rings: [1, 10], spacing: [0.15, 0.8], thickness: [0.01, 0.5],
  amplitude: [0, 1.5], frequency: [1, 12], twist: [-6, 6], radius: [0.5, 4],
  speed: [0.05, 2], turbulence: [0, 2], noiseScale: [0.1, 3], swirl: [-2, 2],
  shapeHold: [0, 1], duration: [2, 60], tiltX: [-75, 75], tiltY: [-75, 75],
  zoom: [0.4, 2], positionX: [-0.5, 0.5], positionY: [-0.5, 0.5],
  pointerStrength: [0, 8], pointerRadius: [0.2, 4],
} as const;
const integerKeys = new Set(['seed', 'count', 'rings', 'frequency']);
const enums: Record<string, readonly string[]> = {
  backgroundMode: ['solid', 'linear', 'radial', 'mesh'],
  backgroundMotion: ['off', 'formation', 'spin', 'ripple', 'wave', 'stir'],
  formation: formations, mode: ['flow', 'loop'], gradient: ['radius', 'height', 'depth'],
  pointer: ['off', 'attract', 'repel'],
};
/** Strict validation at the public boundary; updates merge with a known valid base. */
export function validateConfig(input: unknown, base: Readonly<ParticleConfig> = DEFAULT_CONFIG): ParticleConfig {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Settings must be a JSON object.');
  const result = { ...base } as unknown as Record<string, unknown>;
  for (const [key, value] of Object.entries(input)) {
    if (!Object.hasOwn(DEFAULT_CONFIG, key)) throw new Error(`Unknown setting: ${key}`);
    if (key === 'version') {
      if (value !== 1) throw new Error('This file uses an unsupported settings version. Expected version 1.');
    } else if (key in ranges) {
      const [min, max] = ranges[key as keyof typeof ranges];
      if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max || (integerKeys.has(key) && !Number.isInteger(value))) {
        throw new Error(`${key} must be ${integerKeys.has(key) ? 'an integer' : 'a number'} between ${min} and ${max}.`);
      }
    } else if (enums[key]) {
      if (typeof value !== 'string' || !enums[key].includes(value)) throw new Error(`Invalid ${key}.`);
    } else if (key === 'transparent' || key === 'backgroundDither' || key === 'backgroundRipples') {
      if (typeof value !== 'boolean') throw new Error(`${key} must be true or false.`);
    } else if (typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value)) {
      throw new Error(`${key} must be a six-digit hex color.`);
    }
    result[key] = value;
  }
  return result as unknown as ParticleConfig;
}
export function parsePreset(json: string): ParticleConfig {
  const data: unknown = JSON.parse(json);
  if (!data || typeof data !== 'object' || !('version' in data)) throw new Error('Preset is missing its version.');
  return validateConfig(data);
}
export function seededRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function createSeeds(count: number, seed: number): Float32Array {
  const rand = seededRandom(seed);
  return Float32Array.from({ length: count * 4 }, () => rand());
}
/** Phase is periodic; every time-varying term in Loop uses its sine/cosine. */
export function loopPhase(seconds: number, duration: number): number {
  return ((seconds % duration) + duration) % duration / duration * Math.PI * 2;
}
export function randomizeConfig(config: ParticleConfig, seed: number): ParticleConfig {
  const r = seededRandom(seed);
  return validateConfig({
    seed, formation: formations[Math.floor(r() * formations.length)],
    depth: r() * 1.8, rings: 3 + Math.floor(r() * 5), spacing: 0.3 + r() * 0.35,
    thickness: 0.05 + r() * 0.2, amplitude: 0.1 + r() * 0.6,
    frequency: 2 + Math.floor(r() * 8), twist: r() * 8 - 4, radius: 1.5 + r() * 1.5,
    speed: 0.3 + r() * 0.9, turbulence: 0.15 + r() * 0.9, noiseScale: 0.3 + r() * 1.5,
    swirl: r() * 1.6 - 0.8, shapeHold: 0.3 + r() * 0.65,
  }, config);
}

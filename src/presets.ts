import { DEFAULT_CONFIG, validateConfig, type ParticleConfig } from './engine/config';
export const presets: { name: string; description: string; config: ParticleConfig }[] = [
  { name: 'Echo', description: 'Concentric forms, quietly unfolding.', config: { ...DEFAULT_CONFIG } },
  { name: 'Tidal', description: 'A landscape made of passing waves.', config: validateConfig({ formation: 'waves', colorA: '#f2deb6', colorB: '#d7a16e', colorC: '#668e88', background: '#102323', backgroundAccent: '#866347', amplitude: 0.65, depth: 1.2, tiltX: 38, tiltY: -18, gradient: 'height', frequency: 4, turbulence: 0.2 }) },
  { name: 'Silk', description: 'Three ribbons in a slow embrace.', config: validateConfig({ formation: 'ribbons', colorA: '#f7ccf2', colorB: '#b699e2', colorC: '#6181dc', background: '#1b142d', backgroundAccent: '#854972', twist: 1.5, depth: 1.2, tiltY: 22, turbulence: 0.2, gradient: 'height' }) },
  { name: 'Orbit', description: 'A spiral with a center of gravity.', config: validateConfig({ formation: 'vortex', colorA: '#fff0c4', colorB: '#fdb27a', colorC: '#c26151', background: '#25161c', backgroundAccent: '#995239', depth: 1.5, tiltX: 38, twist: 3, swirl: 0.65, shapeHold: 0.6, turbulence: 0.35 }) },
  { name: 'Nebula', description: 'An atmosphere without an edge.', config: validateConfig({ formation: 'cloud', colorA: '#efffd4', colorB: '#a6d4b1', colorC: '#5387b7', background: '#101d24', backgroundAccent: '#637559', shapeHold: 0.18, turbulence: 1.1, noiseScale: 0.7, depth: 0.8, swirl: 0.35, size: 2.8, opacity: 0.48 }) },
  { name: 'Echo · light', description: 'The same atmosphere, a lighter touch.', config: validateConfig({ count: 8192, size: 2.6 }) },
];

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSeeds, DEFAULT_CONFIG, loopPhase, parsePreset, randomizeConfig, validateConfig } from '../src/engine/config';

test('all configuration fields round-trip without loss', () => {
  const config = randomizeConfig(validateConfig({
    mode: 'loop', duration: 25, transparent: true, pointer: 'repel',
    backgroundMode: 'mesh', backgroundEnd: '#8765ab', backgroundAngle: 125,
    backgroundAccent: '#f0b286', backgroundMotion: 'formation', backgroundInfluence: 0.6,
    backgroundGrain: 0.35, backgroundDither: true, backgroundRipples: true,
  }), 81);
  assert.deepEqual(parsePreset(JSON.stringify(config)), config);
});
test('version 1 presets created before gradients still render their original flat background', () => {
  const original = { version: 1, background: '#283d51', colorA: '#ef6439', seed: 9021 };
  const restored = parsePreset(JSON.stringify(original));
  assert.equal(restored.background, original.background);
  assert.equal(restored.colorA, original.colorA);
  assert.equal(restored.seed, original.seed);
  assert.equal(restored.backgroundMode, 'solid');
  assert.equal(restored.backgroundGrain, 0);
  assert.equal(restored.backgroundDither, false);
  assert.equal(restored.backgroundEnd, DEFAULT_CONFIG.backgroundEnd);
  assert.equal(restored.backgroundAngle, DEFAULT_CONFIG.backgroundAngle);
});
test('existing gradient presets stay still, and every mesh motion choice can be saved', () => {
  const legacy = parsePreset(JSON.stringify({ version: 1, backgroundMode: 'linear', backgroundAngle: 155 }));
  assert.equal(legacy.backgroundMotion, 'off');
  assert.equal(legacy.backgroundRipples, false);
  assert.equal(parsePreset('{"version":1,"backgroundMotion":"formation"}').backgroundRipples, false);
  assert.equal(legacy.backgroundAngle, 155);
  assert.equal(legacy.backgroundInfluence, 0.75);
  for (const motion of ['off', 'formation', 'spin', 'wave', 'ripple', 'stir']) {
    const mesh = validateConfig({ backgroundMode: 'mesh', backgroundMotion: motion, backgroundInfluence: 1 }, legacy);
    assert.equal(mesh.backgroundMotion, motion);
    assert.deepEqual(parsePreset(JSON.stringify(mesh)), mesh);
  }
});
test('saving a placed Stir composition preserves the mesh, seed, and particle influence', () => {
  const composition = validateConfig({ formation: 'vortex', seed: 3157112742, backgroundMode: 'mesh',
    backgroundMotion: 'stir', backgroundInfluence: 0.66, positionX: -0.13, positionY: 0.24,
    background: '#292249', backgroundEnd: '#008084', backgroundAccent: '#9933c6' });
  assert.deepEqual(parsePreset(JSON.stringify(composition)), composition);
  assert.equal(randomizeConfig(composition, 342).backgroundMotion, 'stir');
  const combined = validateConfig({ backgroundRipples: true }, composition);
  assert.deepEqual(parsePreset(JSON.stringify(combined)), combined);
  assert.equal(composition.backgroundRipples, false);
});
test('placement survives preset round trips and randomization, and older presets are centered', () => {
  const centered = parsePreset('{"version":1,"formation":"waves"}');
  assert.deepEqual([centered.positionX, centered.positionY], [0, 0]);
  const placed = validateConfig({ positionX: -0.5, positionY: 0.29 }, centered);
  assert.deepEqual(parsePreset(JSON.stringify(placed)), placed);
  const varied = randomizeConfig(placed, 123);
  assert.deepEqual([varied.positionX, varied.positionY], [-0.5, 0.29]);
  for (const key of ['positionX', 'positionY']) {
    for (const invalid of [-0.501, 0.501, NaN, Infinity, '0.1']) {
      assert.throws(() => validateConfig({ [key]: invalid }));
    }
  }
});
test('background controls reject invalid modes, colors, and numeric ranges', () => {
  for (const patch of [
    { backgroundMode: 'sweep' }, { backgroundEnd: 'blue' }, { backgroundAngle: -1 },
    { backgroundAngle: 361 }, { backgroundGrain: 1.1 }, { backgroundDither: 'on' }, { backgroundRipples: 'yes' },
    { backgroundMotion: 'sweep' }, { backgroundAccent: '#xyzxyz' },
    { backgroundInfluence: -0.01 }, { backgroundInfluence: 1.01 }, { backgroundInfluence: NaN },
  ]) assert.throws(() => validateConfig(patch));
});
test('rejects malformed, future, nonfinite, and out-of-bounds settings', () => {
  for (const input of [null, [], { version: 2 }, { opacity: NaN }, { count: 500 }, { count: 3000.5 }, { seed: -1 }, { mode: 'video' }, { colorA: 'red' }, { transparent: 'yes' }, { __unknown: 2 }]) {
    assert.throws(() => validateConfig(input));
  }
  assert.throws(() => parsePreset('{}'));
  assert.throws(() => parsePreset('not json'));
  assert.throws(() => parsePreset('{"version":1,"__proto__":{"polluted":true}}'));
});
test('seeded distributions are repeatable, change with seed, and preserve prefixes across density', () => {
  const a = createSeeds(4096, 123);
  assert.deepEqual(a, createSeeds(4096, 123));
  assert.notDeepEqual(a, createSeeds(4096, 124));
  assert.deepEqual(a.slice(0, 2048 * 4), createSeeds(2048, 123));
  assert.ok(a.every(value => value >= 0 && value < 1));
});
test('randomization preserves appearance, density, playback, and view preferences', () => {
  const config = validateConfig({ colorA: '#ff1122', count: 8192, duration: 37, mode: 'loop', zoom: 1.3,
    backgroundMode: 'mesh', backgroundEnd: '#502346', backgroundGrain: 0.28, backgroundDither: true, backgroundAngle: 81,
    backgroundMotion: 'wave', backgroundAccent: '#791146', backgroundInfluence: 0.38, backgroundRipples: true });
  const changed = randomizeConfig(config, 42);
  for (const key of ['colorA', 'colorB', 'colorC', 'background', 'count', 'mode', 'duration', 'zoom', 'opacity', 'size', 'transparent'] as const) assert.equal(changed[key], config[key]);
  for (const key of ['backgroundMode', 'backgroundEnd', 'backgroundAngle', 'backgroundGrain', 'backgroundDither',
    'backgroundMotion', 'backgroundAccent', 'backgroundInfluence', 'backgroundRipples'] as const) assert.equal(changed[key], config[key]);
  assert.deepEqual(changed, randomizeConfig(config, 42));
  assert.notEqual(changed.seed, config.seed);
  assert.notEqual(changed.turbulence, config.turbulence);
});
test('loop phase repeats at positive and negative multiples, including seam derivatives', () => {
  for (const duration of [2, 12, 60]) {
    assert.equal(loopPhase(0, duration), 0);
    assert.equal(loopPhase(duration, duration), 0);
    const value = (t: number) => Math.sin(loopPhase(t, duration));
    assert.ok(Math.abs(value(0.31) - value(0.31 + duration * 3)) < 1e-12);
    const h = 1e-5;
    const before = (value(duration) - value(duration - h)) / h;
    const after = (value(h) - value(0)) / h;
    assert.ok(Math.abs(before - after) < 1e-8);
  }
});
test('updates do not mutate supplied defaults or base config', () => {
  const base = { ...DEFAULT_CONFIG };
  const result = validateConfig({ size: 4 }, base);
  result.seed = 100;
  assert.deepEqual(base, DEFAULT_CONFIG);
});

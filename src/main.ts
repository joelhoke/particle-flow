import { Pane } from 'tweakpane';
import { createParticleFlow, type ParticleFlow, type ParticleStats } from './engine';
import { DEFAULT_CONFIG, formations, parsePreset, randomizeConfig, ranges, usesBackgroundRipples, validateConfig, type ParticleConfig } from './engine/config';
import { presets } from './presets';
import { createColorPicker } from './color-picker';
import { mountGifExport } from './gif/export-panel';
import { createPlacementTool } from './placement';
import './style.css';
import './color-picker.css';

const icons = {
  play: '<path d="m8 5 11 7-11 7z"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  reset: '<path d="M4 10a8 8 0 1 1 1 7M4 4v6h6"/>',
  shuffle: '<path d="m3 5 4 0 10 14h4M3 19h4L17 5h4M18 2l3 3-3 3M18 16l3 3-3 3"/>',
  export: '<path d="M12 3v12m-4-4 4 4 4-4M5 15v5h14v-5"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  expand: '<path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/>',
  tune: '<path d="M4 7h16M4 17h16M9 4v6m6 4v6"/>',
  move: '<path d="M12 3v18M3 12h18m-12-6 3-3 3 3m-6 12 3 3 3-3M6 9l-3 3 3 3m12-6 3 3-3 3"/>',
};
const icon = (name: keyof typeof icons) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
const logo = `<svg class="brand-mark" viewBox="0 0 32 32" aria-hidden="true">${Array.from({ length: 8 }, (_, i) => `<circle cx="${16 + Math.cos(i * Math.PI / 4) * 11}" cy="${16 + Math.sin(i * Math.PI / 4) * 11}" r="2"/>`).join('')}<circle cx="16" cy="16" r="2.4"/></svg>`;
document.querySelector<HTMLDivElement>('#app')!.innerHTML = `
  <header class="topbar">
    <a class="brand" href="./" aria-label="Particle Flow home">${logo}<span>Particle Flow<span class="version"> / STUDIO</span></span></a>
    <nav aria-label="Main"><span class="nav-active">Playground</span><button class="nav-link" id="about-button">How it works</button></nav>
    <button class="button export-button" id="export-button">${icon('export')}<span>Export effect</span></button>
  </header>
  <main>
    <section class="workspace" aria-label="Particle playground">
      <div class="stage" id="stage">
        <div class="canvas-host" id="canvas-host"><div id="placement-surface" class="placement-surface" role="group" aria-label="Move formation in preview" aria-describedby="placement-help" tabindex="0" hidden></div></div>
        <div class="stage-top"><span class="eyebrow"><span class="live-dot"></span>PROCEDURAL / REAL TIME</span><button class="icon-button" id="fullscreen" aria-label="Expand preview" title="Fullscreen artwork. Press Escape or click the artwork to exit.">${icon('expand')}</button></div>
        <div class="stage-message" id="stage-message" role="status" hidden></div>
        <div class="stage-caption"><div><span class="eyebrow" id="family-caption">CONCENTRIC RINGS</span><h1 id="preset-title">Echo<span>.</span></h1><p id="preset-description">Concentric forms, quietly unfolding.</p></div><div class="seed-label"><span>SEED</span><button id="seed-button" title="Generate a new seed">4018 ${icon('shuffle')}</button></div></div>
        <button class="button controls-toggle" id="controls-toggle" aria-expanded="true" aria-controls="inspector">${icon('tune')}<span>Hide controls</span></button>
      </div>
      <div class="transport">
        <div class="transport-actions"><button class="icon-button play-button" id="play" aria-label="Pause animation">${icon('pause')}</button><button class="icon-button" id="restart" aria-label="Restart animation">${icon('reset')}</button><span class="transport-divider"></span><div class="mode-switch" aria-label="Motion mode"><button data-mode="flow" class="selected" aria-pressed="true">Flow</button><button data-mode="loop" aria-pressed="false">Loop</button></div><button type="button" class="placement-toggle" id="move-formation" aria-label="Move formation" aria-pressed="false" aria-controls="placement-tools" title="Move formation">${icon('move')}Move</button></div>
        <span class="transport-hint" id="transport-hint">Always evolving. Never quite the same.</span>
        <div class="performance"><span id="fps">— FPS</span><span id="particle-count">32,768 particles</span></div>
      </div>
      <div class="placement-tools" id="placement-tools" role="group" aria-label="Formation position" hidden>
        <p id="placement-help">Drag the preview to place the formation. Use the arrow keys to nudge it.</p>
        <label for="position-x">Horizontal <output for="position-x"></output><input id="position-x" name="position-x" type="range" min="0" max="100" step="1" aria-label="Horizontal position"></label>
        <label for="position-y">Vertical <output for="position-y"></output><input id="position-y" name="position-y" type="range" min="0" max="100" step="1" aria-label="Vertical position"></label>
        <button type="button" class="button">Recenter</button>
      </div>
      <section class="preset-section" aria-label="Starting presets"><div class="section-heading"><div><span class="eyebrow">START SOMEWHERE</span><h2>A little structure. Infinite possibilities.</h2></div><span class="preset-count">6 starting points</span></div><div class="preset-grid" id="preset-grid"></div></section>
    </section>
    <aside class="inspector" id="inspector" aria-label="Effect controls">
      <div class="inspector-heading"><div><span class="eyebrow">MAKE IT YOURS</span><h2>The controls</h2></div><button class="icon-button" id="reset" aria-label="Reset to selected preset" title="Reset to selected preset">${icon('reset')}</button></div>
      <div class="formation-field"><label for="formation">Formation</label><select id="formation">${formations.map((f, i) => `<option value="${f}">${['Concentric rings', 'Wave sheet', 'Twisted ribbons', 'Vortex', 'Cloud'][i]}</option>`).join('')}</select></div>
      <div class="inspector-tabs" role="tablist" aria-label="Control groups">${['Look', 'Shape', 'Motion', 'View'].map((label, i) => `<button role="tab" id="tab-${label.toLowerCase()}" aria-controls="pane" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}" data-panel="${label.toLowerCase()}" class="${i === 0 ? 'selected' : ''}">${label}</button>`).join('')}</div>
      <div class="pane-scroll"><p class="panel-description" id="panel-description">Set the atmosphere, from the first dot to the last.</p><div id="pane" role="tabpanel" aria-labelledby="tab-look"></div><p class="control-help" id="control-help">Tip: a little size variation makes a dense field feel natural.</p></div>
      <div class="inspector-bottom"><button class="button randomize-button" id="randomize">${icon('shuffle')}Explore a variation</button><p>New forms. Your palette stays yours.</p><div class="preset-actions"><button id="save-preset">Save preset</button><button id="load-preset">My presets <span id="saved-count">0</span></button><button id="import-preset">Import</button></div></div>
    </aside>
  </main>
  <footer><span>A small studio for things in motion.</span><span>Built with mathematics. Made to be played with.</span></footer>
  <div class="toast" id="toast" role="status" hidden></div>
  <input id="import-file" type="file" accept=".json,application/json" hidden />
  <dialog id="dialog"><div class="dialog-heading"><span class="eyebrow" id="dialog-kicker"></span><button class="icon-button" id="close-dialog" aria-label="Close dialog">${icon('close')}</button></div><div id="dialog-content"></div></dialog>
`;
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
let config: ParticleConfig = { ...DEFAULT_CONFIG };
let effect: ParticleFlow | undefined;
let pane: Pane | undefined;
let activePanel = 'look';
let activePreset = 0;
let modified = false;
let wantsPlaying = !matchMedia('(prefers-reduced-motion: reduce)').matches;
let toastTimer = 0;
let warning = '';
const placement = createPlacementTool($('placement-surface'), $('move-formation'), $('placement-tools'), () => config, position => {
  if (position.positionX === config.positionX && position.positionY === config.positionY) return;
  modified = true;
  apply({ ...config, ...position });
});
const familyNames = ['Concentric rings', 'Wave sheet', 'Twisted ribbons', 'Vortex', 'Cloud'];
function toast(message: string) {
  $('toast').textContent = message; $('toast').hidden = false;
  clearTimeout(toastTimer); toastTimer = window.setTimeout(() => $('toast').hidden = true, 3800);
}
function newSeed() { return crypto.getRandomValues(new Uint32Array(1))[0]; }
function download(text: string, filename: string, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a'); a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function presetArt(index: number) {
  const colors = ['#89d4e0', '#c8b18c', '#bca6df', '#eca886', '#a4c2b7', '#83a6bc'];
  let dots = '';
  for (let j = 0; j < 155; j++) {
    const a = j * 2.39996;
    let x = 0, y = 0;
    const t = (j / 155 - 0.5) * 2;
    if (index === 0 || index === 5) { const r = 8 + (j % 4) * 7; x = Math.cos(a) * r; y = Math.sin(a) * r; }
    if (index === 1) { x = t * 43; y = Math.sin(x * 0.1 + (j % 5)) * 10 + (j % 5 - 2) * 5; }
    if (index === 2) { y = t * 32; x = Math.sin(t * 5 + (j % 3) * 2.1) * 15; }
    if (index === 3) { const r = Math.sqrt(j / 155) * 33; x = Math.cos(a + r * 0.15) * r; y = Math.sin(a + r * 0.15) * r * 0.6; }
    if (index === 4) { const r = Math.sqrt(j / 155) * 30; x = Math.cos(a) * r * 1.2; y = Math.sin(a) * r * 0.7 + Math.sin(x * 0.13) * 6; }
    dots += `<circle cx="${55 + x}" cy="${42 + y}" r="${0.6 + (j % 4) * 0.16}" opacity="${0.3 + (j % 5) * 0.14}"/>`;
  }
  return `<svg viewBox="0 0 110 84" fill="${colors[index]}" aria-hidden="true">${dots}</svg>`;
}
$('preset-grid').innerHTML = presets.map((preset, i) => `<button class="preset-card ${i === 0 ? 'active' : ''}" data-preset="${i}" aria-pressed="${i === 0}"><div class="preset-art">${presetArt(i)}</div><span>${preset.name}<span class="preset-indicator">${i === 0 ? '●' : '+'}</span></span></button>`).join('');

function updateChrome() {
  placement.sync();
  $('formation').setAttribute('data-value', config.formation);
  ($('formation') as HTMLSelectElement).value = config.formation;
  $('family-caption').textContent = familyNames[formations.indexOf(config.formation)].toUpperCase();
  $('particle-count').textContent = `${config.count.toLocaleString()} particles`;
  $('seed-button').innerHTML = `${config.seed} ${icon('shuffle')}`;
  $('transport-hint').textContent = config.mode === 'flow' ? 'Always evolving. Never quite the same.' : `A seamless return. Every ${config.duration} seconds.`;
  document.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach(button => {
    const selected = button.dataset.mode === config.mode;
    button.classList.toggle('selected', selected); button.setAttribute('aria-pressed', String(selected));
  });
  document.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach(button => {
    const selected = Number(button.dataset.preset) === activePreset && !modified;
    button.classList.toggle('active', selected); button.setAttribute('aria-pressed', String(selected));
    button.querySelector('.preset-indicator')!.textContent = selected ? '●' : '+';
  });
  $('stage').style.setProperty('--scene-background', config.background);
  $('stage').classList.toggle('transparent', config.transparent);
  $('play').innerHTML = icon(wantsPlaying ? 'pause' : 'play');
  $('play').setAttribute('aria-label', wantsPlaying ? 'Pause animation' : 'Play animation');
}
function apply(next: ParticleConfig, rebuildPanel = false) {
  try {
    effect?.update(next);
    config = effect?.getConfig() ?? validateConfig(next);
    updateChrome();
    if (rebuildPanel) buildPane();
  } catch (error) { toast(error instanceof Error ? error.message : 'Unable to apply settings.'); }
}
const notes: Record<string, [string, string]> = {
  look: ['Select a color to see swatches or choose a custom color.', 'Tip: a little size variation makes a dense field feel natural.'],
  shape: ['Give the particles a place to belong.', 'Density changes the number of particles. Scale changes the space they occupy.'],
  motion: ['Find the space between order and chance.', 'Shape hold keeps particles near their formation. Lower it to let them wander.'],
  view: ['A different angle changes everything.', 'Pointer forces act around the cursor, on the center plane of the scene.'],
};
type ColorKey = 'background' | 'backgroundEnd' | 'backgroundAccent' | 'colorA' | 'colorB' | 'colorC';
const formationMotionHelp: Record<ParticleConfig['formation'], string> = {
  rings: 'Waves of color radiate from the center of the rings.',
  waves: 'The gradient bends with the crests of the wave sheet.',
  ribbons: 'The ribbons pull folds of color along their twists.',
  vortex: 'The gradient turns with the spinning particles.',
  cloud: 'Pockets of color drift with the particle cloud.',
};
const gradientMotionHelp = {
  off: '',
  spin: 'Particle motion rotates the gradient around its center.',
  ripple: 'The center cycles through Background → End color → Accent color → Background. Faster particles send the colors outward faster.',
  wave: 'The particles bend the gradient into waves.',
  stir: 'Passing particles pull nearby mesh colors along their paths. The folds ease back over about a second.',
};
let editingColor: ColorKey = 'colorA';
const colorPicker = createColorPicker(value => {
  modified = true;
  apply({ ...config, [editingColor]: value });
  const button = document.getElementById(`edit-${editingColor}`);
  if (button) {
    button.style.setProperty('--swatch', config[editingColor]);
    button.querySelector('code')!.textContent = config[editingColor];
  }
});

function addColorControls(container: HTMLElement) {
  const colors = document.createElement('div');
  colors.className = 'studio-colors';
  function addColor(key: ColorKey, label: string, parent = colors) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'studio-color-row';
    button.id = `edit-${key}`;
    button.setAttribute('aria-haspopup', 'dialog');
    button.style.setProperty('--swatch', config[key]);
    const chip = document.createElement('span');
    chip.className = 'studio-color-chip';
    const hex = document.createElement('code');
    hex.textContent = config[key];
    button.append(chip, document.createTextNode(label), hex);
    button.addEventListener('click', () => {
      editingColor = key;
      colorPicker.open(label, config[key], button);
    });
    parent.append(button);
    return button;
  }
  const background = document.createElement('div');
  background.className = 'background-controls';
  background.innerHTML = `
    <label class="background-fill">Background fill
      <select id="background-fill"><option value="solid">Solid</option><option value="linear">Linear gradient</option><option value="radial">Radial gradient</option><option value="mesh">Mesh gradient</option></select>
    </label>
    <div class="background-stops"></div>
    <label class="background-range" for="background-angle">Angle <output></output>
      <input id="background-angle" type="range" min="0" max="360" step="1" aria-label="Gradient angle">
    </label>
    <div class="background-motion">
      <label class="background-fill">Gradient motion
        <select id="background-motion" aria-describedby="background-motion-help">
          <option value="off">Still</option><option value="formation">Follow formation</option>
          <option value="spin">Spin</option><option value="ripple">Ripples</option><option value="wave">Waves</option>
          <option value="stir">Stir</option>
        </select>
      </label>
      <label class="studio-transparent"><input id="background-ripples" type="checkbox" aria-describedby="background-motion-help">Ripples</label>
      <label class="background-range" for="background-influence">Particle influence <output></output>
        <input id="background-influence" type="range" min="0" max="100" step="1" aria-label="Particle influence">
      </label>
      <p id="background-motion-help" class="background-help"></p>
    </div>
    <details class="background-texture"><summary>Texture</summary>
      <label class="studio-transparent"><input type="checkbox">Dither gradient</label>
      <label class="background-range" for="background-grain">Grain <output></output>
        <input id="background-grain" type="range" min="0" max="100" step="1" aria-label="Background grain">
      </label>
      <p class="background-help texture-help"></p>
    </details>`;
  const stops = background.querySelector<HTMLDivElement>('.background-stops')!;
  addColor('background', 'Background', stops);
  const secondStop = addColor('backgroundEnd', 'End color', stops);
  const accentStop = addColor('backgroundAccent', 'Accent color', stops);
  const fill = background.querySelector<HTMLSelectElement>('#background-fill')!;
  const motionGroup = background.querySelector<HTMLDivElement>('.background-motion')!;
  const motion = background.querySelector<HTMLSelectElement>('#background-motion')!;
  const stirOption = motion.querySelector<HTMLOptionElement>('[value="stir"]')!;
  const ripples = background.querySelector<HTMLInputElement>('#background-ripples')!;
  const motionHelp = background.querySelector<HTMLParagraphElement>('#background-motion-help')!;
  const influence = background.querySelector<HTMLInputElement>('#background-influence')!;
  const angle = background.querySelector<HTMLInputElement>('#background-angle')!;
  const grain = background.querySelector<HTMLInputElement>('#background-grain')!;
  const dither = background.querySelector<HTMLInputElement>('details input[type=checkbox]')!;
  colors.append(background);
  function setRange(input: HTMLInputElement, value: number, unit: string) {
    input.value = String(value);
    input.parentElement!.querySelector('output')!.value = `${value}${unit}`;
    input.setAttribute('aria-valuetext', `${value}${unit}`);
  }
  function syncBackground() {
    const gradient = config.backgroundMode !== 'solid';
    const mesh = config.backgroundMode === 'mesh';
    if (mesh && !stirOption.parentElement) motion.append(stirOption);
    if (!mesh) stirOption.remove();
    const response = !mesh && config.backgroundMotion === 'stir' ? 'off' : config.backgroundMotion;
    background.hidden = config.transparent;
    fill.value = config.backgroundMode;
    motion.value = response;
    const following = response === 'formation';
    const canLayerRipples = following || response === 'stir';
    ripples.parentElement!.hidden = !canLayerRipples;
    ripples.checked = config.backgroundRipples;
    secondStop.hidden = !gradient;
    accentStop.hidden = !gradient || (!mesh && !usesBackgroundRipples(config));
    motionGroup.hidden = !gradient;
    influence.parentElement!.hidden = response === 'off';
    motionHelp.hidden = response === 'off';
    motionHelp.textContent = following ? formationMotionHelp[config.formation] : gradientMotionHelp[response];
    if (response === 'stir' && config.backgroundRipples) {
      motionHelp.textContent = 'Waves cycle outward from the center through Background, End color, and Accent color. Passing particles bend each band along their paths.';
    } else if (canLayerRipples) {
      motionHelp.textContent += config.backgroundRipples
        ? ' ' + gradientMotionHelp.ripple
        : ' Enable Ripples to send the gradient colors outward in sequence.';
    }
    angle.parentElement!.hidden = config.backgroundMode !== 'linear';
    dither.parentElement!.hidden = !gradient;
    dither.checked = config.backgroundDither;
    setRange(angle, config.backgroundAngle, '°');
    setRange(grain, Math.round(config.backgroundGrain * 100), '%');
    setRange(influence, Math.round(config.backgroundInfluence * 100), '%');
    background.querySelector('.texture-help')!.textContent = gradient
      ? 'Dithering softens color bands. Grain adds a fixed speckled texture.'
      : 'Grain adds a fixed speckled texture.';
  }
  function editBackground(patch: Partial<ParticleConfig>) {
    modified = true;
    apply({ ...config, ...patch });
    syncBackground();
  }
  fill.addEventListener('change', () => {
    const backgroundMode = fill.value as ParticleConfig['backgroundMode'];
    let backgroundMotion = config.backgroundMotion;
    if (backgroundMode === 'mesh' && backgroundMotion === 'off') backgroundMotion = 'formation';
    if (backgroundMode !== 'mesh' && backgroundMotion === 'stir') backgroundMotion = 'off';
    editBackground({ backgroundMode, backgroundMotion });
  });
  motion.addEventListener('change', () => editBackground({ backgroundMotion: motion.value as ParticleConfig['backgroundMotion'] }));
  ripples.addEventListener('change', () => editBackground({ backgroundRipples: ripples.checked }));
  influence.addEventListener('input', () => editBackground({ backgroundInfluence: influence.valueAsNumber / 100 }));
  angle.addEventListener('input', () => editBackground({ backgroundAngle: angle.valueAsNumber }));
  grain.addEventListener('input', () => editBackground({ backgroundGrain: grain.valueAsNumber / 100 }));
  dither.addEventListener('change', () => editBackground({ backgroundDither: dither.checked }));
  syncBackground();
  const transparent = document.createElement('label');
  transparent.className = 'studio-transparent';
  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.checked = config.transparent;
  checkbox.addEventListener('change', () => {
    editBackground({ transparent: checkbox.checked });
  });
  transparent.append(checkbox, document.createTextNode('Transparent background'));
  colors.append(transparent);
  const heading = document.createElement('h3');
  heading.textContent = 'Particle palette';
  colors.append(heading);
  addColor('colorA', 'Color 1');
  addColor('colorB', 'Color 2');
  addColor('colorC', 'Color 3');
  container.append(colors);
}
function buildPane() {
  pane?.dispose(); $('pane').replaceChildren();
  if (activePanel === 'look') addColorControls($('pane'));
  pane = new Pane({ container: $('pane') });
  $('panel-description').textContent = notes[activePanel][0];
  $('control-help').textContent = notes[activePanel][1];
  const bind = (key: keyof ParticleConfig, label: string, help: string, options: Record<string, unknown> = {}) => {
    const bound = { ...config };
    const range = ranges[key as keyof typeof ranges];
    const binding = pane!.addBinding(bound, key, { label, ...(range ? { min: range[0], max: range[1], step: key === 'count' ? 1024 : ['seed', 'rings', 'frequency', 'duration', 'tiltX', 'tiltY'].includes(key) ? 1 : 0.01 } : {}), ...options });
    binding.element.title = help;
    binding.element.querySelectorAll<HTMLInputElement>('input, select, button, [role="slider"]').forEach((input, i) => input.setAttribute('aria-label', i === 0 ? label : `${label} ${i + 1}`));
    binding.on('change', (event) => {
      if (key === 'count' && !event.last) return;
      modified = true;
      apply({ ...config, [key]: event.value });
      // Let Tweakpane finish dispatching its change event before disposing controls.
      if (key === 'pointer') queueMicrotask(buildPane);
    });
  };
  const separator = (title: string) => pane!.addBlade({ view: 'text', label: '', value: title, parse: (v: string) => v, disabled: true });
  if (activePanel === 'look') {
    bind('gradient', 'Gradient', 'Map color to distance from center, height, or depth.', { options: { Radial: 'radius', Vertical: 'height', Depth: 'depth' } });
    separator('THE INDIVIDUAL DOT');
    bind('size', 'Size', 'Particle size in pixels at the reference camera distance.');
    bind('sizeVariation', 'Variation', 'How much individual particle sizes differ.');
    bind('opacity', 'Opacity', 'Visibility of each particle.');
    bind('glow', 'Soft glow', 'A soft halo around each dot, without a full-screen bloom pass.');
  } else if (activePanel === 'shape') {
    bind('count', 'Particles', 'The exact number of rendered particles. Changes restart the simulation.');
    bind('scale', 'Scale', 'Overall formation size.');
    bind('depth', 'Depth', 'The amount of space occupied in the third dimension.');
    separator('FORMATION');
    if (config.formation === 'rings') { bind('rings', 'Ring count', 'Number of concentric rings.'); bind('spacing', 'Spacing', 'Distance between rings.'); }
    if (config.formation !== 'cloud') bind('thickness', 'Thickness', 'Thickness of each ring, sheet, or ribbon.');
    bind('amplitude', 'Wave height', 'Strength of the underlying wave deformation.');
    if (config.formation !== 'ribbons') bind('frequency', 'Frequency', 'Number of ripples or lobes in the formation.');
    if (['ribbons', 'vortex'].includes(config.formation)) bind('twist', 'Twist', 'Turns along the ribbons or across the vortex.');
    if (['vortex', 'cloud'].includes(config.formation)) bind('radius', 'Radius', 'The radius of the original particle distribution.');
  } else if (activePanel === 'motion') {
    if (config.mode === 'loop') {
      bind('duration', 'Loop seconds', 'Duration of the seamless cycle.');
      $('control-help').textContent = 'Duration sets the pace of the loop. Use Move below the preview to place the formation.';
    } else bind('speed', 'Speed', 'Simulation speed. Higher values evolve more quickly.');
    bind('turbulence', 'Turbulence', 'Strength of the organic noise field.');
    bind('noiseScale', 'Noise scale', 'Low values make broad currents; high values add small details.');
    bind('swirl', 'Swirl', config.mode === 'flow' ? 'Rotational force around the center.' : 'Periodic rotational sway.');
    bind('shapeHold', 'Shape hold', 'High values preserve structure. Low values allow more deformation.');
    separator('REPRODUCIBILITY');
    bind('seed', 'Seed', 'Reproduce the initial particle distribution. Flow paths can vary across devices.', { step: 1 });
  } else {
    bind('tiltX', 'Tilt X', 'Tilt the formation around its horizontal axis.');
    bind('tiltY', 'Tilt Y', 'Tilt the formation around its vertical axis.');
    bind('zoom', 'Zoom', 'Camera magnification.');
    if (config.mode === 'flow') {
      separator('POINTER INTERACTION');
      bind('pointer', 'Behavior', 'Optional attraction or repulsion centered on your pointer.', { options: { Off: 'off', Attract: 'attract', Repel: 'repel' } });
      if (config.pointer !== 'off') { bind('pointerStrength', 'Strength', 'How strongly the pointer moves nearby particles.'); bind('pointerRadius', 'Radius', 'Reach of the pointer force.'); }
    } else $('control-help').textContent = 'Pointer forces are disabled in Loop mode so every cycle returns to the same state.';
  }
}

$('canvas-host').addEventListener('particleflow:stats', (event) => {
  const stats = (event as CustomEvent<ParticleStats>).detail;
  $('fps').textContent = stats.running ? `${stats.fps || '—'} FPS` : 'PAUSED';
});
$('canvas-host').addEventListener('particleflow:warning', (event) => {
  warning = (event as CustomEvent<string>).detail;
  $('stage-message').textContent = warning; $('stage-message').hidden = false;
  if (effect) { config = effect.getConfig(); updateChrome(); buildPane(); }
});
try { effect = createParticleFlow($('canvas-host'), config); config = effect.getConfig(); }
catch (error) {
  $<HTMLButtonElement>('move-formation').disabled = true;
  $('stage-message').textContent = error instanceof Error ? error.message : 'Unable to initialize graphics.';
  $('stage-message').hidden = false;
  wantsPlaying = false;
}
updateChrome(); buildPane();

document.querySelectorAll<HTMLButtonElement>('[data-panel]').forEach(button => {
  button.addEventListener('click', () => {
    activePanel = button.dataset.panel!;
    document.querySelectorAll<HTMLButtonElement>('[data-panel]').forEach(tab => { const selected = tab === button; tab.classList.toggle('selected', selected); tab.setAttribute('aria-selected', String(selected)); tab.tabIndex = selected ? 0 : -1; });
    $('pane').setAttribute('aria-labelledby', button.id); buildPane();
  });
  button.addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const tabs = [...document.querySelectorAll<HTMLButtonElement>('[data-panel]')];
    const index = event.key === 'Home' ? 0 : event.key === 'End' ? 3 : (tabs.indexOf(button) + (event.key === 'ArrowRight' ? 1 : 3)) % 4;
    tabs[index].focus(); tabs[index].click();
  });
});
document.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach(button => button.addEventListener('click', () => {
  modified = true; apply({ ...config, mode: button.dataset.mode as ParticleConfig['mode'] }, true);
}));
document.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach(button => button.addEventListener('click', () => {
  activePreset = Number(button.dataset.preset); modified = false;
  const preset = presets[activePreset];
  $('preset-title').textContent = `${preset.name}.`; $('preset-description').textContent = preset.description;
  apply({ ...preset.config, mode: config.mode, duration: config.duration }, true);
}));
$('formation').addEventListener('change', () => {
  modified = true; $('preset-title').textContent = 'Untitled.';
  $('preset-description').textContent = 'A new direction. Make it your own.';
  apply({ ...config, formation: ($('formation') as HTMLSelectElement).value as ParticleConfig['formation'] }, true);
});
$('play').addEventListener('click', () => { wantsPlaying = !wantsPlaying; wantsPlaying ? effect?.play() : effect?.pause(); updateChrome(); });
$('restart').addEventListener('click', () => { effect?.restart(); toast('Restarted from the same seed.'); });
$('reset').addEventListener('click', () => { modified = false; const p = presets[activePreset]; $('preset-title').textContent = `${p.name}.`; $('preset-description').textContent = p.description; apply({ ...p.config }, true); toast('Restored the starting preset.'); });
$('randomize').addEventListener('click', () => { modified = true; $('preset-title').textContent = 'Discovery.'; $('preset-description').textContent = 'A familiar palette. An unexpected form.'; apply(randomizeConfig(config, newSeed()), true); });
$('seed-button').addEventListener('click', () => { modified = true; apply({ ...config, seed: newSeed() }, activePanel === 'motion'); });
$('controls-toggle').addEventListener('click', () => {
  const collapsed = document.querySelector('main')!.classList.toggle('controls-collapsed');
  $('controls-toggle').setAttribute('aria-expanded', String(!collapsed));
  $('controls-toggle').querySelector('span')!.textContent = collapsed ? 'Show controls' : 'Hide controls';
  $('inspector').inert = collapsed;
});
const stage = $('stage');
const fullscreenButton = $('fullscreen');
const artworkWindow = document.createElement('dialog');
artworkWindow.className = 'artwork-window';
artworkWindow.setAttribute('aria-label', 'Fullscreen artwork. Press Escape or click the artwork to exit.');
document.body.append(artworkWindow);
let stagePlaceholder: Comment | undefined;

fullscreenButton.addEventListener('click', async () => {
  if (document.fullscreenEnabled && stage.requestFullscreen) {
    try {
      await stage.requestFullscreen();
      if (!$('placement-surface').hidden) $('placement-surface').focus({ preventScroll: true });
      return;
    } catch { /* Some embedded browsers reject fullscreen. Use their full viewport. */ }
  }
  stagePlaceholder = document.createComment('Particle preview');
  stage.before(stagePlaceholder);
  artworkWindow.append(stage);
  artworkWindow.showModal();
});
artworkWindow.addEventListener('close', () => {
  stagePlaceholder?.replaceWith(stage);
  stagePlaceholder = undefined;
  fullscreenButton.focus({ preventScroll: true });
});
stage.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement) fullscreenButton.focus({ preventScroll: true });
});
stage.addEventListener('click', event => {
  if (event.target !== stage && !$('canvas-host').contains(event.target as Node)) return;
  if (artworkWindow.open) artworkWindow.close();
  else if (document.fullscreenElement === stage) void document.exitFullscreen();
});
if (import.meta.hot) import.meta.hot.dispose(() => artworkWindow.remove());

const dialog = $('dialog') as HTMLDialogElement;
function openDialog(kicker: string, content: string) {
  $('dialog-kicker').textContent = kicker; $('dialog-content').innerHTML = content; dialog.showModal();
}
$('close-dialog').addEventListener('click', () => dialog.close());
dialog.addEventListener('click', event => { if (event.target === dialog) { const r = dialog.getBoundingClientRect(); if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) dialog.close(); } });
const storageKey = 'particle-flow.presets.v1';
type SavedPreset = { name: string; config: ParticleConfig };
function readSaved(): SavedPreset[] {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(storageKey) || '[]');
    if (!Array.isArray(data)) return [];
    return data.flatMap(item => { try { return typeof item.name === 'string' ? [{ name: item.name, config: validateConfig(item.config) }] : []; } catch { return []; } });
  } catch { return []; }
}
function updateSavedCount() { $('saved-count').textContent = String(readSaved().length); }
updateSavedCount();
$('save-preset').addEventListener('click', () => {
  openDialog('KEEP A GOOD THING', '<h2>Save this moment.</h2><p>Keep these settings in this browser. Export JSON for a portable copy.</p><form id="save-form"><label for="preset-name">Preset name</label><input id="preset-name" maxlength="60" required placeholder="A name for this atmosphere" autofocus /><button class="button primary" type="submit">Save preset</button></form>');
  $('save-form').addEventListener('submit', event => {
    event.preventDefault(); const name = ($('preset-name') as HTMLInputElement).value.trim(); if (!name) return;
    try { const saved = readSaved(); saved.push({ name, config: { ...config } }); localStorage.setItem(storageKey, JSON.stringify(saved)); updateSavedCount(); dialog.close(); toast('Preset saved in this browser.'); }
    catch { toast('Browser storage is unavailable or full. Export JSON to keep your preset.'); }
  });
});
$('load-preset').addEventListener('click', () => {
  const saved = readSaved();
  openDialog('YOUR COLLECTION', `<h2>Saved atmospheres.</h2><p>${saved.length ? 'Pick up where you left off.' : 'Your collection starts with a little experimentation. Save a preset to find it here.'}</p><div id="saved-list"></div>`);
  saved.forEach(preset => { const button = document.createElement('button'); button.className = 'saved-item'; button.textContent = preset.name; button.addEventListener('click', () => { modified = true; $('preset-title').textContent = `${preset.name}.`; $('preset-description').textContent = 'From your personal collection.'; apply(preset.config, true); dialog.close(); }); $('saved-list').append(button); });
});
$('import-preset').addEventListener('click', () => ($('import-file') as HTMLInputElement).click());
$('import-file').addEventListener('change', async () => {
  const input = $('import-file') as HTMLInputElement; const file = input.files?.[0]; if (!file) return;
  try { if (file.size > 100_000) throw new Error('Preset files must be smaller than 100 KB.'); const next = parsePreset(await file.text()); modified = true; apply(next, true); $('preset-title').textContent = 'Imported.'; $('preset-description').textContent = 'Your settings, back in motion.'; toast('Preset imported.'); }
  catch (error) { toast(error instanceof Error ? error.message : 'Invalid preset file.'); }
  input.value = '';
});
function embedCode() {
  return `import { createParticleFlow } from './particle-flow.js';\n\nconst config = await fetch('./particle-flow.json').then(r => r.json());\nconst effect = createParticleFlow(\n  document.querySelector('#particles'),\n  config\n);\n\n// effect.update({ colorA: '#ffffff' });\n// effect.pause(); effect.play(); effect.restart();\n// effect.destroy(); // Call when removing the effect.`;
}
$('export-button').addEventListener('click', () => {
  const libraryPath = import.meta.env.DEV ? './dist/embed/particle-flow.js' : './embed/particle-flow.js';
  openDialog('PARTICLE FLOW', `<h2>Export composition</h2>
    <section id="gif-export" aria-label="Seamless GIF"></section>
    <details class="embed-export"><summary>Website embed &amp; settings</summary>
      <div class="export-files">
        <button id="download-json"><strong>Settings</strong><span>particle-flow.json</span>${icon('export')}</button>
        <a href="${libraryPath}" download="particle-flow.js"><strong>Renderer</strong><span>Self-contained ES module</span>${icon('export')}</a>
        <button id="download-html"><strong>HTML example</strong><span>A working starting point</span>${icon('export')}</button>
      </div>
      <div class="code-heading"><span>INITIALIZATION</span><button id="copy-code">Copy code</button></div>
      <pre><code id="embed-code"></code></pre>
      <p class="export-note">Put the three files in the same folder and serve over HTTP. Give <code>#particles</code> a width and height. Include the <a href="./THIRD-PARTY-NOTICES.txt" download>dependency notices</a> when distributing the renderer.</p>
    </details>`);
  const disposeExport = mountGifExport($('gif-export'), { ...config }, $('canvas-host'), $('preset-title').textContent || config.formation);
  dialog.addEventListener('close', disposeExport, { once: true });
  $('embed-code').textContent = embedCode();
  $('download-json').addEventListener('click', () => download(JSON.stringify(config, null, 2), 'particle-flow.json'));
  $('download-html').addEventListener('click', () => download(`<!doctype html>\n<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Particle Flow</title>\n<style>html,body{margin:0;background:#101719}#particles{width:100%;height:100svh}</style>\n<div id="particles"></div>\n<script type="module">\n${embedCode()}\n</script>\n</html>`, 'index.html', 'text/html'));
  $('copy-code').addEventListener('click', async () => { try { await navigator.clipboard.writeText(embedCode()); $('copy-code').textContent = 'Copied'; } catch { toast('Clipboard is unavailable. Select and copy the code below.'); } });
});
$('about-button').addEventListener('click', () => openDialog('A LITTLE UNDER THE SURFACE', `<h2>Rules, with room<br>for surprise.</h2><p>Every dot is calculated live. A formation gives it somewhere to start; a field of mathematical noise gives it somewhere to go.</p><div class="about-modes"><div><h3>Flow</h3><p>Particles follow currents, swirl, and respond to forces. Shape hold pulls them home. A seed repeats the starting conditions, though trajectories can differ between devices.</p></div><div><h3>Loop</h3><p>Every position follows a periodic formula. After the chosen duration, it returns seamlessly. Pointer forces stay off, and settings must remain unchanged during a cycle.</p></div></div><p>Inspired by TRM’s particle artwork. Built independently with Three.js, Tweakpane, and Ashima / stegu noise. No prerecorded animation or AI service.</p><p class="export-note">For slower devices, try Echo · light. Loop mode uses less computation. Hover over a control for a description.</p>`));
if (import.meta.hot) import.meta.hot.dispose(() => { placement.dispose(); effect?.destroy(); pane?.dispose(); colorPicker.dispose(); clearTimeout(toastTimer); });

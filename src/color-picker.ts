type Swatch = readonly [name: string, hex: string];

const swatches: readonly Swatch[] = [
  ['White', '#ffffff'], ['Cream', '#f2deb6'], ['Peach', '#fdb27a'], ['Coral', '#e77767'],
  ['Blush', '#f7ccf2'], ['Lavender', '#b699e2'], ['Iris', '#6181dc'], ['Marine', '#5387b7'],
  ['Ice', '#c8fff1'], ['Aqua', '#61d8de'], ['Sage', '#a6d4b1'], ['Pear', '#efffd4'],
  ['Black', '#000000'], ['Navy', '#080f36'], ['Deep teal', '#102323'], ['Plum', '#25161c'],
];

/** A swatch dialog for the studio. The actual color well delegates custom picking to the browser. */
export function createColorPicker(onPick: (value: string) => void) {
  const dialog = document.createElement('dialog');
  dialog.className = 'color-picker';
  dialog.setAttribute('aria-labelledby', 'picker-title');
  dialog.innerHTML = `
    <h2 id="picker-title"></h2>
    <fieldset class="picker-presets">
      <legend>Swatches</legend>
      <div class="picker-grid"></div>
    </fieldset>
    <div class="picker-custom">
      <label class="picker-well">Custom color<input type="color" autocomplete="off"></label>
      <label class="picker-hex">Hex<input type="text" autocomplete="off" autocapitalize="off" spellcheck="false" aria-describedby="picker-error"></label>
    </div>
    <p id="picker-error" class="picker-error" aria-live="polite"></p>
    <form method="dialog"><button class="button primary" value="done">Done</button></form>`;
  document.body.append(dialog);

  const title = dialog.querySelector('h2')!;
  const grid = dialog.querySelector<HTMLElement>('.picker-grid')!;
  const nativeInput = dialog.querySelector<HTMLInputElement>('input[type=color]')!;
  const hexInput = dialog.querySelector<HTMLInputElement>('input[type=text]')!;
  const errorText = dialog.querySelector<HTMLElement>('.picker-error')!;
  let current = '';
  let trigger: HTMLButtonElement | undefined;

  const radios = swatches.map(([name, hex]) => {
    const label = document.createElement('label');
    label.className = 'picker-option';
    label.style.setProperty('--swatch', hex);
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'particle-color-swatch';
    input.value = hex;
    input.setAttribute('aria-label', `${name}, ${hex}`);
    const chip = document.createElement('span');
    chip.className = 'picker-chip';
    chip.setAttribute('aria-hidden', 'true');
    label.append(input, chip, document.createTextNode(name));
    grid.append(label);
    input.addEventListener('change', () => choose(hex));
    return input;
  });

  function clearError() {
    hexInput.removeAttribute('aria-invalid');
    errorText.textContent = '';
  }
  function sync(value: string) {
    current = value.toLowerCase();
    nativeInput.value = current;
    hexInput.value = current;
    for (const radio of radios) radio.checked = radio.value === current;
    clearError();
  }
  function choose(value: string) {
    if (current !== value.toLowerCase()) onPick(value);
    sync(value);
  }
  function commitHex() {
    const value = hexInput.value.trim().replace(/^#/, '');
    if (/^[\da-f]{6}$/i.test(value)) {
      choose(`#${value.toLowerCase()}`);
      return true;
    }
    hexInput.setAttribute('aria-invalid', 'true');
    errorText.textContent = 'Enter six hex digits, for example #61d8de.';
    return false;
  }

  nativeInput.addEventListener('input', () => choose(nativeInput.value));
  nativeInput.addEventListener('change', () => choose(nativeInput.value));
  hexInput.addEventListener('input', clearError);
  hexInput.addEventListener('change', commitHex);
  hexInput.addEventListener('keydown', event => {
    if (event.key === 'Enter') {
      event.preventDefault();
      if (commitHex()) dialog.close();
    }
  });
  dialog.querySelector('form')!.addEventListener('submit', event => {
    if (!commitHex()) {
      event.preventDefault();
      hexInput.focus();
    }
  });
  dialog.addEventListener('close', () => {
    if (trigger?.isConnected) trigger.focus({ preventScroll: true });
  });
  return {
    open(label: string, value: string, button: HTMLButtonElement) {
      trigger = button;
      title.textContent = label;
      sync(value);
      dialog.showModal();
      (radios.find(radio => radio.checked) ?? radios[0]).focus({ preventScroll: true });
    },
    dispose() { dialog.remove(); },
  };
}

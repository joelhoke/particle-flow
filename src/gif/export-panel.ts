import type { ParticleConfig } from '../engine/config';
import type { createLoopCapture } from '../engine/loop-capture';
import './export-panel.css';

export function mountGifExport(section: HTMLElement, config: ParticleConfig, preview: HTMLElement, name: string) {
  section.innerHTML = `
    <h3>Seamless GIF</h3>
    <p>${config.mode === 'flow' ? 'Export one cycle of this composition’s Loop motion. Select Loop in the studio to preview it.' : 'Export one full cycle at the proportions of your preview.'}${config.transparent ? ' Transparent edges use dithering to preserve soft particles.' : ''}</p>
    <form>
      <fieldset class="gif-settings">
        <legend class="gif-sr-only">GIF settings</legend>
        <label>Long edge<select name="edge"><option value="320">320 px</option><option value="480" selected>480 px</option><option value="640">640 px</option></select></label>
        <label>Frame rate<select name="fps"><option value="12">12 fps</option><option value="20" selected>20 fps</option><option value="25">25 fps</option></select></label>
        <label>Duration (s)<input name="duration" type="number" min="2" max="60" step="any" required></label>
      </fieldset>
      <span class="gif-size"></span>
      <progress hidden aria-label="GIF encoding progress"></progress>
      <div class="gif-actions">
        <button class="button primary" type="submit">Create GIF</button>
        <button class="button" type="button" hidden>Cancel</button>
        <a class="button primary" hidden>Download GIF</a>
      </div>
      <span class="gif-status" role="status"></span>
    </form>`;
  const form = section.querySelector('form')!;
  const settings = form.querySelector('fieldset')!;
  const duration = form.elements.namedItem('duration') as HTMLInputElement;
  const edge = form.elements.namedItem('edge') as HTMLSelectElement;
  const fps = form.elements.namedItem('fps') as HTMLSelectElement;
  const submit = form.querySelector<HTMLButtonElement>('[type="submit"]')!;
  const cancel = form.querySelector<HTMLButtonElement>('[type="button"]')!;
  const download = form.querySelector('a')!;
  const status = form.querySelector<HTMLElement>('.gif-status')!;
  const sizeText = form.querySelector<HTMLElement>('.gif-size')!;
  const progress = form.querySelector('progress')!;
  duration.value = String(config.duration);
  download.download = `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'particle-flow'}-${config.seed}.gif`;
  let job: AbortController | undefined;
  let fileUrl: string | undefined;

  function clearDownload() {
    if (fileUrl) URL.revokeObjectURL(fileUrl);
    fileUrl = undefined;
    download.removeAttribute('href');
    download.hidden = true;
    submit.hidden = false;
  }

  function getSize() {
    const rect = preview.getBoundingClientRect();
    const ratio = Number(edge.value) / Math.max(1, rect.width, rect.height);
    return {
      width: Math.max(1, Math.round(rect.width * ratio)),
      height: Math.max(1, Math.round(rect.height * ratio)),
      previewWidth: rect.width,
    };
  }

  function describe() {
    const { width, height } = getSize();
    const frames = Math.round(duration.valueAsNumber * Number(fps.value));
    sizeText.textContent = duration.validity.valid
      ? `${width} × ${height} px · ${frames} frames`
      : 'Choose a duration from 2 to 60 seconds.';
  }

  form.addEventListener('input', () => {
    clearDownload();
    status.textContent = '';
    describe();
  });
  const resize = new ResizeObserver(() => { if (!job && !fileUrl) describe(); });
  resize.observe(preview);
  describe();

  cancel.addEventListener('click', () => job?.abort());
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (job || !form.reportValidity()) return;
    clearDownload();
    const current = new AbortController();
    job = current;
    const size = getSize();
    const seconds = duration.valueAsNumber;
    const frameRate = Number(fps.value);
    describe();
    settings.disabled = true;
    submit.hidden = true;
    cancel.hidden = false;
    cancel.focus();
    progress.hidden = false;
    progress.max = Math.round(seconds * frameRate);
    progress.value = 0;
    status.textContent = 'Preparing animation…';
    let capture: ReturnType<typeof createLoopCapture> | undefined;
    try {
      const [{ createLoopCapture }, { encodeLoopGif }] = await Promise.all([
        import('../engine/loop-capture'), import('./encode'),
      ]);
      current.signal.throwIfAborted();
      capture = createLoopCapture({ ...config, duration: seconds }, size);
      const blob = await encodeLoopGif({
        ...size, duration: seconds, fps: frameRate, transparent: config.transparent,
        renderFrame: capture.renderFrame, signal: current.signal,
        onProgress(completed) {
          progress.value = completed;
          if (completed === 0) status.textContent = 'Encoding GIF…';
        },
      });
      current.signal.throwIfAborted();
      fileUrl = URL.createObjectURL(blob);
      download.href = fileUrl;
      download.hidden = false;
      status.textContent = `GIF ready · ${new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(blob.size / 1_000_000)} MB`;
    } catch (error) {
      status.textContent = current.signal.aborted ? 'Export canceled.' : error instanceof Error ? error.message : 'Unable to export this GIF.';
    } finally {
      capture?.dispose();
      job = undefined;
      settings.disabled = false;
      submit.hidden = Boolean(fileUrl);
      progress.hidden = true;
      cancel.hidden = true;
      if (section.closest('dialog[open]')) (fileUrl ? download : submit).focus();
    }
  });
  return () => {
    job?.abort();
    clearDownload();
    resize.disconnect();
  };
}

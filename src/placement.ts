import type { ParticleConfig } from './engine/config';

type Position = Pick<ParticleConfig, 'positionX' | 'positionY'>;

/** The editing surface takes over pointer input only while the move tool is active. */
export function createPlacementTool(
  surface: HTMLElement,
  toggle: HTMLButtonElement,
  tools: HTMLElement,
  getPosition: () => Position,
  move: (position: Position) => void,
) {
  const x = tools.querySelector<HTMLInputElement>('[name="position-x"]')!;
  const y = tools.querySelector<HTMLInputElement>('[name="position-y"]')!;
  const center = tools.querySelector<HTMLButtonElement>('button')!;
  const events = new AbortController();
  const options = { signal: events.signal };
  const clamp = (offset: number) => Math.min(0.5, Math.max(-0.5, offset));
  let drag: { id: number; startX: number; startY: number; width: number; height: number; origin: Position; moved: boolean } | undefined;
  let suppressClick = false;
  let scheduledFrame = 0;
  let pending: Position | undefined;

  function sync() {
    const { positionX, positionY } = getPosition();
    for (const [input, position] of [[x, positionX], [y, positionY]] as const) {
      const percent = Math.round((position + 0.5) * 100);
      input.value = String(percent);
      input.setAttribute('aria-valuetext', `${percent}%`);
      input.parentElement!.querySelector('output')!.value = `${percent}%`;
    }
    center.disabled = positionX === 0 && positionY === 0;
  }
  function flush() {
    if (scheduledFrame) cancelAnimationFrame(scheduledFrame);
    scheduledFrame = 0;
    if (pending) move(pending);
    pending = undefined;
  }
  function stopDrag() {
    const id = drag?.id;
    drag = undefined;
    surface.classList.remove('dragging');
    if (id !== undefined && surface.hasPointerCapture(id)) surface.releasePointerCapture(id);
  }
  function setActive(active: boolean) {
    flush();
    stopDrag();
    suppressClick = false;
    surface.hidden = tools.hidden = !active;
    toggle.setAttribute('aria-pressed', String(active));
    if (active) surface.focus({ preventScroll: true });
    else toggle.focus({ preventScroll: true });
  }
  toggle.addEventListener('click', () => setActive(surface.hidden), options);
  center.addEventListener('click', () => move({ positionX: 0, positionY: 0 }), options);
  x.addEventListener('input', () => move({ ...getPosition(), positionX: x.valueAsNumber / 100 - 0.5 }), options);
  y.addEventListener('input', () => move({ ...getPosition(), positionY: y.valueAsNumber / 100 - 0.5 }), options);

  surface.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || drag) return;
    const { width, height } = surface.getBoundingClientRect();
    if (!width || !height) return;
    suppressClick = false;
    drag = { id: event.pointerId, startX: event.clientX, startY: event.clientY, width, height,
      origin: getPosition(), moved: false };
    surface.setPointerCapture(event.pointerId);
    surface.classList.add('dragging');
    surface.focus({ preventScroll: true });
  }, options);
  function follow(event: PointerEvent) {
    if (!drag || drag.id !== event.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    // Keep a tap usable for exiting fullscreen, including slight touch jitter.
    if (!drag.moved && Math.hypot(dx, dy) < 3) return;
    drag.moved = true;
    pending = { positionX: clamp(drag.origin.positionX + dx / drag.width),
      positionY: clamp(drag.origin.positionY + dy / drag.height) };
    if (!scheduledFrame) scheduledFrame = requestAnimationFrame(flush);
  }
  surface.addEventListener('pointermove', follow, options);
  surface.addEventListener('pointerup', event => {
    if (!drag || drag.id !== event.pointerId) return;
    follow(event);
    flush();
    suppressClick = drag.moved;
    stopDrag();
  }, options);
  function interrupt(event: PointerEvent) {
    if (drag?.id !== event.pointerId) return;
    flush();
    stopDrag();
  }
  surface.addEventListener('pointercancel', interrupt, options);
  surface.addEventListener('lostpointercapture', interrupt, options);
  surface.addEventListener('click', event => {
    if (!suppressClick) return;
    suppressClick = false;
    event.stopPropagation();
  }, options);
  surface.addEventListener('keydown', event => {
    if (drag || event.metaKey || event.ctrlKey || event.altKey) return;
    const { positionX, positionY } = getPosition();
    const step = event.shiftKey ? 0.05 : 0.01;
    switch (event.key) {
      case 'ArrowLeft': move({ positionX: clamp(positionX - step), positionY }); break;
      case 'ArrowRight': move({ positionX: clamp(positionX + step), positionY }); break;
      case 'ArrowUp': move({ positionX, positionY: clamp(positionY - step) }); break;
      case 'ArrowDown': move({ positionX, positionY: clamp(positionY + step) }); break;
      case 'Home': move({ positionX: 0, positionY: 0 }); break;
      case 'Escape':
        if (document.fullscreenElement || surface.closest('dialog[open]')) return;
        setActive(false);
        break;
      default: return;
    }
    event.preventDefault();
  }, options);
  return {
    sync,
    dispose() {
      events.abort();
      cancelAnimationFrame(scheduledFrame);
      stopDrag();
    },
  };
}

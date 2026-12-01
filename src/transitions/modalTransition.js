const overlayMeta = new WeakMap();

const FOCUSABLE_SELECTOR = [
  '[data-close]',
  '.ride-close',
  'button:not([disabled])',
  '[href]',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

function isReducedMotion(reduceMotion) {
  return Boolean(
    reduceMotion || window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
  );
}

function clearPending(overlayEl) {
  const state = overlayMeta.get(overlayEl);
  if (!state) return state;
  if (state.raf != null) {
    cancelAnimationFrame(state.raf);
    state.raf = null;
  }
  if (state.timer != null) {
    clearTimeout(state.timer);
    state.timer = null;
  }
  if (state.onTransitionEnd) {
    overlayEl.removeEventListener('transitionend', state.onTransitionEnd);
    state.onTransitionEnd = null;
  }
  return state;
}

function lockScroll(meta) {
  if (!meta.scrollLocked) {
    meta.prevOverflow = document.body.style.overflow;
    meta.scrollLocked = true;
  }
  document.documentElement.classList.add('modal-open');
  document.body.style.overflow = 'hidden';
}

function unlockScroll(meta) {
  document.documentElement.classList.remove('modal-open');
  if (meta?.scrollLocked) {
    document.body.style.overflow = meta.prevOverflow ?? '';
    meta.scrollLocked = false;
  } else {
    document.body.style.overflow = '';
  }
}

function focusOverlay(overlayEl) {
  if (!overlayEl || overlayEl.hidden) return;
  const target = overlayEl.querySelector(FOCUSABLE_SELECTOR);
  if (target && typeof target.focus === 'function') {
    target.focus({ preventScroll: true });
    return;
  }
  if (!overlayEl.hasAttribute('tabindex')) {
    overlayEl.setAttribute('tabindex', '-1');
  }
  overlayEl.focus({ preventScroll: true });
}

/**
 * Abre o overlay 3D da corrida com efeito zoom-warp escuro, brilho esmeralda
 * e revelação escalonada do lobby antes de mover o foco acessível.
 */
export function openRaceOverlay(overlayEl, triggerEl, onReady, reduceMotion = false) {
  if (!overlayEl) return;

  const meta = clearPending(overlayEl) || {};
  meta.triggerEl = triggerEl || meta.triggerEl || document.activeElement;
  overlayMeta.set(overlayEl, meta);

  lockScroll(meta);

  overlayEl.classList.remove('is-leaving', 'is-open', 'is-entering');
  overlayEl.hidden = false;
  overlayEl.setAttribute('aria-hidden', 'false');

  if (isReducedMotion(reduceMotion)) {
    onReady?.();
    overlayEl.classList.add('is-open');
    focusOverlay(overlayEl);
    return;
  }

  overlayEl.classList.add('is-entering');
  onReady?.();

  // Commit do frame inicial (incluindo .r-lobby-card montado por onReady) antes do zoom-warp
  void overlayEl.offsetWidth;

  meta.raf = requestAnimationFrame(() => {
    meta.raf = null;
    overlayEl.classList.remove('is-entering');
    overlayEl.classList.add('is-open');
    focusOverlay(overlayEl);
  });
}

/**
 * Fecha o overlay suavemente com zoom-out escuro antes de ocultá-lo no DOM.
 */
export function closeRaceOverlay(overlayEl, triggerEl, onDone, reduceMotion = false) {
  if (!overlayEl) return;

  const meta = clearPending(overlayEl) || {};
  const returnTarget = triggerEl || meta.triggerEl;
  overlayMeta.set(overlayEl, meta);

  unlockScroll(meta);

  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    clearPending(overlayEl);
    overlayEl.classList.remove('is-entering', 'is-open', 'is-leaving');
    overlayEl.hidden = true;
    overlayEl.setAttribute('aria-hidden', 'true');

    if (returnTarget && typeof returnTarget.focus === 'function' && returnTarget.isConnected) {
      returnTarget.focus({ preventScroll: true });
    }
    onDone?.();
  };

  if (isReducedMotion(reduceMotion) || overlayEl.hidden) {
    finish();
    return;
  }

  overlayEl.classList.remove('is-entering', 'is-open');
  overlayEl.classList.add('is-leaving');

  const onTransitionEnd = (e) => {
    if (e.target === overlayEl) {
      finish();
    }
  };
  meta.onTransitionEnd = onTransitionEnd;
  overlayEl.addEventListener('transitionend', onTransitionEnd);
  meta.timer = setTimeout(finish, 380);
}

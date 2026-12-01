import L from 'leaflet';
import {
  SECTION_VIEWS,
  animateChoropleth,
  animateMarkersPopIn,
  animateSegments,
  cancelLayerAnimations,
  crossfadeLegend,
  flyToSectionView,
  startMarchingAnts,
  stopMarchingAnts,
} from './layerTransitions.js';

const STATE_ACCENT_VAR = {
  rede: '--ciclovia',
  tipos: '--ciclofaixa',
  ilhas: '--ciclovia',
  pontas: '--gap',
  bairros: '--ciclovia',
  fronteiras: '--gap',
  lazer: '--lazer',
  bicicletar: '--estacao',
  futuro: '--ciclorrota',
};

const easeOutQuart = (t) => 1 - Math.pow(1 - t, 4);

function parsePtBrNumber(raw) {
  const str = String(raw || '').trim();
  const match = str.match(/^([^\d-]*)([\d.,]+)(.*)$/);
  if (!match) return null;
  const [, prefix, numPart, suffix] = match;
  const hasComma = numPart.includes(',');
  const decimals = hasComma ? (numPart.split(',')[1]?.length ?? 0) : 0;
  const value = Number(numPart.replace(/\./g, '').replace(',', '.'));
  if (!Number.isFinite(value)) return null;
  return { raw: str, prefix, value, decimals, suffix };
}

/**
 * Inicializa a coreografia completa de scrollytelling entre seções,
 * barra de progresso, trilho de capítulos, banner no mapa, aura cromática e camadas vivas.
 */
export function initSectionTransitions({
  mapController,
  legendEl,
  railEl,
  progressEl,
  bannerEl,
  auraEl,
  steps,
  reduceMotion = false,
  onStateChange,
}) {
  const stepList = Array.from(steps || document.querySelectorAll('.step'));
  if (!stepList.length) {
    return {
      setState: () => {},
      refreshTheme: () => mapController?.refreshTheme?.(),
      destroy: () => {},
    };
  }

  const ac = new AbortController();
  const motionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const isReduced = () => Boolean(reduceMotion || motionQuery?.matches);

  const animatedCounters = new WeakSet();
  const animatedBarSteps = new WeakSet();
  const railButtons = new Map();

  let activeState = null;
  let activeIndex = -1;
  let cameraTimer = null;
  let bannerTimer = null;
  let bannerRaf = null;
  let auraTimer = null;
  let scrollRaf = null;
  let counterRaf = null;

  // Ponto luminoso na ponta da barra de progresso
  let sparkEl = null;
  if (progressEl && progressEl.parentElement) {
    sparkEl = document.createElement('div');
    sparkEl.className = 'read-progress-spark';
    sparkEl.setAttribute('aria-hidden', 'true');
    progressEl.insertAdjacentElement('afterend', sparkEl);
  }

  const cbNumEl = bannerEl?.querySelector('#cbNum') || document.getElementById('cbNum');
  const cbTitleEl = bannerEl?.querySelector('#cbTitle') || document.getElementById('cbTitle');

  if (!isReduced()) {
    document.documentElement.classList.add('has-motion');
  }

  // Configura índices de stagger (seções, linhas de tabela, rotas) e barras
  stepList.forEach((step) => {
    const state = step.dataset.state;
    const accentVar = STATE_ACCENT_VAR[state] || '--ciclovia';
    step.style.setProperty('--chapter-accent', `var(${accentVar})`);

    let staggerIdx = 0;
    Array.from(step.children).forEach((child) => {
      if (child.matches('.eyebrow, h1, h2, p, .big, .riderbox, .legend, .bar, .tablewrap, .card, .routes, .note')) {
        child.style.setProperty('--stagger-i', String(Math.min(staggerIdx, 8)));
        staggerIdx += 1;
      }
    });

    step.querySelectorAll('#gapTable tr, #brkTable tr').forEach((tr, rowIdx) => {
      tr.style.setProperty('--row-i', String(Math.min(rowIdx, 10)));
    });

    step.querySelectorAll('.rbtn').forEach((btn, btnIdx) => {
      btn.style.setProperty('--row-i', String(Math.min(btnIdx, 6)));
    });

    if (state === 'tipos' || state === 'lazer') {
      step.querySelectorAll('.bar i').forEach((barEl) => {
        const targetWidth = barEl.dataset.w ? `${barEl.dataset.w}%` : barEl.style.width;
        barEl.dataset.targetWidth = targetWidth;
        if (!isReduced()) {
          barEl.style.width = '0%';
        }
      });
    }
  });

  // Popula #chapterRail
  if (railEl) {
    railEl.innerHTML = '';
    stepList.forEach((step) => {
      const state = step.dataset.state;
      const label = step.dataset.label || state;
      const accentVar = STATE_ACCENT_VAR[state] || '--ciclovia';

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'rail-btn';
      btn.dataset.state = state;
      btn.style.setProperty('--chapter-accent', `var(${accentVar})`);
      btn.setAttribute('aria-label', `Ir para ${label}`);

      const dot = document.createElement('span');
      dot.className = 'rail-dot';
      dot.setAttribute('aria-hidden', 'true');

      const tip = document.createElement('span');
      tip.className = 'rail-label';
      tip.textContent = label;

      btn.append(dot, tip);
      btn.addEventListener(
        'click',
        () => {
          step.scrollIntoView({
            behavior: isReduced() ? 'auto' : 'smooth',
            block: 'center',
          });
        },
        { signal: ac.signal }
      );

      railEl.appendChild(btn);
      railButtons.set(state, btn);
    });
  }

  function showChapterBanner(idx, state, label) {
    if (!bannerEl) return;
    if (bannerTimer != null) {
      clearTimeout(bannerTimer);
      bannerTimer = null;
    }
    if (bannerRaf != null) {
      cancelAnimationFrame(bannerRaf);
      bannerRaf = null;
    }

    const totalStr = String(stepList.length).padStart(2, '0');
    const numStr = String(idx + 1).padStart(2, '0');
    const accentVar = STATE_ACCENT_VAR[state] || '--ciclovia';

    if (cbNumEl) cbNumEl.textContent = `${numStr}/${totalStr}`;
    if (cbTitleEl) cbTitleEl.textContent = label;
    bannerEl.style.setProperty('--chapter-accent', `var(${accentVar})`);
    bannerEl.setAttribute('aria-hidden', 'false');

    if (isReduced()) {
      bannerEl.classList.remove('is-sweeping');
      bannerEl.classList.add('is-visible');
      bannerTimer = setTimeout(() => {
        bannerEl.classList.remove('is-visible', 'is-sweeping');
        bannerEl.setAttribute('aria-hidden', 'true');
        bannerTimer = null;
      }, 1900);
      return;
    }

    bannerEl.classList.remove('is-visible', 'is-sweeping');
    void bannerEl.offsetWidth;
    bannerEl.classList.add('is-visible');

    bannerRaf = requestAnimationFrame(() => {
      bannerRaf = null;
      bannerEl.classList.add('is-sweeping');
    });

    bannerTimer = setTimeout(() => {
      bannerEl.classList.remove('is-visible', 'is-sweeping');
      bannerEl.setAttribute('aria-hidden', 'true');
      bannerTimer = null;
    }, 1900);
  }

  function triggerMapAura(state, pulse = true) {
    if (!auraEl) return;
    const accentVar = STATE_ACCENT_VAR[state] || '--ciclovia';
    auraEl.style.setProperty('--chapter-accent', `var(${accentVar})`);

    if (!pulse || isReduced()) {
      auraEl.classList.remove('is-pulsing');
      return;
    }

    if (auraTimer != null) {
      clearTimeout(auraTimer);
      auraTimer = null;
    }

    auraEl.classList.remove('is-pulsing');
    void auraEl.offsetWidth;
    auraEl.classList.add('is-pulsing');

    auraTimer = setTimeout(() => {
      auraEl.classList.remove('is-pulsing');
      auraTimer = null;
    }, 900);
  }

  function animateCounters() {
    const nodes = Array.from(document.querySelectorAll('#bignums b')).filter(
      (el) => !animatedCounters.has(el)
    );
    if (!nodes.length) return;

    const specs = nodes.map((el) => {
      animatedCounters.add(el);
      const targetStr = el.dataset.target || el.textContent;
      return { el, targetStr, parsed: parsePtBrNumber(targetStr) };
    });

    if (isReduced()) {
      specs.forEach(({ el, targetStr }) => {
        el.textContent = targetStr;
      });
      return;
    }

    if (counterRaf != null) cancelAnimationFrame(counterRaf);
    const duration = 820;
    const t0 = performance.now();

    const tick = (now) => {
      const raw = Math.min(1, (now - t0) / duration);
      const eased = easeOutQuart(raw);

      specs.forEach(({ el, targetStr, parsed }) => {
        if (!parsed) {
          el.textContent = targetStr;
          return;
        }
        if (raw >= 1) {
          el.textContent = targetStr;
          el.classList.add('is-counted');
          return;
        }
        const current = parsed.value * eased;
        const formatted = current.toLocaleString('pt-BR', {
          minimumFractionDigits: parsed.decimals,
          maximumFractionDigits: parsed.decimals,
        });
        el.textContent = `${parsed.prefix}${formatted}${parsed.suffix}`;
      });

      if (raw < 1) {
        counterRaf = requestAnimationFrame(tick);
      } else {
        counterRaf = null;
      }
    };

    counterRaf = requestAnimationFrame(tick);
  }

  function animateBarsInStep(step) {
    if (!step || animatedBarSteps.has(step)) return;
    const state = step.dataset.state;
    if (state !== 'tipos' && state !== 'lazer') return;

    animatedBarSteps.add(step);
    const bars = Array.from(step.querySelectorAll('.bar i'));
    if (!bars.length) return;

    if (isReduced()) {
      bars.forEach((barEl) => {
        if (barEl.dataset.targetWidth) {
          barEl.style.width = barEl.dataset.targetWidth;
        }
      });
      return;
    }

    requestAnimationFrame(() => {
      bars.forEach((barEl, idx) => {
        if (!barEl.dataset.targetWidth) return;
        barEl.style.transitionDelay = state === 'lazer' ? `${Math.min(idx, 12) * 35}ms` : `${idx * 70}ms`;
        barEl.style.width = barEl.dataset.targetWidth;
      });
    });
  }

  function revealStep(step) {
    if (!step) return;
    if (!step.classList.contains('is-visible')) {
      step.classList.add('is-visible');
    }
    if (step.dataset.state === 'rede') {
      animateCounters();
    }
    animateBarsInStep(step);
  }

  function updateRail(state) {
    if (!railEl) return;
    railButtons.forEach((btn, key) => {
      const isActive = key === state;
      btn.classList.toggle('is-active', isActive);
      if (isActive) {
        btn.setAttribute('aria-current', 'step');
        if (window.innerWidth <= 760) {
          const targetLeft = btn.offsetLeft - (railEl.clientWidth - btn.offsetWidth) / 2;
          railEl.scrollTo({
            left: Math.max(0, targetLeft),
            behavior: isReduced() ? 'auto' : 'smooth',
          });
        }
      } else {
        btn.removeAttribute('aria-current');
      }
    });
  }

  function updateStepClasses(nextIndex) {
    stepList.forEach((step, idx) => {
      const isActive = idx === nextIndex;
      const isPast = idx < nextIndex;
      step.classList.toggle('active', isActive);
      step.classList.toggle('is-past', isPast);
      if (isActive) {
        revealStep(step);
      }
    });
  }

  function resolveCameraTarget(state) {
    if (state === 'lazer' && mapController.routeSel < 0 && mapController.lazerLines?.length) {
      const polylines = mapController.lazerLines.flatMap((group) => group.getLayers());
      if (polylines.length) {
        const bounds = L.featureGroup(polylines).getBounds();
        if (bounds.isValid()) {
          return {
            bounds,
            padding: SECTION_VIEWS.lazer.padding,
            duration: SECTION_VIEWS.lazer.duration,
          };
        }
      }
    }
    return SECTION_VIEWS[state] || mapController.VIEW;
  }

  function syncAliveMapLayers(state, reduced) {
    const { deadLayer, frontLayer, estLayer, proxLayer } = mapController.layers || {};

    stopMarchingAnts(frontLayer);
    stopMarchingAnts(proxLayer);

    if (!reduced) {
      if (state === 'pontas' && deadLayer) {
        animateMarkersPopIn(deadLayer, 560);
      } else if (state === 'bicicletar' && estLayer) {
        animateMarkersPopIn(estLayer, 620);
      } else if (state === 'fronteiras' && frontLayer) {
        startMarchingAnts(frontLayer, 20);
      } else if (state === 'futuro' && proxLayer) {
        startMarchingAnts(proxLayer, 24);
      }
    } else {
      if (deadLayer) animateMarkersPopIn(deadLayer, 0);
      if (estLayer) animateMarkersPopIn(estLayer, 0);
    }
  }

  function setState(state, opts = {}) {
    const idx = stepList.findIndex((s) => s.dataset.state === state);
    if (idx < 0) return;

    if (opts.scrollIntoView) {
      stepList[idx].scrollIntoView({
        behavior: isReduced() ? 'auto' : 'smooth',
        block: 'center',
      });
    }

    const changed = state !== activeState;
    activeState = state;
    activeIndex = idx;

    updateStepClasses(idx);
    updateRail(state);

    if (!changed && !opts.force) return;

    const reduced = isReduced() || Boolean(opts.immediate);
    const label = stepList[idx].dataset.label || state;
    const {
      map,
      bPolys,
      segLines,
      segs,
      bairros,
      maxD,
      typeOn,
      LEG,
      getCss,
      mixHex,
    } = mapController;

    mapController.setOverlayLayersForState(state);
    syncAliveMapLayers(state, reduced);

    // Sincroniza segMode interno do mapController para toggles manuais em "tipos"
    const segMode = mapController.getSegModeForState(state);
    if (reduced) {
      mapController.styleSegs(segMode);
    } else {
      const prevSegStyles = segLines.map((l) => ({
        color: l.options.color,
        opacity: l.options.opacity,
        weight: l.options.weight,
      }));
      mapController.styleSegs(segMode);
      segLines.forEach((l, i) => l.setStyle(prevSegStyles[i]));
      animateSegments(segLines, segs, segMode, typeOn, getCss, 380);
    }

    animateChoropleth(
      bPolys,
      bairros,
      state === 'bairros',
      maxD,
      getCss,
      mixHex,
      reduced ? 0 : 500
    );

    if (LEG?.[state]) {
      crossfadeLegend(legendEl, LEG[state](), reduced);
    }

    triggerMapAura(state, opts.showBanner !== false);
    if (opts.showBanner !== false) {
      showChapterBanner(idx, state, label);
    }

    if (cameraTimer != null) {
      clearTimeout(cameraTimer);
      cameraTimer = null;
    }

    if (!opts.skipCamera && map) {
      const delay = opts.immediate ? 0 : 90;
      cameraTimer = setTimeout(() => {
        cameraTimer = null;
        if (activeState !== state) return;
        flyToSectionView(map, resolveCameraTarget(state), { reduceMotion: reduced });
      }, delay);
    }

    onStateChange?.(state);
  }

  function updateProgress() {
    if (!progressEl) return;
    const doc = document.documentElement;
    const maxScroll = Math.max(1, doc.scrollHeight - window.innerHeight);
    const ratio = Math.min(1, Math.max(0, window.scrollY / maxScroll));
    progressEl.style.transform = `scaleX(${ratio})`;

    if (sparkEl) {
      const vw = window.innerWidth || 0;
      const x = Math.max(0, ratio * vw - 5);
      sparkEl.style.transform = `translate3d(${x}px, 0, 0)`;
      sparkEl.style.opacity = ratio > 0.005 && ratio < 0.995 ? '1' : '0';
    }
  }

  function computeActiveStepIndex() {
    const vh = window.innerHeight || 1;
    const scrollY = window.scrollY || window.pageYOffset || 0;
    const maxScroll = document.documentElement.scrollHeight - vh;

    if (scrollY <= 16) return 0;
    if (maxScroll > 0 && scrollY >= maxScroll - 24) return stepList.length - 1;

    const isMobile = window.innerWidth <= 760;
    const focalY = isMobile ? vh * 0.66 : vh * 0.42;

    let bestIdx = 0;
    let bestDist = Infinity;

    for (let i = 0; i < stepList.length; i++) {
      const rect = stepList[i].getBoundingClientRect();
      if (rect.top <= focalY && rect.bottom >= focalY) {
        return i;
      }
      const center = (rect.top + rect.bottom) / 2;
      const dist = Math.abs(center - focalY);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  function syncOnScroll() {
    updateProgress();
    const nextIdx = computeActiveStepIndex();
    const nextState = stepList[nextIdx]?.dataset.state;
    if (nextState && nextState !== activeState) {
      setState(nextState);
    }
  }

  const onScroll = () => {
    if (scrollRaf != null) return;
    scrollRaf = requestAnimationFrame(() => {
      scrollRaf = null;
      syncOnScroll();
    });
  };

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          revealStep(entry.target);
        }
      });
      syncOnScroll();
    },
    {
      threshold: [0.05, 0.25, 0.5],
      rootMargin: '0px 0px -8% 0px',
    }
  );

  stepList.forEach((step) => observer.observe(step));

  window.addEventListener('scroll', onScroll, { passive: true, signal: ac.signal });
  window.addEventListener('resize', onScroll, { passive: true, signal: ac.signal });

  // Estado inicial (sem banner intrusivo no primeiro paint)
  updateProgress();
  const initialIdx = computeActiveStepIndex();
  const initialState = stepList[initialIdx]?.dataset.state || 'rede';
  revealStep(stepList[initialIdx]);
  setState(initialState, {
    immediate: true,
    skipCamera: initialIdx === 0,
    showBanner: false,
    force: true,
  });

  function refreshTheme() {
    const { deadLayer, frontLayer, estLayer, proxLayer } = mapController.layers || {};
    cancelLayerAnimations(mapController.bPolys, mapController.segLines, [
      deadLayer,
      frontLayer,
      estLayer,
      proxLayer,
    ]);
    mapController.refreshTheme?.();
    if (activeState) {
      syncAliveMapLayers(activeState, isReduced());
    }
  }

  function destroy() {
    ac.abort();
    observer.disconnect();
    if (cameraTimer != null) clearTimeout(cameraTimer);
    if (bannerTimer != null) clearTimeout(bannerTimer);
    if (bannerRaf != null) cancelAnimationFrame(bannerRaf);
    if (auraTimer != null) clearTimeout(auraTimer);
    if (scrollRaf != null) cancelAnimationFrame(scrollRaf);
    if (counterRaf != null) cancelAnimationFrame(counterRaf);
    if (sparkEl) sparkEl.remove();

    const { deadLayer, frontLayer, estLayer, proxLayer } = mapController.layers || {};
    cancelLayerAnimations(mapController.bPolys, mapController.segLines, [
      deadLayer,
      frontLayer,
      estLayer,
      proxLayer,
    ]);
    document.documentElement.classList.remove('has-motion');
  }

  return {
    setState,
    refreshTheme,
    destroy,
  };
}
